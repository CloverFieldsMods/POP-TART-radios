import { previewHostVoiceSmart } from "./apiClient";
import {
  computeBrowserSpeechProsody,
  pickBrowserSpeechDuo,
} from "./hosts";
import {
  scheduleNeedleDrop,
  scheduleRadioChime,
  scheduleShowIntro,
  scheduleTonearmLift,
} from "./sfx";
import type { HostDuo, HostPersona } from "../types";

export type TrailerChapterIndex = 0 | 1 | 2 | 3;
export type TeaserPlaybackState = "idle" | "loading" | "playing";

interface CachedTeaser {
  audio: string | null;
  mimeType: string | null;
}

class TrailerAudioController {
  private ctx: AudioContext | null = null;
  private enabled = false;
  private vinylBedNodes: {
    noise: AudioBufferSourceNode;
    padOscs: OscillatorNode[];
    masterGain: GainNode;
  } | null = null;
  private activeVoiceEl: HTMLAudioElement | null = null;
  private teaserCache = new Map<string, CachedTeaser>();
  private teaserRequestToken = 0;
  private stateListener: ((state: TeaserPlaybackState) => void) | null = null;

  public setTeaserStateListener(
    listener: ((state: TeaserPlaybackState) => void) | null,
  ) {
    this.stateListener = listener;
  }

