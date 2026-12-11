import { randomBytes } from "node:crypto";
import { EdgeTTS } from "node-edge-tts";
import { getVoiceOption, sanitizeHostDuo } from "../src/lib/hosts.ts";
import type { BanterTurn, HostDuo, HostPersona } from "../src/types.ts";

const EDGE_TTS_TIMEOUT_MS = 15_000;
const EDGE_TTS_IDLE_CLOSE_MS = 120_000;
const EDGE_TTS_MIN_GAP_MS = 35;
const EDGE_OUTPUT_FORMAT = "audio-24khz-96kbitrate-mono-mp3";

export interface SynthesizedBanterAudio {
  audio: string | null;
  mimeType: string | null;
  ttsNotice?: string;
  ttsQuotaExceeded?: boolean;
}

function resolveTurnPersona(
  turn: BanterTurn,
  hostA: HostPersona,
  hostB: HostPersona,
): HostPersona {
  if (turn.slot === "B") return hostB;
  if (turn.slot === "A") return hostA;
  return turn.host.trim().toLowerCase() === hostB.name.toLowerCase()
    ? hostB
    : hostA;
}

function isSingleSpeakerBreak(
  turns: BanterTurn[],
  hostA: HostPersona,
  hostB: HostPersona,
): boolean {
  if (turns.length <= 1) return true;
  const speakers = new Set<string>();
  for (const turn of turns) {
    const persona = resolveTurnPersona(turn, hostA, hostB);
    speakers.add(`${persona.name.toLowerCase()}::${persona.voice}`);
  }
  return speakers.size <= 1;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function formatEdgeRate(speed = 1.0, rateDeltaPct = 0): string {
  const basePct = Math.round((clamp(speed, 0.85, 1.2) - 1.0) * 100);
  const finalPct = clamp(basePct + rateDeltaPct, -25, 35);
  if (finalPct === 0) return "default";
  return `${finalPct > 0 ? "+" : ""}${finalPct}%`;
}

function formatEdgePitch(pitch = 1.0, extraHz = 0): string {
  const baseHz = Math.round((clamp(pitch, 0.85, 1.2) - 1.0) * 40);
  const finalHz = clamp(baseHz + extraHz, -28, 28);
  if (finalHz === 0) return "default";
  return `${finalHz > 0 ? "+" : ""}${finalHz}Hz`;
}

function escapeXml(unsafe: string): string {
  return unsafe.replace(/[<>&"']/g, (c) => {
    switch (c) {
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case "&":
        return "&amp;";
      case '"':
        return "&quot;";
      case "'":
        return "&apos;";
      default:
        return c;
    }
  });
}

function stripExpressiveSpeechMarkup(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\[[^\]]*\]/g, "")
    .replace(/^\s*<(?:breath|sigh)>\s*/gi, "")
    .replace(/<(?:laugh|chuckle)>/gi, "Haha, ")
    .replace(/<gasp>/gi, "Whoa, ")
    .replace(/<(?:breath|sigh)>/gi, ", ")
    .replace(/\|(yeah|mhm|oh|uh-huh|right)\|/gi, (_m, tok: string) => {
      const lower = tok.toLowerCase();
      if (lower === "mhm") return "Mm-hmm, ";
      return `${lower.charAt(0).toUpperCase()}${lower.slice(1)}, `;
    })
    .replace(/\|([a-zA-Z-]{1,14})\|/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/\*+/g, "")
    .replace(/\s*—\s*/g, ", ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;!?])/g, "$1")
    .trim();
}

function buildVoiceInnerSsml(
  rawText: string,
  baseSpeed: number,
  basePitch: number,
  pitchOffsetHz: number,
  rateDeltaPct = 0,
): string {
  const cleanLine = stripExpressiveSpeechMarkup(rawText);
  return `<prosody rate="${formatEdgeRate(baseSpeed, rateDeltaPct)}" pitch="${formatEdgePitch(basePitch, pitchOffsetHz)}" volume="default">${escapeXml(cleanLine)}</prosody>`;
}

