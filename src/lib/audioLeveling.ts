import { resolveExportFetchUrl } from "./apiClient";
import type { Track } from "../types";

export const TARGET_MUSIC_RMS = 0.162; // ~ -15.8 dBFS weighted active RMS
export const TARGET_VOICE_RMS = 0.195; // ~ -14.2 dBFS active speech RMS (matches music perceived loudness)
export const YOUTUBE_NOMINAL_VOLUME = 0.72; // Leaves ~+2.85 dB upward headroom to boost quiet YouTube songs
export const DESKTOP_WATCH_NOMINAL_VOLUME = 0.94; // Desktop watchWindow runs real-time Web Audio AGC targeting TARGET_MUSIC_RMS

export interface LoudnessMetrics {
  activeRms: number;
  rmsDb: number;
  peak: number;
}

export interface PreparedTrackAudio {
  playbackUrl: string;
  gain: number;
  rmsDb: number | null;
  isObjectBlob: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function softLimitSample(sample: number, ceiling = 0.95, kneeStart = 0.8): number {
  const abs = Math.abs(sample);
  if (abs <= kneeStart) return sample;
  const headroom = Math.max(0.01, ceiling - kneeStart);
  const excess = (abs - kneeStart) / headroom;
  const limited = kneeStart + headroom * Math.tanh(excess);
  return sample < 0 ? -limited : limited;
}

/**
 * Computes broadcast-weighted, gated active RMS across an AudioBuffer.
 * Applies a lightweight ~110Hz 1-pole highpass filter to the measurement pass
 * so heavy sub-bass doesn't trick quiet vocals/acoustic tracks into reading overly loud,
 * and gates out silence/intros below -38 dBFS or 14% of peak frame RMS.
 */
export function computeActiveLoudness(buffer: AudioBuffer): LoudnessMetrics {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = Math.max(8000, buffer.sampleRate || 44100);
  const length = buffer.length;
  if (numChannels === 0 || length === 0) {
    return { activeRms: TARGET_MUSIC_RMS, rmsDb: -15.8, peak: 0.5 };
  }

  // Subsample cleanly on very long files (>4 minutes) so analysis always finishes in <25ms
  const stride = length > sampleRate * 240 ? 2 : 1;
  const effectiveRate = sampleRate / stride;
  const windowFrames = Math.max(128, Math.floor(effectiveRate * 0.05)); // 50ms windows

  // 1-pole highpass (~110Hz) coefficient
  const hpAlpha = Math.exp((-2 * Math.PI * 110) / effectiveRate);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let peak = 0;
  const frameRmsList: number[] = [];

  const prevX = new Float64Array(numChannels);
  const prevY = new Float64Array(numChannels);

  let accSq = 0;
  let accCount = 0;

  for (let i = 0; i < length; i += stride) {
    let samplePower = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      const raw = channels[ch][i];
      const absRaw = raw < 0 ? -raw : raw;
      if (absRaw > peak) peak = absRaw;

      const hp = hpAlpha * (prevY[ch] + raw - prevX[ch]);
      prevX[ch] = raw;
      prevY[ch] = hp;
      samplePower += hp * hp;
    }

    accSq += samplePower / numChannels;
    accCount += 1;

    if (accCount >= windowFrames) {
      frameRmsList.push(Math.sqrt(accSq / accCount));
      accSq = 0;
      accCount = 0;
    }
  }

  if (accCount >= Math.floor(windowFrames * 0.25)) {
    frameRmsList.push(Math.sqrt(accSq / accCount));
  }

  if (frameRmsList.length === 0) {
    return { activeRms: TARGET_MUSIC_RMS, rmsDb: -15.8, peak };
  }

  let maxFrameRms = 0;
  for (let k = 0; k < frameRmsList.length; k++) {
    if (frameRmsList[k] > maxFrameRms) {
      maxFrameRms = frameRmsList[k];
    }
  }

  const gate = Math.max(0.012, maxFrameRms * 0.14);
  let gatedSqSum = 0;
  let gatedCount = 0;
  for (let k = 0; k < frameRmsList.length; k++) {
    const r = frameRmsList[k];
    if (r >= gate) {
      gatedSqSum += r * r;
      gatedCount += 1;
    }
  }

