import { randomBytes } from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { EdgeTTS } from "node-edge-tts";
import { getVoiceOption, sanitizeHostDuo } from "../src/lib/hosts.ts";
import type { BanterTurn, HostDuo, HostPersona } from "../src/types.ts";

let cachedTtsAi: GoogleGenAI | null = null;
let cachedTtsKey: string | undefined;

function getTtsAi(): GoogleGenAI {
  const key = process.env.GEMINI_API_KEY;
  if (!cachedTtsAi || cachedTtsKey !== key) {
    cachedTtsKey = key;
    cachedTtsAi = new GoogleGenAI({
      apiKey: key,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedTtsAi;
}

const TTS_TIMEOUT_MS = 18_000;
const EDGE_TTS_TIMEOUT_MS = 8_500;

let studioTtsBlockedUntil = 0;
let liteTtsBlockedUntil = 0;
let edgeTtsBlockedUntil = 0;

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
  if (turns.length === 0) return true;
  if (turns.length === 1) return true;
  const speakers = new Set<string>();
  for (const turn of turns) {
    const persona = resolveTurnPersona(turn, hostA, hostB);
    speakers.add(`${persona.name.toLowerCase()}::${persona.voice}`);
  }
  return speakers.size <= 1;
}

function buildVoiceStylePrompt(persona: HostPersona): string {
  const opt = getVoiceOption(persona.voice);
  const vocalRole =
    opt.gender === "male"
      ? "Warm, charismatic male FM radio host voice, intimate studio close-mic presence"
      : "Warm, charismatic female FM radio host voice, intimate studio close-mic presence";
  return `${vocalRole}. ${persona.persona} Deliver lines with natural comedic timing, genuine smiles, lively pacing, and unscripted booth chemistry—never stiff or robotic.`;
}

function stripExpressiveSpeechMarkup(text: string): string {
  return text
    .replace(/<(?:laugh|chuckle|gasp|breath|sigh)>/gi, "")
    .replace(/\|([a-zA-Z-]{1,14})\|/g, "$1")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\s+—\s+/g, ", ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;!?])/g, "$1")
    .trim();
}

function shapeConversationalLine(
  speakerName: string,
  text: string,
  withSpeakerPrefix: boolean,
  allowStudioCues = false,
): string {
  const cleaned = allowStudioCues
    ? text
        .replace(/\[[^\]]*\]/g, "")
        .replace(/\s+—\s+/g, ", ")
        .replace(/\s+/g, " ")
        .trim()
    : stripExpressiveSpeechMarkup(text);
  return withSpeakerPrefix ? `${speakerName}: ${cleaned}` : cleaned;
}

function extractWavPcmAndHeader(wavBuffer: Buffer): {
  header: Buffer;
  pcm: Buffer;
} | null {
  if (
    wavBuffer.length < 44 ||
    wavBuffer.toString("ascii", 0, 4) !== "RIFF" ||
    wavBuffer.toString("ascii", 8, 12) !== "WAVE"
  ) {
    return null;
  }

  let offset = 12;
  while (offset + 8 <= wavBuffer.length) {
    const chunkId = wavBuffer.toString("ascii", offset, offset + 4);
    const chunkSize = wavBuffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    if (chunkId === "data") {
      const dataEnd = Math.min(wavBuffer.length, dataStart + chunkSize);
      return {
        header: wavBuffer.subarray(0, dataStart),
        pcm: wavBuffer.subarray(dataStart, dataEnd),
      };
    }
    offset = dataStart + chunkSize + (chunkSize % 2);
  }
  return null;
}

function stitchWavBuffers(wavBuffers: Buffer[]): Buffer {
  const parts: Array<{ header: Buffer; pcm: Buffer }> = [];
  for (const buf of wavBuffers) {
    const parsed = extractWavPcmAndHeader(buf);
    if (parsed && parsed.pcm.length > 0) {
      parts.push(parsed);
    }
  }
  if (parts.length === 0) {
    throw new Error("No valid WAV audio frames produced.");
  }
  if (parts.length === 1) {
    return wavBuffers[0];
  }

  // ~160ms natural conversational breath between alternating hosts (24kHz * 2 bytes * 0.16s = 7680 bytes)
  const silenceGap = Buffer.alloc(7680);
  const chunks: Buffer[] = [];
  parts.forEach((p, idx) => {
    if (idx > 0) chunks.push(silenceGap);
    chunks.push(p.pcm);
  });

  const mergedPcm = Buffer.concat(chunks);
  const firstHeader = Buffer.from(parts[0].header);
  const dataSizeOffset = firstHeader.length - 4;
  firstHeader.writeUInt32LE(firstHeader.length - 8 + mergedPcm.length, 4);
  firstHeader.writeUInt32LE(mergedPcm.length, dataSizeOffset);
  return Buffer.concat([firstHeader, mergedPcm]);
}

async function synthesizeWithGeminiStudio(
  turns: BanterTurn[],
  hostA: HostPersona,
  hostB: HostPersona,
): Promise<string> {
  const response = await Promise.race([
    getTtsAi().models.generateContent({
      model: "gemini-3.8-flash-tts",
      contents: [
        {
          role: "user",
          parts: turns.map((turn) => {
            const persona = resolveTurnPersona(turn, hostA, hostB);
            const rawSpoken = turn.speechText || turn.text;
            return {
              text: shapeConversationalLine(persona.name, rawSpoken, true, true),
              speechMetadata: {
                speaker: persona.name,
                style: buildVoiceStylePrompt(persona),
              },
            };
          }),
        },
      ],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          multiSpeakerVoiceConfig: {
            speakerVoiceConfigs: [
              {
                speaker: hostA.name,
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: hostA.voice },
                },
              },
              {
                speaker: hostB.name,
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: hostB.voice },
                },
              },
            ],
          },
        },
      },
    }),
    new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error("Studio voice generation timed out.")),
        TTS_TIMEOUT_MS,
      ),
    ),
  ]);

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const audioPart = parts.find((part) => part.inlineData?.data);
  const base64Audio = audioPart?.inlineData?.data;
  if (!base64Audio) {
    throw new Error("Multi-speaker TTS returned no audio data.");
  }
  return base64Audio;
}