/**
 * Generates valid silent MPEG-2 Layer III 24kHz 96kbps mono frames (288 bytes = 24ms/frame).
 * Used for subtle co-host handoffs (5 frames = 120ms).
 */
function makeSilentMp3Gap24k96kMono(frameCount = 5): Buffer {
  const frameSize = 288;
  const gap = Buffer.alloc(frameSize * frameCount, 0);
  for (let i = 0; i < frameCount; i++) {
    const offset = i * frameSize;
    gap[offset] = 0xff;
    gap[offset + 1] = 0xf3;
    gap[offset + 2] = 0xa4;
    gap[offset + 3] = 0xc4;
  }
  return gap;
}

const TURN_BREATH_GAP_MP3 = makeSilentMp3Gap24k96kMono(5);

type EdgeSocket = Awaited<ReturnType<EdgeTTS["_connectWebSocket"]>>;

let edgeTtsQueueTail: Promise<void> = Promise.resolve();
let lastEdgeTtsCallAt = 0;
let persistentEdgeSocket: EdgeSocket | null = null;
let socketConnectPromise: Promise<EdgeSocket> | null = null;
let persistentIdleTimer: ReturnType<typeof setTimeout> | null = null;
let edgeHandshakeCooldownUntil = 0;

function clearIdleTimer() {
  if (persistentIdleTimer) {
    clearTimeout(persistentIdleTimer);
    persistentIdleTimer = null;
  }
}

function closePersistentSocket() {
  clearIdleTimer();
  if (persistentEdgeSocket) {
    try {
      persistentEdgeSocket.close();
    } catch {
      try {
        persistentEdgeSocket.terminate();
      } catch {
        // Ignore socket teardown errors
      }
    }
    persistentEdgeSocket = null;
  }
}

function scheduleSocketIdleClose() {
  clearIdleTimer();
  persistentIdleTimer = setTimeout(() => {
    closePersistentSocket();
  }, EDGE_TTS_IDLE_CLOSE_MS);
  if (typeof persistentIdleTimer.unref === "function") {
    persistentIdleTimer.unref();
  }
}

function enqueueEdgeTts<T>(fn: () => Promise<T>): Promise<T> {
  const run = edgeTtsQueueTail.then(async () => {
    const waitMs = Math.max(0, EDGE_TTS_MIN_GAP_MS - (Date.now() - lastEdgeTtsCallAt));
    if (waitMs > 0) {
      await new Promise((r) => setTimeout(r, waitMs));
    }
    try {
      return await fn();
    } finally {
      lastEdgeTtsCallAt = Date.now();
    }
  });
  edgeTtsQueueTail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function isRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("429") ||
    /too many/i.test(msg) ||
    (err as { status?: number })?.status === 429
  );
}

async function getOrCreateEdgeSocket(): Promise<EdgeSocket> {
  if (persistentEdgeSocket && persistentEdgeSocket.readyState === 1) {
    scheduleSocketIdleClose();
    return persistentEdgeSocket;
  }

  if (socketConnectPromise) {
    return socketConnectPromise;
  }

  socketConnectPromise = (async () => {
    closePersistentSocket();

    const waitForCooldown = Math.max(0, edgeHandshakeCooldownUntil - Date.now());
    if (waitForCooldown > 0) {
      await new Promise((r) => setTimeout(r, Math.min(waitForCooldown, 4000)));
    }

    const backoffs = [1500, 3200, 5200];
    let lastErr: unknown = null;

    for (let attempt = 0; attempt <= backoffs.length; attempt++) {
      try {
        const connector = new EdgeTTS({ timeout: EDGE_TTS_TIMEOUT_MS });
        const ws = await connector._connectWebSocket();

        ws.send(
          "Content-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n" +
            JSON.stringify({
              context: {
                synthesis: {
                  audio: {
                    metadataoptions: {
                      sentenceBoundaryEnabled: "false",
                      wordBoundaryEnabled: "false",
                    },
                    outputFormat: EDGE_OUTPUT_FORMAT,
                  },
                },
              },
            }),
        );

        ws.once("close", () => {
          if (persistentEdgeSocket === ws) {
            persistentEdgeSocket = null;
            clearIdleTimer();
          }
        });
        ws.once("error", () => {
          if (persistentEdgeSocket === ws) {
            persistentEdgeSocket = null;
            clearIdleTimer();
          }
        });

        persistentEdgeSocket = ws;
        scheduleSocketIdleClose();
        return ws;
      } catch (err) {
        lastErr = err;
        if (isRateLimitError(err)) {
          edgeHandshakeCooldownUntil = Date.now() + 4000;
        }
        if (attempt < backoffs.length) {
          const delay = isRateLimitError(err) ? backoffs[attempt] : 450;
          await new Promise((r) => setTimeout(r, delay));
        }
      }
    }

    throw lastErr ?? new Error("Failed to connect to Edge Neural TTS.");
  })();

  try {
    return await socketConnectPromise;
  } finally {
    socketConnectPromise = null;
  }
}