  const activeRms =
    gatedCount > 0 ? Math.sqrt(gatedSqSum / gatedCount) : Math.max(0.02, maxFrameRms);
  const rmsDb = 20 * Math.log10(Math.max(1e-5, activeRms));

  return { activeRms, rmsDb, peak };
}

export function computeBufferLoudnessGain(
  buffer: AudioBuffer,
  kind: "music" | "voice",
): { gain: number; metrics: LoudnessMetrics } {
  const metrics = computeActiveLoudness(buffer);
  const targetRms = kind === "voice" ? TARGET_VOICE_RMS : TARGET_MUSIC_RMS;
  const minGain = kind === "voice" ? 0.45 : 0.34;
  const maxGain = kind === "voice" ? 4.0 : 3.2;

  const gain =
    metrics.activeRms > 0.008
      ? clamp(targetRms / metrics.activeRms, minGain, maxGain)
      : 1.0;

  return { gain, metrics };
}

export function computeYoutubeVolumeTrim(
  measuredMusicRmsDb: number | null,
  isDesktopWatch = false,
): number {
  if (isDesktopWatch) {
    return DESKTOP_WATCH_NOMINAL_VOLUME;
  }
  if (measuredMusicRmsDb === null || !Number.isFinite(measuredMusicRmsDb)) {
    return YOUTUBE_NOMINAL_VOLUME;
  }
  // YouTube already turns tracks hotter than -14 LUFS down to -14 LUFS,
  // while tracks quieter than -14 LUFS are left unboosted.
  if (measuredMusicRmsDb >= -14.5) {
    return YOUTUBE_NOMINAL_VOLUME;
  }
  const deficitDb = Math.min(8.5, -14.5 - measuredMusicRmsDb);
  const boost = Math.pow(10, deficitDb / 24);
  return clamp(YOUTUBE_NOMINAL_VOLUME * boost, YOUTUBE_NOMINAL_VOLUME, 1.0);
}

// LRU cache of analyzed track loudness & blob URLs for CORS-safe instant playback
const MAX_CACHED_TRACKS = 36;
const trackCache = new Map<string, PreparedTrackAudio>();
const inFlightTrackPreparations = new Map<string, Promise<PreparedTrackAudio>>();
let activePinnedBlobUrl: string | null = null;

function getTrackCacheKey(track: Pick<Track, "id" | "preview">): string {
  return `${track.id}::${track.preview ?? ""}`;
}

export function pinActivePlaybackUrl(url: string | null) {
  activePinnedBlobUrl = url;
}

export function getCachedTrackAudio(
  track: Pick<Track, "id" | "preview"> | null | undefined,
): PreparedTrackAudio | null {
  if (!track?.preview) return null;
  const key = getTrackCacheKey(track);
  const found = trackCache.get(key);
  if (!found) return null;
  // Refresh LRU order
  trackCache.delete(key);
  trackCache.set(key, found);
  return found;
}

function setCachedTrackAudio(key: string, value: PreparedTrackAudio) {
  if (trackCache.has(key)) {
    trackCache.delete(key);
  }
  trackCache.set(key, value);
  while (trackCache.size > MAX_CACHED_TRACKS) {
    const oldestKey = trackCache.keys().next().value;
    if (!oldestKey) break;
    const evicted = trackCache.get(oldestKey);
    trackCache.delete(oldestKey);
    if (
      evicted?.isObjectBlob &&
      evicted.playbackUrl &&
      evicted.playbackUrl !== activePinnedBlobUrl
    ) {
      try {
        URL.revokeObjectURL(evicted.playbackUrl);
      } catch {
        // Ignore revoke errors
      }
    }
  }
}

export function clearTrackLoudnessCache() {
  for (const entry of trackCache.values()) {
    if (entry.isObjectBlob && entry.playbackUrl && entry.playbackUrl !== activePinnedBlobUrl) {
      try {
        URL.revokeObjectURL(entry.playbackUrl);
      } catch {
        // Ignore
      }
    }
  }
  trackCache.clear();
}