async function synthesizeSingleLineWithGeminiLite(
  text: string,
  persona: HostPersona,
): Promise<Buffer> {
  const cleanLine = shapeConversationalLine(persona.name, text, false);
  const response = await Promise.race([
    getTtsAi().models.generateContent({
      model: "gemini-3.8-flash-lite-tts",
      contents: [
        {
          role: "user",
          parts: [
            {
              text: cleanLine,
              speechMetadata: {
                style: buildVoiceStylePrompt(persona),
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: persona.voice },
          },
        },
      },
    }),
    new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error("Gemini lite voice generation timed out.")),
        TTS_TIMEOUT_MS,
      ),
    ),
  ]);

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const audioPart = parts.find((part) => part.inlineData?.data);
  const base64Audio = audioPart?.inlineData?.data;
  if (!base64Audio) {
    throw new Error("Gemini lite TTS returned no audio data.");
  }
  return Buffer.from(base64Audio, "base64");
}

async function synthesizeWithGeminiLite(
  turns: BanterTurn[],
  hostA: HostPersona,
  hostB: HostPersona,
  singleSpeaker: boolean,
): Promise<string> {
  if (singleSpeaker) {
    const mergedText = turns.map((t) => t.text.trim()).filter(Boolean).join(" ");
    const wav = await synthesizeSingleLineWithGeminiLite(mergedText, hostA);
    return wav.toString("base64");
  }

  // Run sequentially to avoid parallel RPM burst limits on free-tier keys
  const wavBuffers: Buffer[] = [];
  for (const turn of turns) {
    const persona = resolveTurnPersona(turn, hostA, hostB);
    const wav = await synthesizeSingleLineWithGeminiLite(turn.text, persona);
    wavBuffers.push(wav);
  }
  return stitchWavBuffers(wavBuffers).toString("base64");
}

function formatEdgeRate(speed = 1.0): string {
  const deltaPct = Math.round((Math.max(0.85, Math.min(1.2, speed)) - 1.0) * 100);
  if (deltaPct === 0) return "default";
  return `${deltaPct > 0 ? "+" : ""}${deltaPct}%`;
}

function formatEdgePitch(pitch = 1.0, extraHz = 0): string {
  const deltaHz =
    Math.round((Math.max(0.85, Math.min(1.2, pitch)) - 1.0) * 40) + extraHz;
  if (deltaHz === 0) return "default";
  return `${deltaHz > 0 ? "+" : ""}${deltaHz}Hz`;
}