async function synthesizeSingleEdgeSsml(
  ssml: string,
  allowReconnectRetry = true,
): Promise<Buffer> {
  const socket = await getOrCreateEdgeSocket();
  const reqId = randomBytes(16).toString("hex");

  try {
    return await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error("Timed out waiting for Edge Neural TTS turn."));
      }, EDGE_TTS_TIMEOUT_MS);

      const onMsg = (data: Buffer, isBinary: boolean) => {
        if (isBinary) {
          if (data.length < 2) {
            cleanup();
            reject(new Error("Invalid Edge TTS frame."));
            return;
          }
          const offset = data.readUInt16BE(0) + 2;
          if (offset <= data.length) {
            const payload = data.subarray(offset);
            if (payload.length > 0) chunks.push(payload);
          }
        } else if (data.toString().includes("Path:turn.end")) {
          cleanup();
          scheduleSocketIdleClose();
          const buf = Buffer.concat(chunks);
          if (buf.length < 128) {
            reject(new Error("Neural voice service returned empty turn audio."));
          } else {
            resolve(buf);
          }
        }
      };

      const onErr = (err: Error) => {
        cleanup();
        reject(err);
      };

      const onClose = (code: number, reason?: Buffer) => {
        cleanup();
        const detail = reason?.toString()?.trim();
        reject(
          new Error(
            `Edge TTS WebSocket closed (${code}${detail ? `: ${detail}` : ""}).`,
          ),
        );
      };

      const cleanup = () => {
        clearTimeout(timer);
        socket.off("message", onMsg);
        socket.off("error", onErr);
        socket.off("close", onClose);
      };

      socket.on("message", onMsg);
      socket.once("error", onErr);
      socket.once("close", onClose);
      socket.send(
        `X-RequestId:${reqId}\r\nContent-Type:application/ssml+xml\r\nPath:ssml\r\n\r\n${ssml}`,
      );
    });
  } catch (err) {
    closePersistentSocket();
    const msg = err instanceof Error ? err.message : String(err);
    // Do not hammer reconnects if Edge already rejected handshake with 429 or invalid SSML (1007)
    if (allowReconnectRetry && !isRateLimitError(err) && !msg.includes("1007")) {
      return synthesizeSingleEdgeSsml(ssml, false);
    }
    throw err;
  }
}

interface EdgeTurnSpec {
  rawText: string;
  fallbackText?: string;
  candidates: Array<{ voice: string; lang: string }>;
  speed: number;
  pitch: number;
  pitchOffsetHz: number;
  rateOffsetPct?: number;
}

