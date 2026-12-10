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
      ? "Warm natural male FM radio host voice, rich studio close-mic presence"
      : "Natural warm female FM radio host voice, clear studio close-mic presence";
  return `${vocalRole}. ${persona.persona} Unhurried, conversational, never stiff or robotic.`;
}

function shapeConversationalLine(
  speakerName: string,
  text: string,
  withSpeakerPrefix: boolean,
): string {
  const cleaned = text.replace(/\s+—\s+/g, ", ").replace(/\s+/g, " ").trim();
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
            return {
              text: shapeConversationalLine(persona.name, turn.text, true),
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

async function runEdgeTtsStream(
  text: string,
  voice: string,
  lang: string,
  rate: string,
  pitch: string,
): Promise<Buffer> {
  const tts = new EdgeTTS({
    voice,
    lang,
    outputFormat: "audio-24khz-48kbitrate-mono-mp3",
    rate,
    pitch,
    timeout: EDGE_TTS_TIMEOUT_MS,
  });

  const chunks: Buffer[] = [];
  for await (const chunk of tts.streamAudio(text)) {
    if (Buffer.isBuffer(chunk)) {
      chunks.push(chunk);
    }
  }
  const combined = Buffer.concat(chunks);
  if (combined.length < 128) {
    throw new Error("Neural voice service returned empty audio.");
  }
  return combined;
}

const stickyNeuralVoiceByPreset = new Map<
  string,
  { voice: string; lang: string }
>();

async function synthesizeWithEdgeNeuralTts(
  turns: BanterTurn[],
  hostA: HostPersona,
  hostB: HostPersona,
  singleSpeaker: boolean,
): Promise<string> {
  const optA = getVoiceOption(hostA.voice);
  const optB = getVoiceOption(hostB.voice);

  const synthTurn = async (
    text: string,
    persona: HostPersona,
    candidates: Array<{ voice: string; lang: string }>,
    lockedVoice?: { voice: string; lang: string },
    avoidVoice?: string,
    extraHz = 0,
  ): Promise<{ buf: Buffer; usedVoice: { voice: string; lang: string } }> => {
    const cleanText = shapeConversationalLine(persona.name, text, false);
    if (!cleanText) {
      throw new Error("Empty speech turn.");
    }

    const rate = formatEdgeRate(persona.speed ?? 1.0);
    const pitch = formatEdgePitch(persona.pitch ?? 1.0, extraHz);

    // If this host already spoke in this break, NEVER switch to a different voice.
    // Retry the exact locked voice instead so the host stays consistent line-to-line.
    if (lockedVoice) {
      let lastErr: unknown = null;
      const retryDelays = [350, 800, 1400];
      for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
        try {
          const buf = await runEdgeTtsStream(
            cleanText,
            lockedVoice.voice,
            lockedVoice.lang,
            rate,
            pitch,
          );
          return { buf, usedVoice: lockedVoice };
        } catch (err) {
          lastErr = err;
          if (attempt < retryDelays.length) {
            await new Promise((r) => setTimeout(r, retryDelays[attempt]));
          }
        }
      }
      throw lastErr ?? new Error("Locked neural voice synthesis failed.");
    }

    const stickyKey = `${persona.voice}::avoid=${avoidVoice ?? ""}`;
    const sticky = stickyNeuralVoiceByPreset.get(stickyKey);

    const nonAvoided = candidates.filter((c) => c.voice !== avoidVoice);
    const avoided = candidates.filter((c) => c.voice === avoidVoice);
    const orderedBase = [...nonAvoided, ...avoided];
    const ordered =
      sticky && orderedBase.some((c) => c.voice === sticky.voice)
        ? [sticky, ...orderedBase.filter((c) => c.voice !== sticky.voice)]
        : orderedBase;

    let lastErr: unknown = null;
    for (const candidate of ordered) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const buf = await runEdgeTtsStream(
            cleanText,
            candidate.voice,
            candidate.lang,
            rate,
            pitch,
          );
          stickyNeuralVoiceByPreset.set(stickyKey, candidate);
          return { buf, usedVoice: candidate };
        } catch (err) {
          lastErr = err;
          await new Promise((r) => setTimeout(r, attempt === 0 ? 300 : 450));
        }
      }
    }
    throw lastErr ?? new Error("Neural voice synthesis failed.");
  };

  if (singleSpeaker) {
    const mergedText = turns.map((t) => t.text.trim()).filter(Boolean).join(" ");
    const { buf } = await synthTurn(mergedText, hostA, optA.neuralVoices);
    return buf.toString("base64");
  }

  const mp3Buffers: Buffer[] = [];
  let chosenVoiceA: { voice: string; lang: string } | undefined;
  let chosenVoiceB: { voice: string; lang: string } | undefined;

  for (let i = 0; i < turns.length; i++) {
    const turn = turns[i];
    const persona = resolveTurnPersona(turn, hostA, hostB);
    const isB =
      turn.slot === "B" ||
      (turn.slot !== "A" &&
        turn.host.trim().toLowerCase() === hostB.name.toLowerCase());
    const candidates = isB ? optB.neuralVoices : optA.neuralVoices;
    const lockedVoice = isB ? chosenVoiceB : chosenVoiceA;
    const avoidVoice = isB ? chosenVoiceA?.voice : chosenVoiceB?.voice;

    // Slight pitch offset only if both slots ended up on the exact same voice
    const sameGenderFallback =
      optA.gender === optB.gender && hostA.voice === hostB.voice;
    const extraHz = sameGenderFallback ? (isB ? 5 : -5) : 0;

    const { buf, usedVoice } = await synthTurn(
      turn.text,
      persona,
      candidates,
      lockedVoice,
      avoidVoice,
      extraHz,
    );
    if (isB && !chosenVoiceB) chosenVoiceB = usedVoice;
    if (!isB && !chosenVoiceA) chosenVoiceA = usedVoice;
    mp3Buffers.push(buf);

    if (i < turns.length - 1) {
      await new Promise((r) => setTimeout(r, 250));
    }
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

    // 2. Single-speaker (Solo DJ / Voice Preview) or non-429 fallback uses gemini-3.8-flash-lite-tts
    if (Date.now() >= liteTtsBlockedUntil) {
      try {
        const audio = await synthesizeWithGeminiLite(
          turns,
          hostA,
          hostB,
          singleSpeaker,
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
      edgeTtsBlockedUntil = Date.now() + 30_000;
    }
  }

  // 4. Clean handoff to gender-matched browser/system voices (never rusty single-gender translate_tts)
  return {
    audio: null,
    mimeType: null,
    ttsQuotaExceeded: quotaHit,
    ttsNotice: quotaHit
      ? "Studio Gemini voice limit reached — using your device's natural voices."
      : undefined,
  };
}