const EDGE_TTS_MIN_GAP_MS = 350;
let edgeTtsQueueTail: Promise<void> = Promise.resolve();
let lastEdgeTtsCallAt = 0;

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
  return msg.includes("429") || /too many/i.test(msg) || (err as { status?: number })?.status === 429;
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

interface EdgeTurnSpec {
  text: string;
  voice: string;
  lang: string;
  rate: string;
  pitch: string;
}

async function runEdgeTtsSession(items: EdgeTurnSpec[]): Promise<Buffer> {
  return enqueueEdgeTts(async () => {
    let ws: Awaited<ReturnType<EdgeTTS["_connectWebSocket"]>> | null = null;
    const handshakeBackoffs = [900, 1800];
    let lastHandshakeErr: unknown = null;

    for (let attempt = 0; attempt <= handshakeBackoffs.length; attempt++) {
      try {
        const connector = new EdgeTTS({ timeout: EDGE_TTS_TIMEOUT_MS });
        ws = await connector._connectWebSocket();
        break;
      } catch (err) {
        lastHandshakeErr = err;
        if (attempt < handshakeBackoffs.length) {
          const wait = isRateLimitError(err)
            ? handshakeBackoffs[attempt]
            : 400;
          await new Promise((r) => setTimeout(r, wait));
        }
      }
    }

    if (!ws) {
      throw lastHandshakeErr ?? new Error("Failed to connect to Edge TTS.");
    }

    const socket = ws;
    try {
      socket.send(
        "Content-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n" +
          JSON.stringify({
            context: {
              synthesis: {
                audio: {
                  metadataoptions: {
                    sentenceBoundaryEnabled: "false",
                    wordBoundaryEnabled: "false",
                  },
                  outputFormat: "audio-24khz-48kbitrate-mono-mp3",
                },
              },
            },
          }),
      );

      const mp3Parts: Buffer[] = [];
      for (const item of items) {
        const chunks: Buffer[] = [];
        const reqId = randomBytes(16).toString("hex");
        const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${item.lang}"><voice name="${item.voice}"><prosody rate="${item.rate}" pitch="${item.pitch}" volume="default">${escapeXml(item.text)}</prosody></voice></speak>`;

        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => {
            cleanup();
            reject(new Error("Timed out waiting for Edge TTS turn."));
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
              resolve();
            }
          };

          const onErr = (err: Error) => {
            cleanup();
            reject(err);
          };

          const onClose = (code: number) => {
            cleanup();
            reject(new Error(`Edge TTS WebSocket closed (${code}).`));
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

        const turnBuf = Buffer.concat(chunks);
        if (turnBuf.length < 128) {
          throw new Error("Neural voice service returned empty turn audio.");
        }
        mp3Parts.push(turnBuf);
      }

      return Buffer.concat(mp3Parts);
    } finally {
      try {
        socket.close();
      } catch {
        // Ignore close errors
      }
    }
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

  const sameVoiceFallback = primaryA.voice === primaryB.voice;
  const rateA = formatEdgeRate(hostA.speed ?? 1.0);
  const pitchA = formatEdgePitch(
    hostA.pitch ?? 1.0,
    sameVoiceFallback ? -5 : 0,
  );
  const rateB = formatEdgeRate(hostB.speed ?? 1.0);
  const pitchB = formatEdgePitch(
    hostB.pitch ?? 1.0,
    sameVoiceFallback ? 5 : 0,
  );

  if (singleSpeaker) {
    const mergedText = turns
      .map((t) => shapeConversationalLine(hostA.name, t.text, false))
      .filter(Boolean)
      .join(" ");
    if (!mergedText) {
      throw new Error("Empty speech turn.");
    }
    const buf = await runEdgeTtsSession([
      {
        text: mergedText,
        voice: primaryA.voice,
        lang: primaryA.lang,
        rate: rateA,
        pitch: pitchA,
      },
    ]);
    return buf.toString("base64");
  }

  // Every A turn strictly uses primaryA; every B turn strictly uses primaryB.
  const items: EdgeTurnSpec[] = [];
  for (const turn of turns) {
    const persona = resolveTurnPersona(turn, hostA, hostB);
    const isB =
      turn.slot === "B" ||
      (turn.slot !== "A" &&
        turn.host.trim().toLowerCase() === hostB.name.toLowerCase());
    const cleanText = shapeConversationalLine(persona.name, turn.text, false);
    if (!cleanText) continue;
    items.push({
      text: cleanText,
      voice: isB ? primaryB.voice : primaryA.voice,
      lang: isB ? primaryB.lang : primaryA.lang,
      rate: isB ? rateB : rateA,
      pitch: isB ? pitchB : pitchA,
    });
  }

  if (items.length === 0) {
    throw new Error("Empty speech break.");
  }

  const combined = await runEdgeTtsSession(items);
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
      .map((t) => shapeConversationalLine(hostA.name, t.text, false))
      .filter(Boolean)
      .join(" ");
    for (const chunk of splitSpeechChunks(mergedText)) {
      mp3Buffers.push(await fetchTranslateTtsChunk(chunk, "en-US"));
    }
  } else {
    for (const turn of turns) {
      const persona = resolveTurnPersona(turn, hostA, hostB);
      const isB =
        turn.slot === "B" ||
        (turn.slot !== "A" &&
          turn.host.trim().toLowerCase() === hostB.name.toLowerCase());
      const cleanLine = shapeConversationalLine(persona.name, turn.text, false);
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

function getErrorStatus(error: unknown): number | undefined {
  return (error as { status?: number })?.status;
}

function getQuotaCooldownMs(error: unknown): number {
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes("PerDay") ? 5 * 60_000 : 45_000;
}

export async function synthesizeBanterAudio(
  turns: BanterTurn[],
  rawHosts?: HostDuo,
  forceSingleSpeaker = false,
): Promise<SynthesizedBanterAudio> {
  const [hostA, hostB] = sanitizeHostDuo(rawHosts);
  const singleSpeaker =
    forceSingleSpeaker || isSingleSpeakerBreak(turns, hostA, hostB);
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());
  let quotaHit = false;

  if (hasGeminiKey) {
    // 1. Multi-speaker Duo uses flagship gemini-3.8-flash-tts
    if (!singleSpeaker && Date.now() >= studioTtsBlockedUntil) {
      try {
        const audio = await synthesizeWithGeminiStudio(turns, hostA, hostB);
        return { audio, mimeType: "audio/wav" };
      } catch (error) {
        if (getErrorStatus(error) === 429) {
          quotaHit = true;
          studioTtsBlockedUntil = Date.now() + getQuotaCooldownMs(error);
        }
      }
    } else if (!singleSpeaker) {
      quotaHit = true;
    }

    // 2. Single-speaker (Solo DJ / Voice Preview) uses gemini-3.8-flash-lite-tts
    // (Skip line-by-line Lite TTS for Duo breaks so hosts never shift tone turn-to-turn)
    if (singleSpeaker) {
      if (Date.now() >= liteTtsBlockedUntil) {
        try {
          const audio = await synthesizeWithGeminiLite(
            turns,
            hostA,
            hostB,
            true,
          );
          return { audio, mimeType: "audio/wav" };
        } catch (error) {
          if (getErrorStatus(error) === 429) {
            quotaHit = true;
            liteTtsBlockedUntil = Date.now() + getQuotaCooldownMs(error);
          }
        }
      } else {
        quotaHit = true;
      }
    }
  }

  // 3. Free Neural Male/Female Fallback (Microsoft Edge Neural Voices)
  if (Date.now() >= edgeTtsBlockedUntil) {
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
        ttsQuotaExceeded: quotaHit,
        ttsNotice: quotaHit
          ? "Studio Gemini voice limit reached — playing neural radio voices."
          : undefined,
      };
    } catch {
      // Short cooldown so transient throttling recovers cleanly
      edgeTtsBlockedUntil = Date.now() + 10_000;
    }
  }

  // 4. Server-side backup audio (ensures spoken hosts even without OS English voices)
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
      ttsQuotaExceeded: quotaHit,
      ttsNotice: quotaHit
        ? "Studio Gemini voice limit reached — playing backup radio voices."
        : "Neural voice service busy — playing backup broadcast voices.",
    };
  } catch {
    // Fall through to browser/caption fallback if completely offline
  }

  // 5. Clean handoff to gender-matched browser/system voices or live captions
  return {
    audio: null,
    mimeType: null,
    ttsQuotaExceeded: quotaHit,
    ttsNotice: quotaHit
      ? "Studio Gemini voice limit reached — using your device's natural voices."
      : undefined,
  };
}
