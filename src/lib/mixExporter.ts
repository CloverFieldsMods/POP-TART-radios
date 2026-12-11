import {
  scheduleNeedleDrop,
  scheduleRadioChime,
  scheduleShowIntro,
  scheduleShowOutro,
  scheduleTonearmLift,
} from "./sfx";
import { resolveExportFetchUrl } from "./apiClient";
import { computeBufferLoudnessGain } from "./audioLeveling";
import type { RecordedMixSegment } from "../types";

const EXPORT_SAMPLE_RATE = 44_100;
const MAX_EXPORT_SECONDS = 20 * 60; // 20 minute safety cap for browser memory

export interface ExportMixOptions {
  showName: string;
  segments: RecordedMixSegment[];
  includeSfx: boolean;
  includeFades: boolean;
  fadeSeconds?: number;
  musicVolume?: number;
  voiceVolume?: number;
  onProgress?: (label: string, percent: number) => void;
}

export interface ExportMixResult {
  filename: string;
  downloadUrl: string;
  sizeBytes: number;
  durationSec: number;
  includedAudioCount: number;
  skippedCount: number;
  truncated: boolean;
}

function resolveFetchUrl(rawUrl: string): string {
  return resolveExportFetchUrl(rawUrl);
}

function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataByteLength = numFrames * blockAlign;
  const totalBytes = 44 + dataByteLength;

  const arrayBuffer = new ArrayBuffer(totalBytes);
  const view = new DataView(arrayBuffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM format chunk size
  view.setUint16(20, 1, true); // PCM = 1
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // 16-bit
  writeAscii(36, "data");
  view.setUint32(40, dataByteLength, true);

  const left = buffer.getChannelData(0);
  const right = numChannels > 1 ? buffer.getChannelData(1) : left;
  let offset = 44;

  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    offset += 2;
    if (numChannels > 1) {
      const r = Math.max(-1, Math.min(1, right[i]));
      view.setInt16(offset, r < 0 ? r * 0x8000 : r * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: "audio/wav" });
}

export function sanitizeExportFilename(showName: string): string {
  const cleaned = showName
    .trim()
    .replace(/[^a-zA-Z0-9\s_-]+/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  return `${cleaned || "POP-Studio"}-Session-Mix.wav`;
}

export function triggerBlobUrlDownload(url: string, filename: string): void {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => {
    anchor.remove();
  }, 500);
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  triggerBlobUrlDownload(url, filename);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
}

export function estimateRecordedDurationSec(
  segments: RecordedMixSegment[],
  includeSfx: boolean,
): number {
  let total = 0;
  for (const seg of segments) {
    if (seg.kind === "sfx-intro") {
      if (includeSfx) total += 1.9;
    } else if (seg.kind === "sfx-chime") {
      if (includeSfx) total += 1.35;
    } else if (seg.kind === "sfx-outro") {
      if (includeSfx) total += 1.45;
    } else if (seg.kind === "break") {
      if (seg.audioUrl) {
        const rate = seg.playbackRate && seg.playbackRate > 0 ? seg.playbackRate : 1;
        total += (seg.playedDurationSec ?? 12) / rate + 0.45;
      }
    } else if (seg.kind === "track") {
      if (seg.audioUrl) {
        total += (seg.playedDurationSec ?? 28) + 0.35;
      }
    }
  }
  return total;
}