  private emitTeaserState(state: TeaserPlaybackState) {
    this.stateListener?.(state);
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private startWarmVinylBed(ctx: AudioContext) {
    if (this.vinylBedNodes) return;

    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(1.0, now + 0.65);
    masterGain.connect(ctx.destination);

    // Subtle analog vinyl surface warmth loop
    const durationSec = 4;
    const buffer = ctx.createBuffer(
      1,
      Math.floor(ctx.sampleRate * durationSec),
      ctx.sampleRate,
    );
    const channel = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < channel.length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.025 * white) / 1.025;
      const crackle = Math.random() > 0.9985 ? (Math.random() * 2 - 1) * 0.45 : 0;
      channel[i] = lastOut * 0.65 + crackle;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = "bandpass";
    bandpass.frequency.setValueAtTime(1450, now);
    bandpass.Q.setValueAtTime(0.9, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.028, now);

    noise.connect(bandpass);
    bandpass.connect(noiseGain);
    noiseGain.connect(masterGain);
    noise.start(now);

    // Soft pastel Rhodes-like Cmaj9 drone bed (very low, non-intrusive)
    const padFreqs = [130.81, 196.0, 246.94, 293.66];
    const padOscs: OscillatorNode[] = [];
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = "lowpass";
    padFilter.frequency.setValueAtTime(620, now);

    const padGain = ctx.createGain();
    padGain.gain.setValueAtTime(0.016, now);
    padFilter.connect(padGain);
    padGain.connect(masterGain);

    for (const freq of padFreqs) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);
      osc.connect(padFilter);
      osc.start(now);
      padOscs.push(osc);
    }

    this.vinylBedNodes = { noise, padOscs, masterGain };
  }

  private stopWarmVinylBed() {
    const bed = this.vinylBedNodes;
    if (!bed || !this.ctx) {
      this.vinylBedNodes = null;
      return;
    }

    const now = this.ctx.currentTime;
    try {
      bed.masterGain.gain.cancelScheduledValues(now);
      bed.masterGain.gain.setValueAtTime(
        Math.max(0.0001, bed.masterGain.gain.value),
        now,
      );
      bed.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    } catch {
      // ignore gain ramp errors if context closed
    }

    window.setTimeout(() => {
      try {
        bed.noise.stop();
        bed.noise.disconnect();
      } catch {
        // ignore
      }
      for (const osc of bed.padOscs) {
        try {
          osc.stop();
          osc.disconnect();
        } catch {
          // ignore
        }
      }
      try {
        bed.masterGain.disconnect();
      } catch {
        // ignore
      }
    }, 200);

    this.vinylBedNodes = null;
  }

  public enableSound(chapter: TrailerChapterIndex): boolean {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    this.enabled = true;
    this.startWarmVinylBed(ctx);
    this.playChapterCue(chapter);
    return true;
  }

  public disableSound() {
    this.enabled = false;
    this.stopHostTeaser();
    this.stopWarmVinylBed();
  }

  public playChapterCue(chapter: TrailerChapterIndex) {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    if (chapter === 0) {
      scheduleShowIntro(ctx, ctx.destination, now);
    } else if (chapter === 1) {
      scheduleNeedleDrop(ctx, ctx.destination, now);
    } else if (chapter === 2) {
      scheduleRadioChime(ctx, ctx.destination, now);
    } else if (chapter === 3) {
      scheduleTonearmLift(ctx, ctx.destination, now);
    }
  }

  public stopHostTeaser() {
    this.teaserRequestToken += 1;
    if (this.activeVoiceEl) {
      try {
        this.activeVoiceEl.pause();
        this.activeVoiceEl.src = "";
      } catch {
        // ignore
      }
      this.activeVoiceEl = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    this.emitTeaserState("idle");
  }

  private playBrowserSpeechFallback(host: HostPersona, hosts: HostDuo, stationName: string) {
    if (
      typeof window === "undefined" ||
      !("speechSynthesis" in window) ||
      !this.enabled
    ) {
      this.emitTeaserState("idle");
      return;
    }

    const token = this.teaserRequestToken;
    const voices = window.speechSynthesis.getVoices();
    const duo = pickBrowserSpeechDuo(voices, hosts);
    const chosenVoice = duo.voiceA;
    const prosody = computeBrowserSpeechProsody(
      host,
      chosenVoice,
      duo.singleVoice,
      "A",
    );

    const utterance = new SpeechSynthesisUtterance(
      `You're listening to ${stationName}. Drop your tracklist in the crate and let's go live.`,
    );
    if (chosenVoice) {
      utterance.voice = chosenVoice;
      utterance.lang = chosenVoice.lang;
    }
    utterance.rate = prosody.rate;
    utterance.pitch = prosody.pitch;
    utterance.volume = 0.92;

    utterance.onend = () => {
      if (this.teaserRequestToken === token) {
        this.emitTeaserState("idle");
      }
    };
    utterance.onerror = () => {
      if (this.teaserRequestToken === token) {
        this.emitTeaserState("idle");
      }
    };

    try {
      window.speechSynthesis.cancel();
      window.speechSynthesis.resume();
      this.emitTeaserState("playing");
      window.speechSynthesis.speak(utterance);
    } catch {
      this.emitTeaserState("idle");
    }
  }

  public async playHostTeaser(
    hosts: HostDuo,
    stationName: string,
  ): Promise<void> {
    if (!this.enabled) return;

    this.stopHostTeaser();
    const token = ++this.teaserRequestToken;
    const host = hosts[0];
    const cleanStation = stationName.trim() || "POP Studio";
    const cacheKey = `${host.name}|${host.voice}|${host.speed ?? 1}|${host.pitch ?? 1}|${cleanStation}`;

    this.emitTeaserState("loading");

    try {
      let cached = this.teaserCache.get(cacheKey);
      if (!cached) {
        cached = await previewHostVoiceSmart(host, cleanStation);
        if (cached.audio) {
          this.teaserCache.set(cacheKey, cached);
        }
      }

      if (token !== this.teaserRequestToken || !this.enabled) {
        return;
      }

      if (cached.audio) {
        const mime = cached.mimeType || "audio/mpeg";
        const audio = new Audio(`data:${mime};base64,${cached.audio}`);
        audio.volume = 0.92;
        this.activeVoiceEl = audio;

        audio.onended = () => {
          if (this.teaserRequestToken === token) {
            this.activeVoiceEl = null;
            this.emitTeaserState("idle");
          }
        };
        audio.onerror = () => {
          if (this.teaserRequestToken === token) {
            this.activeVoiceEl = null;
            this.playBrowserSpeechFallback(host, hosts, cleanStation);
          }
        };

        this.emitTeaserState("playing");
        await audio.play();
        return;
      }

      this.playBrowserSpeechFallback(host, hosts, cleanStation);
    } catch {
      if (token === this.teaserRequestToken && this.enabled) {
        this.playBrowserSpeechFallback(host, hosts, cleanStation);
      } else {
        this.emitTeaserState("idle");
      }
    }
  }

  public dispose() {
    this.disableSound();
    if (this.ctx) {
      try {
        void this.ctx.close();
      } catch {
        // ignore
      }
      this.ctx = null;
    }
  }
}

export const trailerAudio = new TrailerAudioController();