async function runEdgeTtsTurns(items: EdgeTurnSpec[]): Promise<Buffer> {
  return enqueueEdgeTts(async () => {
    const mp3Parts: Buffer[] = [];

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      let turnBuf: Buffer | null = null;
      let lastTurnErr: unknown = null;
      const textVariants =
        item.fallbackText && item.fallbackText !== item.rawText
          ? [item.rawText, item.fallbackText]
          : [item.rawText];

      outer: for (const candidate of item.candidates) {
        for (const textVariant of textVariants) {
          const cleanLine = stripExpressiveSpeechMarkup(textVariant);
          if (!cleanLine || !/[a-zA-Z0-9]/.test(cleanLine)) {
            continue;
          }

          const inner = buildVoiceInnerSsml(
            textVariant,
            item.speed,
            item.pitch,
            item.pitchOffsetHz,
            item.rateOffsetPct ?? 0,
          );
          const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${candidate.lang}"><voice name="${candidate.voice}">${inner}</voice></speak>`;

          try {
            turnBuf = await synthesizeSingleEdgeSsml(ssml, true);
            break outer;
          } catch (err) {
            lastTurnErr = err;
            console.warn(
              `[tts] Edge turn ${i + 1}/${items.length} (${candidate.voice}) failed:`,
              err instanceof Error ? err.message : String(err),
            );
            // If Edge rate-limited handshakes, abort remaining candidate attempts instead of worsening 429
            if (isRateLimitError(err)) {
              break outer;
            }
          }
        }
      }

      if (!turnBuf) {
        throw lastTurnErr ?? new Error("Neural voice synthesis failed for turn.");
      }

      if (i > 0) {
        mp3Parts.push(TURN_BREATH_GAP_MP3);
      }
      mp3Parts.push(turnBuf);
    }

    return Buffer.concat(mp3Parts);
  });
}

async function synthesizeWithEdgeNeuralTts(
  turns: BanterTurn[],
  hostA: HostPersona,
  hostB: HostPersona,
  singleSpeaker: boolean,
): Promise<string> {
  const optA = getVoiceOption(hostA.voice);
  const optB = getVoiceOption(hostB.voice);

  const primaryA = optA.neuralVoices[0];
  const primaryB =
    optB.neuralVoices.find((c) => c.voice !== primaryA.voice) ??
    optB.neuralVoices[0];

  const candidatesA = [
    primaryA,
    ...optA.neuralVoices.filter((c) => c.voice !== primaryA.voice),
  ];
  const candidatesB = [
    primaryB,
    ...optB.neuralVoices.filter(
      (c) => c.voice !== primaryB.voice && c.voice !== primaryA.voice,
    ),
    ...optB.neuralVoices.filter((c) => c.voice !== primaryB.voice),
  ];

  const sameVoiceFallback = !singleSpeaker && primaryA.voice === primaryB.voice;
  const speedA = hostA.speed ?? 1.0;
  const pitchA = hostA.pitch ?? 1.0;
  // Subtle complementary booth contrast in duo mode while keeping Hosts tab voice identity intact
  const offsetA = singleSpeaker ? 0 : sameVoiceFallback ? -6 : -2;
  const rateOffsetA = singleSpeaker ? 0 : -1;

  const speedB = hostB.speed ?? 1.0;
  const pitchB = hostB.pitch ?? 1.0;
  const offsetB = singleSpeaker ? 0 : sameVoiceFallback ? 6 : 2;
  const rateOffsetB = singleSpeaker ? 0 : 2;

  const items: EdgeTurnSpec[] = [];
  for (const turn of turns) {
    const isB =
      !singleSpeaker &&
      (turn.slot === "B" ||
        (turn.slot !== "A" &&
          turn.host.trim().toLowerCase() === hostB.name.toLowerCase()));
    const spokenRaw = (turn.speechText || turn.text).trim();
    const plainRaw = turn.text.trim();
    const chosenRaw = /[a-zA-Z0-9]/.test(stripExpressiveSpeechMarkup(spokenRaw))
      ? spokenRaw
      : plainRaw;
    if (!chosenRaw || !/[a-zA-Z0-9]/.test(stripExpressiveSpeechMarkup(chosenRaw))) {
      continue;
    }

    items.push({
      rawText: chosenRaw,
      ...(plainRaw &&
      plainRaw !== chosenRaw &&
      /[a-zA-Z0-9]/.test(stripExpressiveSpeechMarkup(plainRaw))
        ? { fallbackText: plainRaw }
        : {}),
      candidates: isB ? candidatesB : candidatesA,
      speed: isB ? speedB : speedA,
      pitch: isB ? pitchB : pitchA,
      pitchOffsetHz: isB ? offsetB : offsetA,
      rateOffsetPct: isB ? rateOffsetB : rateOffsetA,
    });
  }

  if (items.length === 0) {
    throw new Error("Empty speech break.");
  }

  const combined = await runEdgeTtsTurns(items);
  return combined.toString("base64");
}