export async function exportSessionMixWav({
  showName,
  segments,
  includeSfx,
  includeFades,
  fadeSeconds = 2.8,
  musicVolume = 1,
  voiceVolume = 1,
  onProgress,
}: ExportMixOptions): Promise<ExportMixResult> {
  if (segments.length === 0) {
    throw new Error("No session audio has been recorded yet.");
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx || typeof OfflineAudioContext === "undefined") {
    throw new Error("Audio mix export is not supported in this browser.");
  }

  const decodeCtx = new AudioCtx();
  const decodedCache = new Map<string, AudioBuffer>();
  const audioSegments = segments.filter(
    (s) => (s.kind === "break" || s.kind === "track") && Boolean(s.audioUrl),
  );

  let skippedCount = 0;
  let includedAudioCount = 0;
  let lastDecodeError: string | null = null;

  try {
    for (let i = 0; i < audioSegments.length; i++) {
      const seg = audioSegments[i];
      const rawUrl = seg.audioUrl!;
      onProgress?.(
        `Preparing audio (${i + 1}/${audioSegments.length}): ${seg.label}`,
        Math.round(((i + 0.5) / Math.max(1, audioSegments.length)) * 55),
      );

      if (decodedCache.has(rawUrl)) {
        includedAudioCount += 1;
        continue;
      }

      try {
        const res = await fetch(resolveFetchUrl(rawUrl));
        if (!res.ok) {
          skippedCount += 1;
          lastDecodeError = `HTTP ${res.status} while loading ${seg.label}`;
          continue;
        }
        const rawBytes = await res.arrayBuffer();
        if (rawBytes.byteLength === 0) {
          skippedCount += 1;
          lastDecodeError = `Empty audio data for ${seg.label}`;
          continue;
        }
        const decoded = await decodeCtx.decodeAudioData(rawBytes.slice(0));
        decodedCache.set(rawUrl, decoded);
        includedAudioCount += 1;
      } catch (err) {
        skippedCount += 1;
        lastDecodeError =
          err instanceof Error
            ? err.message
            : `Failed to decode ${seg.label}`;
      }
    }
  } finally {
    void decodeCtx.close().catch(() => {});
  }

  const hasPlayableSfx =
    includeSfx &&
    segments.some(
      (s) =>
        s.kind === "sfx-intro" ||
        s.kind === "sfx-chime" ||
        s.kind === "sfx-outro",
    );

  if (includedAudioCount === 0 && !hasPlayableSfx) {
    if (audioSegments.length > 0 && lastDecodeError) {
      throw new Error(
        `Could not prepare any recorded audio clips (${lastDecodeError}).`,
      );
    }
    throw new Error(
      "No downloadable audio clips were captured in this session yet.",
    );
  }

  onProgress?.("Building studio mix timeline…", 65);

  type ScheduledStep =
    | { type: "sfx-intro"; startSec: number }
    | { type: "sfx-chime"; startSec: number }
    | { type: "sfx-outro"; startSec: number }
    | {
        type: "buffer";
        startSec: number;
        durationSec: number;
        playbackRate: number;
        buffer: AudioBuffer;
        fadeIn: boolean;
        fadeOut: boolean;
        gainLevel: number;
        needleDrop: boolean;
        tonearmLift: boolean;
      };

  const clampedMusicVol = Math.max(0.3, Math.min(1, musicVolume));
  const clampedVoiceVol = Math.max(0.4, Math.min(1, voiceVolume));
  const clampedFadeSec = Math.max(0.8, Math.min(6, fadeSeconds));

  const timeline: ScheduledStep[] = [];
  let cursorSec = 0.15;
  let truncated = false;

  for (const seg of segments) {
    if (cursorSec >= MAX_EXPORT_SECONDS) {
      truncated = true;
      break;
    }

    if (seg.kind === "sfx-intro") {
      if (includeSfx) {
        timeline.push({ type: "sfx-intro", startSec: cursorSec });
        cursorSec += 1.85;
      }
      continue;
    }

    if (seg.kind === "sfx-chime") {
      if (includeSfx) {
        timeline.push({ type: "sfx-chime", startSec: cursorSec });
        cursorSec += 1.3;
      }
      continue;
    }

    if (seg.kind === "sfx-outro") {
      if (includeSfx) {
        timeline.push({ type: "sfx-outro", startSec: cursorSec });
        cursorSec += 1.5;
      }
      continue;
    }

    if (!seg.audioUrl) continue;
    const buffer = decodedCache.get(seg.audioUrl);
    if (!buffer || buffer.duration <= 0) continue;

    const playbackRate =
      seg.kind === "break" &&
      typeof seg.playbackRate === "number" &&
      Number.isFinite(seg.playbackRate)
        ? Math.max(0.85, Math.min(1.2, seg.playbackRate))
        : 1;

    const sourceDur =
      typeof seg.playedDurationSec === "number" && seg.playedDurationSec > 0.25
        ? Math.min(buffer.duration, seg.playedDurationSec)
        : buffer.duration;
    const outputDur = sourceDur / playbackRate;
    const remainingBudget = MAX_EXPORT_SECONDS - cursorSec;
    if (remainingBudget <= 0.3) {
      truncated = true;
      break;
    }
    const playDur = Math.min(outputDur, remainingBudget);
    if (playDur < outputDur - 0.1) {
      truncated = true;
    }

    const { gain: clipNormGain } = computeBufferLoudnessGain(
      buffer,
      seg.kind === "break" ? "voice" : "music",
    );

    if (seg.kind === "break") {
      timeline.push({
        type: "buffer",
        startSec: cursorSec,
        durationSec: playDur,
        playbackRate,
        buffer,
        fadeIn: false,
        fadeOut: false,
        gainLevel: clampedVoiceVol * clipNormGain,
        needleDrop: false,
        tonearmLift: false,
      });
      cursorSec += playDur + 0.5;
    } else if (seg.kind === "track") {
      timeline.push({
        type: "buffer",
        startSec: cursorSec,
        durationSec: playDur,
        playbackRate: 1,
        buffer,
        fadeIn: includeFades && Boolean(seg.fadeIn) && playDur > 2.4,
        fadeOut: includeFades && Boolean(seg.fadeOut) && playDur > 2.4,
        gainLevel: clampedMusicVol * clipNormGain,
        needleDrop: includeSfx && Boolean(seg.includeNeedleDrop),
        tonearmLift: includeSfx && Boolean(seg.includeTonearmLift),
      });
      cursorSec += playDur + 0.4;
    }
  }

  if (timeline.length === 0) {
    throw new Error("No playable audio segments were available to render.");
  }

  const totalDurationSec = Math.max(1, cursorSec + 0.35);
  const totalFrames = Math.ceil(totalDurationSec * EXPORT_SAMPLE_RATE);

  onProgress?.("Rendering stereo WAV mix…", 78);

  const offlineCtx = new OfflineAudioContext(
    2,
    totalFrames,
    EXPORT_SAMPLE_RATE,
  );

  // Soft studio master limiter so leveled tracks + layered SFX peaks never clip 16-bit PCM
  const masterBus = offlineCtx.createDynamicsCompressor();
  masterBus.threshold.setValueAtTime(-1.2, 0);
  masterBus.knee.setValueAtTime(3, 0);
  masterBus.ratio.setValueAtTime(10, 0);
  masterBus.attack.setValueAtTime(0.002, 0);
  masterBus.release.setValueAtTime(0.08, 0);
  masterBus.connect(offlineCtx.destination);

  for (const step of timeline) {
    if (step.type === "sfx-intro") {
      scheduleShowIntro(offlineCtx, masterBus, step.startSec);
      continue;
    }
    if (step.type === "sfx-chime") {
      scheduleRadioChime(offlineCtx, masterBus, step.startSec);
      continue;
    }
    if (step.type === "sfx-outro") {
      scheduleShowOutro(offlineCtx, masterBus, step.startSec);
      continue;
    }

    if (step.needleDrop) {
      scheduleNeedleDrop(offlineCtx, masterBus, step.startSec);
    }

    const src = offlineCtx.createBufferSource();
    src.buffer = step.buffer;
    src.playbackRate.setValueAtTime(step.playbackRate, step.startSec);
    const gain = offlineCtx.createGain();
    const start = step.startSec;
    const end = step.startSec + step.durationSec;
    const targetGain = step.gainLevel;

    if (step.fadeIn) {
      const fadeInDur = Math.min(clampedFadeSec, step.durationSec * 0.35);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(targetGain, start + fadeInDur);
    } else {
      gain.gain.setValueAtTime(targetGain, start);
    }

    if (step.fadeOut) {
      const fadeOutDur = Math.min(clampedFadeSec, step.durationSec * 0.35);
      const fadeStart = Math.max(start + 0.1, end - fadeOutDur);
      gain.gain.setValueAtTime(targetGain, fadeStart);
      gain.gain.linearRampToValueAtTime(0.001, end);
    }

    src.connect(gain);
    gain.connect(masterBus);
    src.start(start, 0, step.durationSec * step.playbackRate);

    if (step.tonearmLift && step.durationSec > 0.4) {
      scheduleTonearmLift(
        offlineCtx,
        masterBus,
        Math.max(start, end - 0.14),
      );
    }
  }

  const renderedBuffer = await offlineCtx.startRendering();
  onProgress?.("Encoding WAV file…", 94);

  const wavBlob = encodeAudioBufferToWav(renderedBuffer);
  const filename = sanitizeExportFilename(showName);
  const downloadUrl = URL.createObjectURL(wavBlob);
  triggerBlobUrlDownload(downloadUrl, filename);
  onProgress?.("Mix ready!", 100);

  return {
    filename,
    downloadUrl,
    sizeBytes: wavBlob.size,
    durationSec: totalDurationSec,
    includedAudioCount,
    skippedCount,
    truncated,
  };
}
