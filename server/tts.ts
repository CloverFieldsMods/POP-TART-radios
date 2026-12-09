import { GoogleGenAI } from "@google/genai";
import { sanitizeHostDuo } from "../src/lib/hosts.ts";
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

const TTS_TIMEOUT_MS = 16_000;
const BACKUP_TTS_TIMEOUT_MS = 7_000;

let studioTtsBlockedUntil = 0;
let liteTtsBlockedUntil = 0;

export interface SynthesizedBanterAudio {
  audio: string;
  mimeType: string;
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

function resolveTurnSlot(
  turn: BanterTurn,
  hostA: HostPersona,
  hostB: HostPersona,
): "A" | "B" {
  if (turn.slot === "B") return "B";
  if (turn.slot === "A") return "A";
  return turn.host.trim().toLowerCase() === hostB.name.toLowerCase()
    ? "B"
    : "A";
}

function shapeConversationalLine(
  speakerName: string,
  text: string,
): string {
  const withPacing = text.replace(/\s+—\s+/g, ", ").trim();
  return `${speakerName}: ${withPacing}`;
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

  // ~140ms pause between alternating hosts (24kHz * 2 bytes * 0.14s = 6720 bytes)
  const silenceGap = Buffer.alloc(6720);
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
            return {
              text: shapeConversationalLine(persona.name, turn.text),
              speechMetadata: {
                speaker: persona.name,
                style: `${persona.persona} Speaking naturally in real-time FM radio co-host banter, unhurried cadence, never stiff or robotic.`,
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

async function synthesizeWithGeminiLite(
  turns: BanterTurn[],
  hostA: HostPersona,
  hostB: HostPersona,
): Promise<string> {
  const wavBuffers = await Promise.all(
    turns.map(async (turn) => {
      const persona = resolveTurnPersona(turn, hostA, hostB);
      const cleanLine = turn.text.replace(/\s+—\s+/g, ", ").trim();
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
                    style: `${persona.persona} Warm, natural FM radio co-host cadence.`,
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
    }),
  );

  return stitchWavBuffers(wavBuffers).toString("base64");
}

function splitSpeechChunks(text: string, maxLen = 180): string[] {
  const normalized = text.replace(/\s+—\s+/g, ", ").replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  if (normalized.length <= maxLen) return [normalized];

  const chunks: string[] = [];
  let remaining = normalized;
  while (remaining.length > maxLen) {
    const slice = remaining.slice(0, maxLen);
    let splitAt = Math.max(
      slice.lastIndexOf(". "),
      slice.lastIndexOf("! "),
      slice.lastIndexOf("? "),
      slice.lastIndexOf(", "),
    );
    if (splitAt < Math.floor(maxLen * 0.45)) {
      splitAt = slice.lastIndexOf(" ");
    }
    if (splitAt <= 0) {
      splitAt = maxLen;
    } else {
      splitAt += 1;
    }
    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks.filter(Boolean);
}

function resolveBackupAccent(
  voice: HostPersona["voice"],
  slot: "A" | "B",
  otherAccent?: string,
): string {
  const accentMap: Record<HostPersona["voice"], string> = {
    Charon: "en-GB",
    Zephyr: "en-US",
    Puck: "en-AU",
    Kore: "en-US",
    Fenrir: "en-GB",
  };
  let chosen = accentMap[voice] ?? (slot === "A" ? "en-US" : "en-GB");
  if (otherAccent && chosen === otherAccent) {
    chosen = chosen === "en-US" ? "en-GB" : "en-US";
  }
  return chosen;
}

async function synthesizeWithBackupEnglishTts(
  turns: BanterTurn[],
  hostA: HostPersona,
  hostB: HostPersona,
): Promise<string> {
  const accentA = resolveBackupAccent(hostA.voice, "A");
  const accentB = resolveBackupAccent(hostB.voice, "B", accentA);

  const requests: Array<{ text: string; tl: string }> = [];
  for (const turn of turns) {
    const slot = resolveTurnSlot(turn, hostA, hostB);
    const tl = slot === "B" ? accentB : accentA;
    for (const chunk of splitSpeechChunks(turn.text, 180)) {
      requests.push({ text: chunk, tl });
    }
  }

  if (requests.length === 0) {
    throw new Error("No spoken lines to synthesize.");
  }

  const mp3Chunks = await Promise.all(
    requests.map(async ({ text, tl }) => {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${encodeURIComponent(
        tl,
      )}&client=tw-ob&q=${encodeURIComponent(text)}`;
      const res = await fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        },
        signal: AbortSignal.timeout(BACKUP_TTS_TIMEOUT_MS),
      });
      if (!res.ok) {
        throw new Error(`Backup voice service returned ${res.status}.`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 128) {
        throw new Error("Backup voice service returned empty audio.");
      }
      return buf;
    }),
  );

  return Buffer.concat(mp3Chunks).toString("base64");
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
): Promise<SynthesizedBanterAudio> {
  const [hostA, hostB] = sanitizeHostDuo(rawHosts);
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());
  let quotaHit = false;

  if (hasGeminiKey && Date.now() >= studioTtsBlockedUntil) {
    try {
      const audio = await synthesizeWithGeminiStudio(turns, hostA, hostB);
      return { audio, mimeType: "audio/wav" };
    } catch (error) {
      if (getErrorStatus(error) === 429) {
        quotaHit = true;
        studioTtsBlockedUntil = Date.now() + getQuotaCooldownMs(error);
      }
    }
  } else if (hasGeminiKey) {
    quotaHit = true;
  }

  if (hasGeminiKey && Date.now() >= liteTtsBlockedUntil) {
    try {
      const audio = await synthesizeWithGeminiLite(turns, hostA, hostB);
      return { audio, mimeType: "audio/wav" };
    } catch (error) {
      if (getErrorStatus(error) === 429) {
        quotaHit = true;
        liteTtsBlockedUntil = Date.now() + getQuotaCooldownMs(error);
      }
    }
  }

  const backupAudio = await synthesizeWithBackupEnglishTts(turns, hostA, hostB);
  return {
    audio: backupAudio,
    mimeType: "audio/mpeg",
    ttsQuotaExceeded: quotaHit,
    ttsNotice: quotaHit
      ? "Studio Gemini voice limit reached — playing backup English radio voices."
      : undefined,
  };
}