function splitSpeechChunks(text: string, maxLen = 175): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  if (normalized.length <= maxLen) return [normalized];

  const chunks: string[] = [];
  let remaining = normalized;
  while (remaining.length > maxLen) {
    let sliceIdx = -1;
    for (const sep of [". ", "! ", "? ", "; ", ", ", " "]) {
      const idx = remaining.lastIndexOf(sep, maxLen);
      if (idx > 40) {
        sliceIdx = idx + (sep === " " ? 0 : 1);
        break;
      }
    }
    if (sliceIdx <= 0) {
      sliceIdx = maxLen;
    }
    const piece = remaining.slice(0, sliceIdx).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(sliceIdx).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

async function fetchTranslateTtsChunk(text: string, tl: string): Promise<Buffer> {
  const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${encodeURIComponent(
    tl,
  )}&client=tw-ob&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) {
    throw new Error(`Backup TTS returned ${res.status}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 128) {
    throw new Error("Backup TTS returned empty audio.");
  }
  return buf;
}

async function synthesizeWithTranslateTts(
  turns: BanterTurn[],
  hostA: HostPersona,
  hostB: HostPersona,
  singleSpeaker: boolean,
): Promise<string> {
  const mp3Buffers: Buffer[] = [];
  if (singleSpeaker) {
    const mergedText = turns
      .map((t) => stripExpressiveSpeechMarkup(t.text))
      .filter(Boolean)
      .join(" ");
    for (const chunk of splitSpeechChunks(mergedText)) {
      mp3Buffers.push(await fetchTranslateTtsChunk(chunk, "en-US"));
    }
  } else {
    for (const turn of turns) {
      const isB =
        turn.slot === "B" ||
        (turn.slot !== "A" &&
          turn.host.trim().toLowerCase() === hostB.name.toLowerCase());
      const cleanLine = stripExpressiveSpeechMarkup(turn.text);
      const tl = isB ? "en-GB" : "en-US";
      for (const chunk of splitSpeechChunks(cleanLine)) {
        mp3Buffers.push(await fetchTranslateTtsChunk(chunk, tl));
      }
    }
  }

  if (mp3Buffers.length === 0) {
    throw new Error("Backup TTS produced no audio.");
  }
  return Buffer.concat(mp3Buffers).toString("base64");
}

export async function synthesizeBanterAudio(
  turns: BanterTurn[],
  rawHosts?: HostDuo,
  forceSingleSpeaker = false,
): Promise<SynthesizedBanterAudio> {
  const [hostA, hostB] = sanitizeHostDuo(rawHosts);
  const singleSpeaker =
    forceSingleSpeaker || isSingleSpeakerBreak(turns, hostA, hostB);

  // 1. Primary Unlimited Free HD Neural Voices (24kHz 96kbps MP3, pooled WebSocket, zero quota limits)
  try {
    const neuralAudio = await synthesizeWithEdgeNeuralTts(
      turns,
      hostA,
      hostB,
      singleSpeaker,
    );
    return {
      audio: neuralAudio,
      mimeType: "audio/mpeg",
    };
  } catch {
    // Fall through to unlimited server-side backup voices
  }

  // 2. Server-side backup audio (ensures spoken hosts even if Edge Neural endpoint is temporarily unreachable)
  try {
    const backupAudio = await synthesizeWithTranslateTts(
      turns,
      hostA,
      hostB,
      singleSpeaker,
    );
    return {
      audio: backupAudio,
      mimeType: "audio/mpeg",
      ttsNotice: "Neural voice service busy — playing backup broadcast voices.",
    };
  } catch {
    // Fall through cleanly to device/browser voices if offline
  }

  // 3. Clean handoff to gender-matched browser/system voices or live captions
  return {
    audio: null,
    mimeType: null,
  };
}