let sharedDecodeCtx: AudioContext | null = null;

async function decodeBytesSafely(rawBytes: ArrayBuffer): Promise<AudioBuffer | null> {
  if (typeof window === "undefined") return null;
  try {
    if (!sharedDecodeCtx || sharedDecodeCtx.state === "closed") {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        sharedDecodeCtx = new AudioCtx();
      }
    }
    if (sharedDecodeCtx) {
      return await sharedDecodeCtx.decodeAudioData(rawBytes.slice(0));
    }
    if (typeof OfflineAudioContext !== "undefined") {
      const offline = new OfflineAudioContext(1, 1, 24000);
      return await offline.decodeAudioData(rawBytes.slice(0));
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchAudioBytes(rawUrl: string): Promise<{
  bytes: ArrayBuffer;
  mimeType: string;
} | null> {
  const tryFetch = async (url: string, mode?: RequestMode) => {
    const res = await fetch(url, {
      ...(mode ? { mode } : {}),
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return null;
    const mimeType =
      res.headers.get("content-type")?.split(";")[0]?.trim() || "audio/mp4";
    const bytes = await res.arrayBuffer();
    if (bytes.byteLength === 0) return null;
    return { bytes, mimeType };
  };

  if (rawUrl.startsWith("blob:") || rawUrl.startsWith("data:") || rawUrl.startsWith("/")) {
    try {
      return await tryFetch(rawUrl);
    } catch {
      return null;
    }
  }

  try {
    const direct = await tryFetch(rawUrl, "cors");
    if (direct) return direct;
  } catch {
    // Fall back to same-origin audio proxy
  }

  const proxiedUrl = resolveExportFetchUrl(rawUrl);
  if (proxiedUrl !== rawUrl) {
    try {
      const proxied = await tryFetch(proxiedUrl);
      if (proxied) return proxied;
    } catch {
      // Ignore proxy fetch errors
    }
  }

  return null;
}

/**
 * Fetches (if external) and analyzes a track's audio preview/file to compute exact
 * broadcast loudness gain & RMS dB, returning a CORS-safe blob URL when fetched remotely.
 */
export async function analyzeAndPrepareTrackAudio(
  track: Pick<Track, "id" | "preview" | "isLocalFile"> | null | undefined,
): Promise<PreparedTrackAudio | null> {
  if (!track?.preview) return null;
  const cached = getCachedTrackAudio(track);
  if (cached) return cached;

  const key = getTrackCacheKey(track);
  const inflight = inFlightTrackPreparations.get(key);
  if (inflight) return inflight;

  const promise = (async (): Promise<PreparedTrackAudio> => {
    const rawUrl = track.preview!;
    try {
      const fetched = await fetchAudioBytes(rawUrl);
      if (!fetched) {
        return {
          playbackUrl: resolveExportFetchUrl(rawUrl),
          gain: 1.0,
          rmsDb: null,
          isObjectBlob: false,
        };
      }

      let playbackUrl = rawUrl;
      let isObjectBlob = false;
      if (!track.isLocalFile && !rawUrl.startsWith("blob:") && !rawUrl.startsWith("data:")) {
        playbackUrl = URL.createObjectURL(
          new Blob([fetched.bytes], { type: fetched.mimeType || "audio/mp4" }),
        );
        isObjectBlob = true;
      }

      const decoded = await decodeBytesSafely(fetched.bytes);
      if (!decoded) {
        const result: PreparedTrackAudio = {
          playbackUrl,
          gain: 1.0,
          rmsDb: null,
          isObjectBlob,
        };
        setCachedTrackAudio(key, result);
        return result;
      }

      const { gain, metrics } = computeBufferLoudnessGain(decoded, "music");
      const result: PreparedTrackAudio = {
        playbackUrl,
        gain,
        rmsDb: Number(metrics.rmsDb.toFixed(2)),
        isObjectBlob,
      };
      setCachedTrackAudio(key, result);
      return result;
    } catch {
      return {
        playbackUrl: resolveExportFetchUrl(rawUrl),
        gain: 1.0,
        rmsDb: null,
        isObjectBlob: false,
      };
    } finally {
      inFlightTrackPreparations.delete(key);
    }
  })();

  inFlightTrackPreparations.set(key, promise);
  return promise;
}

export function prefetchTrackLoudness(
  track: Pick<Track, "id" | "preview" | "isLocalFile"> | null | undefined,
): void {
  if (!track?.preview) return;
  if (getCachedTrackAudio(track)) return;
  void analyzeAndPrepareTrackAudio(track);
}

export interface BroadcastAudioBus {
  context: AudioContext;
  analyser: AnalyserNode;
  setMode: (mode: "music" | "voice", trackGain?: number) => void;
  resume: () => void;
}

const audioBusRegistry = new WeakMap<HTMLAudioElement, BroadcastAudioBus>();

/**
 * Attaches a single-owner Web Audio broadcast loudness bus to an HTMLAudioElement:
 * MediaElementSource -> Per-track RMS Trim Gain -> Broadcast Leveling Compressor -> Safety Limiter -> Analyser -> Speakers.
 */
export function ensureBroadcastAudioBus(
  audio: HTMLAudioElement | null,
): BroadcastAudioBus | null {
  if (!audio || typeof window === "undefined") return null;

  const existing = audioBusRegistry.get(audio);
  if (existing) {
    if (existing.context.state === "suspended") {
      void existing.context.resume().catch(() => {});
    }
    return existing;
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;

  try {
    audio.crossOrigin = "anonymous";
    const context = new AudioCtx();
    const source = context.createMediaElementSource(audio);

    const trimGain = context.createGain();
    trimGain.gain.setValueAtTime(1.0, context.currentTime);

    const compressor = context.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-17, context.currentTime);
    compressor.knee.setValueAtTime(12, context.currentTime);
    compressor.ratio.setValueAtTime(2.6, context.currentTime);
    compressor.attack.setValueAtTime(0.008, context.currentTime);
    compressor.release.setValueAtTime(0.16, context.currentTime);

    const limiter = context.createDynamicsCompressor();
    limiter.threshold.setValueAtTime(-1.2, context.currentTime);
    limiter.knee.setValueAtTime(2, context.currentTime);
    limiter.ratio.setValueAtTime(14, context.currentTime);
    limiter.attack.setValueAtTime(0.002, context.currentTime);
    limiter.release.setValueAtTime(0.07, context.currentTime);

    const analyser = context.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.72;

    source.connect(trimGain);
    trimGain.connect(compressor);
    compressor.connect(limiter);
    limiter.connect(analyser);
    analyser.connect(context.destination);

    const bus: BroadcastAudioBus = {
      context,
      analyser,
      setMode: (mode, trackGain = 1.0) => {
        const now = context.currentTime;
        const safeGain = clamp(
          Number.isFinite(trackGain) ? trackGain : 1.0,
          0.25,
          3.5,
        );
        trimGain.gain.setTargetAtTime(safeGain, now, 0.03);

        if (mode === "voice") {
          // Host breaks are already broadcast-mastered in voiceMastering.ts
          compressor.threshold.setTargetAtTime(-4, now, 0.04);
          compressor.knee.setTargetAtTime(4, now, 0.04);
          compressor.ratio.setTargetAtTime(1.3, now, 0.04);
        } else {
          compressor.threshold.setTargetAtTime(-17, now, 0.04);
          compressor.knee.setTargetAtTime(12, now, 0.04);
          compressor.ratio.setTargetAtTime(2.6, now, 0.04);
        }
      },
      resume: () => {
        if (context.state === "suspended") {
          void context.resume().catch(() => {});
        }
      },
    };

    audioBusRegistry.set(audio, bus);
    if (context.state === "suspended") {
      void context.resume().catch(() => {});
    }
    return bus;
  } catch {
    return null;
  }
}

export function getBroadcastAnalyserForAudio(
  audio: HTMLAudioElement | null,
): { context: AudioContext; analyser: AnalyserNode } | null {
  if (!audio) return null;
  const existing = audioBusRegistry.get(audio);
  if (!existing) return null;
  return { context: existing.context, analyser: existing.analyser };
}
