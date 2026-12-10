import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AnimatePresence, Reorder, motion, useReducedMotion } from "motion/react";
import {
  ArrowDown,
  ArrowUp,
  AudioLines,
  Disc3,
  Download,
  GripVertical,
  ListMusic,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Upload,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  DEFAULT_AMBIENT_PALETTE,
  extractAlbumPalette,
  type AlbumPalette,
} from "../lib/albumPalette";
import {
  DEFAULT_HOST_DUO,
  computeBrowserSpeechProsody,
  pickBrowserSpeechDuo,
  sanitizeHostDuo,
} from "../lib/hosts";
import {
  loadStudioSettings,
  resolveStudioPalette,
  saveStudioSettings,
} from "../lib/studioSettings";
import { vinylSfx } from "../lib/sfx";
import ExportMixModal, { type FullShowTimelineItem } from "./ExportMixModal";
import HostSelectorModal from "./HostSelectorModal";
import PlayerDeckStage, { type DiscArtInfo } from "./PlayerDeckStage";
import RetroEqualizerCanvas from "./RetroEqualizerCanvas";
import StudioCustomizerModal from "./StudioCustomizerModal";
import type {
  BanterMode,
  BanterTurn,
  BreakKind,
  BreakResponse,
  BreakSource,
  HostDuo,
  HostFormat,
  HostPersona,
  PlaybackPhase,
  PlayerDeckMode,
  PlaylistResponse,
  RecordedMixSegment,
  StudioSettings,
  Track,
} from "../types";

interface CachedBreak {
  turns: BanterTurn[];
  audioUrl: string | null;
  kind?: BreakKind;
  deepDive?: boolean;
  sources?: BreakSource[];
  ttsError?: string;
}

const SAMPLE_SONGS = [
  "Daft Punk - Get Lucky",
  "Fleetwood Mac - Dreams",
  "Frank Ocean - Pink + White",
  "OutKast - Hey Ya!",
  "Sade - Smooth Operator",
  "Tame Impala - The Less I Know the Better",
].join("\n");

const SKIP_FADE_MS = 600;
const COMMENTARY_PAUSE_MS = 2000;

function easeCosine(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 0.5 - 0.5 * Math.cos(Math.PI * clamped);
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function parseFilenameMetadata(filename: string): {
  artist: string;
  title: string;
  line: string;
} {
  const withoutExt = filename.replace(/\.[^/.]+$/, "").replace(/_/g, " ").trim();
  const dashMatch = withoutExt.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (dashMatch) {
    const artist = dashMatch[1].trim();
    const title = dashMatch[2].trim();
    return { artist, title, line: `${artist} - ${title}` };
  }
  return {
    artist: "Local Audio",
    title: withoutExt || "Untitled Track",
    line: withoutExt || "Untitled Track",
  };
}

function normalizeMatchText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/\b(feat|ft|remastered|remaster|radio edit|version)\b/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getActiveTurnIndex(
  turns: BanterTurn[],
  currentTime: number,
  duration: number,
): number {
  if (turns.length === 0) return -1;
  if (!Number.isFinite(duration) || duration <= 0) return 0;

  const progress = Math.min(Math.max(currentTime / duration, 0), 0.9999);
  const totalChars = turns.reduce(
    (sum, turn) => sum + Math.max(turn.text.length, 1),
    0,
  );
  if (totalChars === 0) return 0;

  let accumulated = 0;
  for (let i = 0; i < turns.length; i++) {
    const share = Math.max(turns[i].text.length, 1) / totalChars;
    accumulated += share;
    if (progress < accumulated) {
      return i;
    }
  }
  return turns.length - 1;
}

function base64ToAudioUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType || "audio/wav" });
  return URL.createObjectURL(blob);
}

function getPlayableOrderPosition(list: Track[], targetIndex: number): number {
  let count = 0;
  for (let i = 0; i < targetIndex && i < list.length; i++) {
    if (list[i]?.preview) count += 1;
  }
  return count;
}

function shouldPlayBanter(
  trackIndex: number,
  mode: BanterMode,
  list: Track[] = [],
): boolean {
  if (mode === "every") return true;
  if (mode === "three") {
    const orderIdx =
      list.length > 0 ? getPlayableOrderPosition(list, trackIndex) : trackIndex;
    return orderIdx % 3 === 0;
  }
  return false;
}

function shouldUseDeepDive(
  trackIndex: number,
  mode: BanterMode,
  list: Track[] = [],
): boolean {
  if (mode === "three") return true;
  if (mode === "every") {
    const orderIdx =
      list.length > 0 ? getPlayableOrderPosition(list, trackIndex) : trackIndex;
    return orderIdx % 3 === 2;
  }
  return false;
}

const HOSTS_STORAGE_KEY = "pop-studio-hosts-v1";

function loadSavedHosts(): HostDuo {
  if (typeof window === "undefined") return DEFAULT_HOST_DUO;
  try {
    const raw = window.localStorage.getItem(HOSTS_STORAGE_KEY);
    if (!raw) return DEFAULT_HOST_DUO;
    return sanitizeHostDuo(JSON.parse(raw));
  } catch {
    return DEFAULT_HOST_DUO;
  }
}

function getHostSignature(
  hosts: HostDuo,
  settings?: Pick<
    StudioSettings,
    | "hostFormat"
    | "banterLength"
    | "customVibePrompt"
    | "stationFrequency"
    | "stationTagline"
  >,
): string {
  const base = `${hosts[0].name}:${hosts[0].voice}:${hosts[0].persona}+${hosts[1].name}:${hosts[1].voice}:${hosts[1].persona}`;
  if (!settings) return base;
  return `${base}|${settings.hostFormat}|${settings.banterLength}|${settings.customVibePrompt}|${settings.stationFrequency}|${settings.stationTagline}`;
}

function resolveTurnSlot(turn: BanterTurn, hosts: HostDuo): "A" | "B" {
  if (turn.slot === "A" || turn.slot === "B") return turn.slot;
  return turn.host.trim().toLowerCase() === hosts[1].name.toLowerCase()
    ? "B"
    : "A";
}



async function getLoadedSpeechVoices(): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return [];
  }
  const initial = window.speechSynthesis.getVoices();
  if (initial.length > 0) return initial;

  return await new Promise<SpeechSynthesisVoice[]>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener?.("voiceschanged", onChanged);
      resolve(window.speechSynthesis.getVoices());
    };
    const onChanged = () => finish();
    window.speechSynthesis.addEventListener?.("voiceschanged", onChanged);
    window.setTimeout(finish, 350);
  });
}

function VoiceBars({
  colorClass,
  reducedMotion,
}: {
  colorClass: string;
  reducedMotion: boolean;
}) {
  if (reducedMotion) {
    return null;
  }
  return (
    <span className="inline-flex items-end gap-0.5 h-3" aria-hidden="true">
      {[0, 1, 2, 3].map((bar) => (
        <motion.span
          key={bar}
          className={`w-0.5 rounded-full ${colorClass}`}
          style={{ height: "100%", originY: 1 }}
          animate={{ scaleY: [0.3, 1, 0.45, 0.92, 0.3] }}
          transition={{
            duration: 0.85,
            repeat: Infinity,
            delay: bar * 0.14,
            ease: "easeInOut",
          }}
        />
      ))}
    </span>
  );
}

export default function PopStudio() {
  const prefersReducedMotion = Boolean(useReducedMotion());

  const [songText, setSongText] = useState("");
  const [showName, setShowName] = useState("POP Studio");
  const [tracks, setTracks] = useState<Track[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [phase, setPhase] = useState<PlaybackPhase>("idle");
  const [isPlaying, setIsPlaying] = useState(false);
  const [banterMode, setBanterMode] = useState<BanterMode>("every");
  const [fadeEnabled, setFadeEnabled] = useState(true);
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [logoFailed, setLogoFailed] = useState(false);
  const [fadeStage, setFadeStage] = useState<"in" | "out" | null>(null);
  const [turns, setTurns] = useState<BanterTurn[]>([]);
  const [hosts, setHosts] = useState<HostDuo>(loadSavedHosts);
  const [studioSettings, setStudioSettings] =
    useState<StudioSettings>(loadStudioSettings);
  const [isHostModalOpen, setIsHostModalOpen] = useState(false);
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [discInfoByTrackId, setDiscInfoByTrackId] = useState<
    Record<string, DiscArtInfo>
  >({});
  const [isRecordingMix, setIsRecordingMix] = useState(true);
  const [recordedSegments, setRecordedSegments] = useState<
    RecordedMixSegment[]
  >([]);
  const [breakKind, setBreakKind] = useState<BreakKind>("break");
  const [showCompleted, setShowCompleted] = useState(false);
  const [isDeepDive, setIsDeepDive] = useState(false);
  const [breakSources, setBreakSources] = useState<BreakSource[]>([]);
  const [pauseStage, setPauseStage] = useState<"pre" | "post" | null>(null);
  const [speechTurnIndex, setSpeechTurnIndex] = useState<number | null>(null);
  const [ttsNotice, setTtsNotice] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isBuildingPlaylist, setIsBuildingPlaylist] = useState(false);
  const [studioView, setStudioView] = useState<"input" | "arrange" | "booth">(
    "input",
  );
  const [crateNote, setCrateNote] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [failedArtIds, setFailedArtIds] = useState<Record<string, boolean>>({});
  const [albumPalette, setAlbumPalette] = useState<AlbumPalette>(
    DEFAULT_AMBIENT_PALETTE,
  );
  const [exeDownload, setExeDownload] = useState<{
    url: string;
    filename: string;
    sizeBytes?: number;
  } | null>(() => {
    const envUrl = (
      import.meta.env as { VITE_WINDOWS_EXE_URL?: string }
    ).VITE_WINDOWS_EXE_URL?.trim();
    const url =
      envUrl ||
      "https://github.com/CloverFieldsMods/POP-Studio-EXE/releases/download/POP/POP.Studio.exe";
    return { url, filename: "POP.Studio.exe" };
  });
  const isDesktopApp =
    typeof window !== "undefined" &&
    Boolean(
      (window as Window & { popStudioDesktop?: { isDesktop?: boolean } })
        .popStudioDesktop?.isDesktop,
    );

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const matchFileInputRef = useRef<HTMLInputElement | null>(null);
  const turnRefs = useRef<(HTMLDivElement | null)[]>([]);

  const tracksRef = useRef<Track[]>(tracks);
  const turnsRef = useRef<BanterTurn[]>(turns);
  const hostsRef = useRef<HostDuo>(hosts);
  const studioSettingsRef = useRef<StudioSettings>(studioSettings);
  const originalTracksRef = useRef<Track[]>([]);
  const indexRef = useRef<number>(currentIndex);
  const phaseRef = useRef<PlaybackPhase>(phase);
  const breakKindRef = useRef<BreakKind>(breakKind);
  const showNameRef = useRef<string>(showName);
  const modeRef = useRef<BanterMode>(banterMode);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const fadeEnabledRef = useRef<boolean>(fadeEnabled);
  const sfxEnabledRef = useRef<boolean>(sfxEnabled);
  const isRecordingMixRef = useRef<boolean>(isRecordingMix);
  const recordedSegmentsRef = useRef<RecordedMixSegment[]>(recordedSegments);
  const activeRecordedIdRef = useRef<string | null>(null);
  const isSkippingFadeRef = useRef<boolean>(false);
  const skipRafRef = useRef<number | null>(null);
  const volumeRafRef = useRef<number | null>(null);
  const prefetchTimerRef = useRef<number | null>(null);
  const pauseTimerRef = useRef<number | null>(null);
  const pauseResolveRef = useRef<((completed: boolean) => void) | null>(null);
  const speechTimerRef = useRef<number | null>(null);
  const speechPausedRef = useRef<boolean>(false);
  const speechRunIdRef = useRef<number>(0);
  const sessionIdRef = useRef<number>(0);
  const breakCacheRef = useRef<Map<string, Promise<CachedBreak | null>>>(
    new Map(),
  );
  const objectUrlsRef = useRef<string[]>([]);

  const effectiveShowName = studioSettings.stationName.trim() || showName;

  tracksRef.current = tracks;
  turnsRef.current = turns;
  hostsRef.current = hosts;
  studioSettingsRef.current = studioSettings;
  indexRef.current = currentIndex;
  phaseRef.current = phase;
  breakKindRef.current = breakKind;
  showNameRef.current = effectiveShowName;
  modeRef.current = banterMode;
  isPlayingRef.current = isPlaying;
  fadeEnabledRef.current = fadeEnabled;
  sfxEnabledRef.current = sfxEnabled;
  isRecordingMixRef.current = isRecordingMix;

  const [hostA, hostB] = hosts;

  const cancelSkipFade = useCallback(() => {
    if (skipRafRef.current !== null) {
      cancelAnimationFrame(skipRafRef.current);
      skipRafRef.current = null;
    }
    isSkippingFadeRef.current = false;
  }, []);

  const cancelPrefetchTimer = useCallback(() => {
    if (prefetchTimerRef.current !== null) {
      window.clearTimeout(prefetchTimerRef.current);
      prefetchTimerRef.current = null;
    }
  }, []);

  const cancelCommentaryPause = useCallback(() => {
    if (pauseTimerRef.current !== null) {
      window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    if (pauseResolveRef.current) {
      const resolve = pauseResolveRef.current;
      pauseResolveRef.current = null;
      resolve(false);
    }
    setPauseStage(null);
  }, []);

  const waitCommentaryPause = useCallback(
    (stage: "pre" | "post", ms: number, sessionId: number): Promise<boolean> => {
      cancelCommentaryPause();
      if (ms <= 0) return Promise.resolve(sessionIdRef.current === sessionId);

      setPauseStage(stage);
      return new Promise<boolean>((resolve) => {
        pauseResolveRef.current = resolve;
        pauseTimerRef.current = window.setTimeout(() => {
          pauseTimerRef.current = null;
          pauseResolveRef.current = null;
          setPauseStage(null);
          resolve(sessionIdRef.current === sessionId);
        }, ms);
      });
    },
    [cancelCommentaryPause],
  );

  const cancelBrowserSpeech = useCallback(() => {
    speechRunIdRef.current += 1;
    speechPausedRef.current = false;
    if (speechTimerRef.current !== null) {
      window.clearInterval(speechTimerRef.current);
      speechTimerRef.current = null;
    }
    setSpeechTurnIndex(null);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech synthesis errors
      }
    }
  }, []);

  const revokeAllObjectUrls = useCallback(() => {
    for (const url of objectUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    objectUrlsRef.current = [];
  }, []);

  const appendRecordedSegment = useCallback(
    (
      seg: Omit<RecordedMixSegment, "id" | "recordedAt">,
    ): string | null => {
      if (!isRecordingMixRef.current) return null;
      const id = `seg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const entry: RecordedMixSegment = {
        ...seg,
        id,
        recordedAt: Date.now(),
      };
      const next = [...recordedSegmentsRef.current, entry].slice(-120);
      recordedSegmentsRef.current = next;
      setRecordedSegments(next);
      return id;
    },
    [],
  );

  const snapshotActiveRecordedSegment = useCallback(
    (includeTonearmLift = false) => {
      const activeId = activeRecordedIdRef.current;
      if (!activeId) return;
      const audio = audioRef.current;
      const playedSec =
        audio && Number.isFinite(audio.currentTime) && audio.currentTime > 0.25
          ? audio.currentTime
          : undefined;
      const updated = recordedSegmentsRef.current.map((seg) =>
        seg.id === activeId
          ? {
              ...seg,
              ...(playedSec ? { playedDurationSec: playedSec } : {}),
              ...(includeTonearmLift ? { includeTonearmLift: true } : {}),
            }
          : seg,
      );
      recordedSegmentsRef.current = updated;
      setRecordedSegments(updated);
    },
    [],
  );

  const finalizeActiveRecordedSegment = useCallback(
    (includeTonearmLift = false) => {
      snapshotActiveRecordedSegment(includeTonearmLift);
      activeRecordedIdRef.current = null;
    },
    [snapshotActiveRecordedSegment],
  );

  const prepareExportSegments = useCallback((): RecordedMixSegment[] => {
    snapshotActiveRecordedSegment(false);
    return recordedSegmentsRef.current;
  }, [snapshotActiveRecordedSegment]);

  const handleToggleRecordingMix = useCallback(() => {
    setIsRecordingMix((prev) => {
      const next = !prev;
      if (!next) {
        finalizeActiveRecordedSegment(false);
      }
      isRecordingMixRef.current = next;
      return next;
    });
  }, [finalizeActiveRecordedSegment]);

  const clearRecordedMix = useCallback(() => {
    activeRecordedIdRef.current = null;
    recordedSegmentsRef.current = [];
    setRecordedSegments([]);
  }, []);

  // Pre-warm browser voice list so natural voices are ready if needed
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const warmVoices = () => {
      try {
        window.speechSynthesis.getVoices();
      } catch {
        // Ignore browser speech errors
      }
    };
    warmVoices();
    window.speechSynthesis.addEventListener?.("voiceschanged", warmVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.("voiceschanged", warmVoices);
    };
  }, []);

  useEffect(() => {
    if (isDesktopApp) return;
    let cancelled = false;
    fetch("/api/desktop-download")
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            available?: boolean;
            url?: string;
            filename?: string;
            sizeBytes?: number;
          } | null,
        ) => {
          if (cancelled || !data?.available || !data.url) return;
          setExeDownload({
            url: data.url,
            filename: data.filename || "POP-Studio-Setup.exe",
            sizeBytes: data.sizeBytes,
          });
        },
      )
      .catch(() => {
        // Ignore when running purely static without backend
      });
    return () => {
      cancelled = true;
    };
  }, [isDesktopApp]);

  useEffect(() => {
    return () => {
      cancelSkipFade();
      cancelPrefetchTimer();
      cancelCommentaryPause();
      cancelBrowserSpeech();
      if (volumeRafRef.current !== null) {
        cancelAnimationFrame(volumeRafRef.current);
      }
      revokeAllObjectUrls();
    };
  }, [
    cancelBrowserSpeech,
    cancelCommentaryPause,
    cancelPrefetchTimer,
    cancelSkipFade,
    revokeAllObjectUrls,
  ]);

  // Smooth volume envelope loop for fade-in and fade-out during track playback
  useEffect(() => {
    if (volumeRafRef.current !== null) {
      cancelAnimationFrame(volumeRafRef.current);
      volumeRafRef.current = null;
    }

    const tickVolume = () => {
      const audio = audioRef.current;
      if (!audio) return;

      const s = studioSettingsRef.current;

      if (phaseRef.current !== "playing-track") {
        if (!isSkippingFadeRef.current) {
          audio.volume = s.voiceVolume;
        }
        setFadeStage(null);
        return;
      }

      if (!isSkippingFadeRef.current) {
        if (!fadeEnabledRef.current) {
          audio.volume = s.musicVolume;
          setFadeStage(null);
        } else {
          const t = audio.currentTime;
          const d = Number.isFinite(audio.duration) ? audio.duration : 0;
          const fadeSec = Math.max(1, Math.min(6, s.fadeSeconds));

          let fadeIn = 1;
          if (t < fadeSec) {
            fadeIn = easeCosine(t / fadeSec);
          }

          let fadeOut = 1;
          if (d > fadeSec * 2 && d - t <= fadeSec) {
            fadeOut = easeCosine(Math.max(0, d - t) / fadeSec);
          }

          const targetVolume = Math.max(
            0,
            Math.min(1, Math.min(fadeIn, fadeOut) * s.musicVolume),
          );
          audio.volume = targetVolume;

          if (fadeOut < 0.98) {
            setFadeStage("out");
          } else if (fadeIn < 0.98) {
            setFadeStage("in");
          } else {
            setFadeStage(null);
          }
        }
      }

      if (isPlayingRef.current && phaseRef.current === "playing-track") {
        volumeRafRef.current = requestAnimationFrame(tickVolume);
      }
    };

    if (isPlaying && phase === "playing-track") {
      volumeRafRef.current = requestAnimationFrame(tickVolume);
    } else if (phase === "playing-break" && audioRef.current) {
      audioRef.current.volume = studioSettingsRef.current.voiceVolume;
      setFadeStage(null);
    } else if (!fadeEnabled) {
      if (audioRef.current) {
        audioRef.current.volume = studioSettingsRef.current.musicVolume;
      }
      setFadeStage(null);
    }

    return () => {
      if (volumeRafRef.current !== null) {
        cancelAnimationFrame(volumeRafRef.current);
        volumeRafRef.current = null;
      }
    };
  }, [
    isPlaying,
    phase,
    fadeEnabled,
    studioSettings.fadeSeconds,
    studioSettings.musicVolume,
    studioSettings.voiceVolume,
  ]);

  const activeTurnIndex = useMemo(() => {
    if (phase !== "playing-break") return -1;
    if (speechTurnIndex !== null) return speechTurnIndex;
    return getActiveTurnIndex(turns, currentTime, duration);
  }, [phase, speechTurnIndex, turns, currentTime, duration]);

  const activeHostSlot: "A" | "B" | null = useMemo(() => {
    if (phase !== "playing-break" || activeTurnIndex < 0) return null;
    const turn = turns[activeTurnIndex];
    if (!turn) return null;
    return resolveTurnSlot(turn, hosts);
  }, [phase, turns, activeTurnIndex, hosts]);

  const activeHostName: string | null = useMemo(() => {
    if (activeHostSlot === "A") return hostA.name;
    if (activeHostSlot === "B") return hostB.name;
    return null;
  }, [activeHostSlot, hostA.name, hostB.name]);

  const isOnAir = phase === "playing-break" && isPlaying;
  const isRecordSpinning = phase === "playing-track" && isPlaying;
  const isDiscPulledOut = phase === "playing-track" || phase === "playing-break";

  useEffect(() => {
    if (activeTurnIndex >= 0 && turnRefs.current[activeTurnIndex]) {
      turnRefs.current[activeTurnIndex]?.scrollIntoView({
        behavior: prefersReducedMotion ? "auto" : "smooth",
        block: "nearest",
      });
    }
  }, [activeTurnIndex, prefersReducedMotion]);

  const findNextPlayableIndex = useCallback(
    (startIndex: number, list: Track[] = tracksRef.current): number => {
      for (let i = startIndex; i < list.length; i++) {
        if (list[i]?.preview) {
          return i;
        }
      }
      return -1;
    },
    [],
  );

  const getOrPrefetchBreak = useCallback(
    (
      _sessionId: number,
      targetIndex: number,
      prevTrack: Track | null,
      nextTrack: Track | null,
      deepDive: boolean,
      kind: BreakKind = nextTrack === null ? "outro" : prevTrack === null ? "intro" : "break",
    ): Promise<CachedBreak | null> => {
      const showLabel = showNameRef.current;
      const trackCount = tracksRef.current.length;
      const activeHosts = hostsRef.current;
      const activeSettings = studioSettingsRef.current;
      const hostSig = getHostSignature(activeHosts, activeSettings);
      const cacheKey = `${hostSig}|${kind}:${showLabel}:${prevTrack?.id ?? "start"}->${nextTrack?.id ?? "end"}:${deepDive ? "deep" : "std"}`;
      const existing = breakCacheRef.current.get(cacheKey);
      if (existing) {
        return existing;
      }

      const promise = (async (): Promise<CachedBreak | null> => {
        try {
          const response = await fetch("/api/break", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              prev: prevTrack,
              next: nextTrack,
              deepDive,
              kind,
              showName: showLabel,
              trackCount,
              trackIndex: targetIndex,
              hosts: activeHosts,
              hostFormat: activeSettings.hostFormat,
              banterLength: activeSettings.banterLength,
              customVibe: activeSettings.customVibePrompt,
              stationFrequency: activeSettings.stationFrequency,
              stationTagline: activeSettings.stationTagline,
            }),
          });

          const data = (await response.json()) as BreakResponse & {
            error?: string;
          };

          if (!response.ok) {
            breakCacheRef.current.delete(cacheKey);
            return null;
          }

          if (!Array.isArray(data.turns) || data.turns.length === 0) {
            breakCacheRef.current.delete(cacheKey);
            return null;
          }

          let audioUrl: string | null = null;
          if (data.audio && data.mimeType) {
            audioUrl = base64ToAudioUrl(data.audio, data.mimeType);
            objectUrlsRef.current.push(audioUrl);
          }

          return {
            turns: data.turns,
            audioUrl,
            kind: data.kind ?? kind,
            deepDive: data.deepDive,
            sources: data.sources,
            ttsError: data.ttsError,
          };
        } catch {
          breakCacheRef.current.delete(cacheKey);
          return null;
        }
      })();

      breakCacheRef.current.set(cacheKey, promise);
      return promise;
    },
    [],
  );

  const fullShowItems = useMemo<FullShowTimelineItem[]>(() => {
    const playableIndices: number[] = [];
    for (let i = 0; i < tracks.length; i++) {
      if (tracks[i]?.preview) playableIndices.push(i);
    }
    if (playableIndices.length === 0) return [];

    const hostTitle =
      studioSettings.hostFormat === "solo"
        ? hosts[0].name
        : `${hosts[0].name} & ${hosts[1].name}`;
    const hostSig = getHostSignature(hosts, studioSettings);
    const items: FullShowTimelineItem[] = [];

    for (let k = 0; k < playableIndices.length; k++) {
      const trackIdx = playableIndices[k];
      const nextTrack = tracks[trackIdx];
      const prevTrack = k === 0 ? null : tracks[playableIndices[k - 1]];
      const isOpening = k === 0;

      if (shouldPlayBanter(trackIdx, banterMode, tracks)) {
        const desiredKind: BreakKind = isOpening ? "intro" : "break";
        const deepDive = shouldUseDeepDive(trackIdx, banterMode, tracks);
        const cacheKey = `${hostSig}|${desiredKind}:${effectiveShowName}:${prevTrack?.id ?? "start"}->${nextTrack.id}:${deepDive ? "deep" : "std"}`;
        items.push({
          id: `full-break-${trackIdx}`,
          kind: "break",
          label:
            desiredKind === "intro"
              ? `Show Intro · ${hostTitle}`
              : `${hostTitle} · ${nextTrack.title}`,
          cached: breakCacheRef.current.has(cacheKey),
        });
      }

      items.push({
        id: `full-track-${trackIdx}-${nextTrack.id}`,
        kind: "track",
        label: `${nextTrack.artist} - ${nextTrack.title}`,
      });
    }

    if (banterMode !== "chill") {
      const lastTrack = tracks[playableIndices[playableIndices.length - 1]];
      const outroKey = `${hostSig}|outro:${effectiveShowName}:${lastTrack.id}->end:std`;
      items.push({
        id: "full-outro",
        kind: "break",
        label: `Show Outro · ${hostTitle}`,
        cached: breakCacheRef.current.has(outroKey),
      });
    }

    return items;
  }, [tracks, banterMode, hosts, studioSettings, effectiveShowName]);

  const prepareFullShowSegments = useCallback(
    async (
      onProgress: (label: string, percent: number) => void,
    ): Promise<RecordedMixSegment[]> => {
      const list = tracksRef.current;
      const playableIndices: number[] = [];
      for (let i = 0; i < list.length; i++) {
        if (list[i]?.preview) playableIndices.push(i);
      }
      if (playableIndices.length === 0) {
        throw new Error("No playable songs are loaded to export.");
      }

      const activeSession = sessionIdRef.current;
      const activeMode = modeRef.current;
      const activeHosts = hostsRef.current;
      const activeSettings = studioSettingsRef.current;
      const useFades = fadeEnabledRef.current;
      const useSfx = sfxEnabledRef.current;
      const useIntroSfx = useSfx && activeSettings.sfxIntroEnabled;
      const useChimeSfx = useSfx && activeSettings.sfxChimeEnabled;
      const useNeedleSfx = useSfx && activeSettings.sfxNeedleEnabled;

      const isSolo = activeSettings.hostFormat === "solo";
      const breakSpeed = isSolo
        ? activeHosts[0].speed ?? 1.0
        : ((activeHosts[0].speed ?? 1.0) + (activeHosts[1].speed ?? 1.0)) / 2;
      const appliedBreakSpeed = Math.max(0.85, Math.min(1.2, breakSpeed));
      const hostTitle = isSolo
        ? activeHosts[0].name
        : `${activeHosts[0].name} & ${activeHosts[1].name}`;

      // Pre-count host breaks so we can show smooth generation progress
      const plannedBreakJobs: number[] = [];
      for (let k = 0; k < playableIndices.length; k++) {
        if (shouldPlayBanter(playableIndices[k], activeMode, list)) {
          plannedBreakJobs.push(k);
        }
      }
      const hasOutroBreak = activeMode !== "chill";
      const totalBreakCount =
        plannedBreakJobs.length + (hasOutroBreak ? 1 : 0);
      let completedBreaks = 0;

      const segments: RecordedMixSegment[] = [];
      let segSeq = 0;
      const nextId = (prefix: string) =>
        `full-${prefix}-${Date.now()}-${segSeq++}`;

      for (let k = 0; k < playableIndices.length; k++) {
        const trackIdx = playableIndices[k];
        const nextTrack = list[trackIdx];
        const prevTrack = k === 0 ? null : list[playableIndices[k - 1]];
        const isOpening = k === 0;
        const allowBanter = shouldPlayBanter(trackIdx, activeMode, list);

        if (allowBanter) {
          if (isOpening && useIntroSfx) {
            segments.push({
              id: nextId("sfx-intro"),
              kind: "sfx-intro",
              label: "Show Intro Jingle",
              recordedAt: Date.now(),
            });
          } else if (!isOpening && useChimeSfx) {
            segments.push({
              id: nextId("sfx-chime"),
              kind: "sfx-chime",
              label: "Studio Chime",
              recordedAt: Date.now(),
            });
          }

          const desiredKind: BreakKind = isOpening ? "intro" : "break";
          const deepDive = shouldUseDeepDive(trackIdx, activeMode, list);
          completedBreaks += 1;
          onProgress(
            `Preparing host banter (${completedBreaks}/${Math.max(1, totalBreakCount)}): ${nextTrack.title}`,
            Math.round((completedBreaks / Math.max(1, totalBreakCount)) * 95),
          );

          const breakData = await getOrPrefetchBreak(
            activeSession,
            trackIdx,
            prevTrack,
            nextTrack,
            deepDive,
            desiredKind,
          );

          if (breakData?.audioUrl) {
            segments.push({
              id: nextId("break"),
              kind: "break",
              label:
                desiredKind === "intro"
                  ? `Show Intro · ${hostTitle}`
                  : `${hostTitle} · ${nextTrack.title}`,
              audioUrl: breakData.audioUrl,
              playbackRate: appliedBreakSpeed,
              recordedAt: Date.now(),
            });
          }
        } else if (isOpening && useIntroSfx) {
          segments.push({
            id: nextId("sfx-intro"),
            kind: "sfx-intro",
            label: "Show Intro Jingle",
            recordedAt: Date.now(),
          });
        }

        segments.push({
          id: nextId("track"),
          kind: "track",
          label: `${nextTrack.artist} - ${nextTrack.title}`,
          audioUrl: nextTrack.preview!,
          fadeIn: useFades,
          fadeOut: useFades,
          includeNeedleDrop: useNeedleSfx,
          includeTonearmLift: useNeedleSfx,
          recordedAt: Date.now(),
        });
      }

      const lastTrack = list[playableIndices[playableIndices.length - 1]];
      if (hasOutroBreak && lastTrack) {
        if (useChimeSfx) {
          segments.push({
            id: nextId("sfx-chime"),
            kind: "sfx-chime",
            label: "Studio Chime",
            recordedAt: Date.now(),
          });
        }

        completedBreaks += 1;
        onProgress(
          `Preparing show outro (${completedBreaks}/${Math.max(1, totalBreakCount)})…`,
          Math.round((completedBreaks / Math.max(1, totalBreakCount)) * 95),
        );

        const outroData = await getOrPrefetchBreak(
          activeSession,
          playableIndices[playableIndices.length - 1],
          lastTrack,
          null,
          false,
          "outro",
        );

        if (outroData?.audioUrl) {
          segments.push({
            id: nextId("outro-break"),
            kind: "break",
            label: `Show Outro · ${hostTitle}`,
            audioUrl: outroData.audioUrl,
            playbackRate: appliedBreakSpeed,
            recordedAt: Date.now(),
          });
        }
      }

      if (useIntroSfx) {
        segments.push({
          id: nextId("sfx-outro"),
          kind: "sfx-outro",
          label: "Show Outro Stinger",
          recordedAt: Date.now(),
        });
      }

      onProgress("All show breaks ready!", 100);
      return segments;
    },
    [getOrPrefetchBreak],
  );

  const schedulePrefetchUpcomingBreak = useCallback(
    (currentIdx: number, sessionId: number) => {
      cancelPrefetchTimer();
      const list = tracksRef.current;
      const nextIdx = findNextPlayableIndex(currentIdx + 1, list);
      const hostSig = getHostSignature(hostsRef.current, studioSettingsRef.current);

      if (nextIdx === -1) {
        if (modeRef.current === "chill") return;
        const lastTrack = list[currentIdx] ?? null;
        if (!lastTrack) return;

        const cacheKey = `${hostSig}|outro:${showNameRef.current}:${lastTrack.id}->end:std`;
        if (breakCacheRef.current.has(cacheKey)) return;

        prefetchTimerRef.current = window.setTimeout(() => {
          prefetchTimerRef.current = null;
          if (
            sessionIdRef.current === sessionId &&
            phaseRef.current === "playing-track"
          ) {
            void getOrPrefetchBreak(
              sessionId,
              currentIdx,
              lastTrack,
              null,
              false,
              "outro",
            );
          }
        }, 1_500);
        return;
      }

      if (!shouldPlayBanter(nextIdx, modeRef.current, list)) {
        return;
      }
      const prevTrack = list[currentIdx] ?? null;
      const nextTrack = list[nextIdx];
      if (!nextTrack) return;

      const deepDive = shouldUseDeepDive(nextIdx, modeRef.current, list);
      const cacheKey = `${hostSig}|break:${showNameRef.current}:${prevTrack?.id ?? "start"}->${nextTrack.id}:${deepDive ? "deep" : "std"}`;
      if (breakCacheRef.current.has(cacheKey)) {
        return;
      }

      // Prefetch upcoming break 1.5s into playback so transitions are instant
      prefetchTimerRef.current = window.setTimeout(() => {
        prefetchTimerRef.current = null;
        if (
          sessionIdRef.current === sessionId &&
          phaseRef.current === "playing-track"
        ) {
          void getOrPrefetchBreak(
            sessionId,
            nextIdx,
            prevTrack,
            nextTrack,
            deepDive,
            "break",
          );
        }
      }, 1_500);
    },
    [cancelPrefetchTimer, findNextPlayableIndex, getOrPrefetchBreak],
  );

  // Pre-warm opening Show Intro while user views/arranges the crate so Start the Show launches quickly
  const firstPlayableTrack = useMemo(
    () => tracks.find((t) => Boolean(t.preview)) ?? null,
    [tracks],
  );
  const firstPlayableIndex = useMemo(
    () => tracks.findIndex((t) => Boolean(t.preview)),
    [tracks],
  );

  useEffect(() => {
    if (
      studioView !== "arrange" ||
      banterMode === "chill" ||
      !firstPlayableTrack ||
      firstPlayableIndex < 0
    ) {
      return;
    }

    const activeSession = sessionIdRef.current;
    const deepDive = shouldUseDeepDive(
      firstPlayableIndex,
      banterMode,
      tracks,
    );
    const cacheKey = `${getHostSignature(hosts, studioSettings)}|intro:${effectiveShowName}:${"start"}->${firstPlayableTrack.id}:${deepDive ? "deep" : "std"}`;
    if (breakCacheRef.current.has(cacheKey)) {
      return;
    }

    const timer = window.setTimeout(() => {
      if (sessionIdRef.current === activeSession) {
        void getOrPrefetchBreak(
          activeSession,
          firstPlayableIndex,
          null,
          firstPlayableTrack,
          deepDive,
          "intro",
        );
      }
    }, 1_800);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    studioView,
    banterMode,
    effectiveShowName,
    hosts,
    studioSettings,
    tracks,
    firstPlayableTrack,
    firstPlayableIndex,
    getOrPrefetchBreak,
  ]);

  useEffect(() => {
    if (phaseRef.current === "playing-track") {
      schedulePrefetchUpcomingBreak(indexRef.current, sessionIdRef.current);
    }
  }, [banterMode, schedulePrefetchUpcomingBreak]);

  const playTrackAudio = useCallback(
    async (targetIndex: number) => {
      finalizeActiveRecordedSegment(false);
      cancelSkipFade();
      cancelCommentaryPause();
      cancelBrowserSpeech();
      cancelPrefetchTimer();

      const list = tracksRef.current;
      const playableIndex = findNextPlayableIndex(targetIndex, list);
      if (playableIndex === -1) {
        setPhase("idle");
        phaseRef.current = "idle";
        setIsPlaying(false);
        isPlayingRef.current = false;
        setCurrentTime(0);
        setDuration(0);
        setFadeStage(null);
        setNotice("Reached the end of the crate.");
        return;
      }

      const track = list[playableIndex];
      const audio = audioRef.current;
      if (!audio || !track.preview) return;

      setCurrentIndex(playableIndex);
      indexRef.current = playableIndex;
      setPhase("playing-track");
      phaseRef.current = "playing-track";
      setCurrentTime(0);
      setDuration(0);
      setNotice(null);

      audio.volume = fadeEnabledRef.current
        ? 0
        : studioSettingsRef.current.musicVolume;
      audio.playbackRate = 1;
      setFadeStage(fadeEnabledRef.current ? "in" : null);
      audio.src = track.preview;
      audio.load();

      const useNeedleSfx =
        sfxEnabledRef.current && studioSettingsRef.current.sfxNeedleEnabled;

      try {
        await audio.play();
        if (useNeedleSfx) vinylSfx.playNeedleDrop();
        activeRecordedIdRef.current = appendRecordedSegment({
          kind: "track",
          label: `${track.artist} - ${track.title}`,
          audioUrl: track.preview,
          fadeIn: fadeEnabledRef.current,
          fadeOut: fadeEnabledRef.current,
          includeNeedleDrop: useNeedleSfx,
        });
        setIsPlaying(true);
        isPlayingRef.current = true;
      } catch {
        setIsPlaying(false);
        isPlayingRef.current = false;
      }

      schedulePrefetchUpcomingBreak(playableIndex, sessionIdRef.current);
    },
    [
      appendRecordedSegment,
      cancelBrowserSpeech,
      cancelCommentaryPause,
      cancelPrefetchTimer,
      cancelSkipFade,
      finalizeActiveRecordedSegment,
      findNextPlayableIndex,
      schedulePrefetchUpcomingBreak,
    ],
  );

  const completeBroadcastCleanly = useCallback(
    async (sessionId: number, playStinger = true) => {
      finalizeActiveRecordedSegment(false);
      const useIntroSfx =
        sfxEnabledRef.current && studioSettingsRef.current.sfxIntroEnabled;
      if (playStinger && useIntroSfx) {
        appendRecordedSegment({
          kind: "sfx-outro",
          label: "Show Outro Stinger",
        });
        setPhase("loading-break");
        phaseRef.current = "loading-break";
        setBreakKind("outro");
        breakKindRef.current = "outro";
        vinylSfx.playShowOutro();
        const ok = await waitCommentaryPause("post", 1500, sessionId);
        if (!ok || sessionIdRef.current !== sessionId) return;
      }

      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.playbackRate = 1;
        audioRef.current.volume = studioSettingsRef.current.musicVolume;
      }
      setPhase("idle");
      phaseRef.current = "idle";
      setIsPlaying(false);
      isPlayingRef.current = false;
      setCurrentTime(0);
      setDuration(0);
      setFadeStage(null);
      setShowCompleted(true);
      setNotice(`Broadcast complete · Thanks for tuning into ${showNameRef.current}!`);
    },
    [appendRecordedSegment, finalizeActiveRecordedSegment, waitCommentaryPause],
  );

  const transitionAfterBreak = useCallback(
    async (targetIndex: number, sessionId: number) => {
      if (breakKindRef.current === "outro") {
        await completeBroadcastCleanly(sessionId, true);
        return;
      }
      setPhase("loading-break");
      phaseRef.current = "loading-break";
      const ok = await waitCommentaryPause(
        "post",
        COMMENTARY_PAUSE_MS,
        sessionId,
      );
      if (!ok || sessionIdRef.current !== sessionId) return;
      await playTrackAudio(targetIndex);
    },
    [completeBroadcastCleanly, playTrackAudio, waitCommentaryPause],
  );

  const playBrowserHostedBreak = useCallback(
    async (breakTurns: BanterTurn[], targetIndex: number, sessionId: number) => {
      cancelBrowserSpeech();
      const runId = speechRunIdRef.current;
      speechPausedRef.current = false;

      const totalEstimatedDuration = Math.max(
        breakTurns.reduce(
          (sum, t) => sum + Math.max(2.6, t.text.split(/\s+/).length * 0.48),
          0,
        ),
        6,
      );
      setDuration(totalEstimatedDuration);
      setCurrentTime(0);

      const speechSupported =
        typeof window !== "undefined" && "speechSynthesis" in window;
      const voices = speechSupported ? await getLoadedSpeechVoices() : [];
      if (
        speechRunIdRef.current !== runId ||
        sessionIdRef.current !== sessionId ||
        phaseRef.current !== "playing-break"
      ) {
        return;
      }

      const activeHosts = hostsRef.current;
      const { voiceA, voiceB, singleVoice, hasEnglishVoice } =
        pickBrowserSpeechDuo(voices, activeHosts);

      // Avoid speaking English script with a non-English OS voice (e.g. Dutch nl-NL)
      const canSpeak = speechSupported && hasEnglishVoice;
      if (speechSupported && !hasEnglishVoice) {
        setTtsNotice((prev) =>
          prev
            ? `${prev} No English Windows speech voice found—showing captions instead of non-English speech.`
            : "No English system voice found and studio Gemini TTS is unconfigured—showing live host captions.",
        );
      }

      if (canSpeak) {
        // Give Windows SAPI5 a brief beat after cancel() before starting the first utterance
        await new Promise((r) => window.setTimeout(r, 80));
      }

      let elapsedBeforeTurn = 0;
      for (let i = 0; i < breakTurns.length; i++) {
        if (
          speechRunIdRef.current !== runId ||
          sessionIdRef.current !== sessionId ||
          phaseRef.current !== "playing-break"
        ) {
          return;
        }

        const turn = breakTurns[i];
        const slot = resolveTurnSlot(turn, activeHosts);
        const hostPersona = slot === "A" ? activeHosts[0] : activeHosts[1];

        setSpeechTurnIndex(i);
        setCurrentTime(elapsedBeforeTurn);

        const wordCount = Math.max(turn.text.split(/\s+/).length, 3);
        const estimatedMs = Math.max(2400, wordCount * 480);
        const hardMaxMs = Math.max(12_000, wordCount * 950 + 6000);

        await new Promise<void>((resolve) => {
          let settled = false;
          let activeElapsedMs = 0;
          let quietTicks = 0;
          let spokeStarted = false;
          let speechFailed = false;
          let lastTick = performance.now();

          const finish = (cancelledSpeech: boolean) => {
            if (settled) return;
            settled = true;
            if (speechTimerRef.current !== null) {
              window.clearInterval(speechTimerRef.current);
              speechTimerRef.current = null;
            }
            if (cancelledSpeech && canSpeak) {
              try {
                window.speechSynthesis.cancel();
              } catch {
                // Ignore
              }
            }
            resolve();
          };

          if (canSpeak) {
            try {
              // Prevent Chrome stuck-paused speech queue before starting next turn
              window.speechSynthesis.resume();
              const utterance = new SpeechSynthesisUtterance(turn.text);
              const chosenVoice = slot === "A" ? voiceA : voiceB;
              if (chosenVoice) {
                utterance.voice = chosenVoice;
                utterance.lang = chosenVoice.lang || "en-US";
              } else {
                utterance.lang = "en-US";
              }
              const { rate, pitch } = computeBrowserSpeechProsody(
                hostPersona,
                chosenVoice ?? null,
                singleVoice,
                slot,
              );
              utterance.rate = rate;
              utterance.pitch = pitch;
              utterance.volume = studioSettingsRef.current.voiceVolume;
              utterance.onstart = () => {
                spokeStarted = true;
              };
              utterance.onend = () => finish(false);
              utterance.onerror = () => {
                if (spokeStarted && activeElapsedMs >= 1200) {
                  finish(false);
                } else {
                  speechFailed = true;
                }
              };
              window.speechSynthesis.speak(utterance);
            } catch {
              speechFailed = true;
            }
          }

          speechTimerRef.current = window.setInterval(() => {
            const now = performance.now();
            const dt = now - lastTick;
            lastTick = now;

            if (
              speechRunIdRef.current !== runId ||
              sessionIdRef.current !== sessionId ||
              phaseRef.current !== "playing-break"
            ) {
              finish(true);
              return;
            }

            if (speechPausedRef.current) {
              return;
            }

            activeElapsedMs += dt;
            setCurrentTime(
              Math.min(
                totalEstimatedDuration,
                elapsedBeforeTurn + activeElapsedMs / 1000,
              ),
            );

            if (canSpeak && !speechFailed) {
              if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
                spokeStarted = true;
                quietTicks = 0;
                // Keep Chrome's ~15s TTS engine alive cleanly without cutting words
                if (activeElapsedMs > 0 && activeElapsedMs % 7500 < 300) {
                  try {
                    window.speechSynthesis.resume();
                  } catch {
                    // Ignore
                  }
                }
              } else if (spokeStarted) {
                quietTicks += 1;
                // Confirm silence for ~1.5s before advancing so intra-sentence pauses never cut off
                if (quietTicks >= 6 && activeElapsedMs >= Math.min(2000, estimatedMs * 0.7)) {
                  finish(false);
                  return;
                }
              } else if (activeElapsedMs >= estimatedMs) {
                finish(false);
                return;
              }
            } else if (activeElapsedMs >= estimatedMs) {
              finish(false);
              return;
            }

            if (activeElapsedMs >= hardMaxMs) {
              finish(true);
            }
          }, 250);
        });

        // Wait cleanly while paused before advancing to next turn
        while (
          speechPausedRef.current &&
          speechRunIdRef.current === runId &&
          sessionIdRef.current === sessionId &&
          phaseRef.current === "playing-break"
        ) {
          await new Promise((r) => window.setTimeout(r, 150));
        }

        // Natural studio beat between host turns
        if (
          i < breakTurns.length - 1 &&
          speechRunIdRef.current === runId &&
          sessionIdRef.current === sessionId &&
          phaseRef.current === "playing-break"
        ) {
          await new Promise((r) => window.setTimeout(r, 240));
        }

        elapsedBeforeTurn += estimatedMs / 1000;
      }

      if (
        speechRunIdRef.current === runId &&
        sessionIdRef.current === sessionId &&
        phaseRef.current === "playing-break"
      ) {
        setSpeechTurnIndex(null);
        await transitionAfterBreak(targetIndex, sessionId);
      }
    },
    [cancelBrowserSpeech, transitionAfterBreak],
  );

  const startPlaybackAt = useCallback(
    async (
      requestedIndex: number,
      allowBanter: boolean,
      prevTrack: Track | null,
      explicitList?: Track[],
    ) => {
      cancelSkipFade();
      cancelCommentaryPause();
      cancelBrowserSpeech();
      cancelPrefetchTimer();

      const list = explicitList ?? tracksRef.current;
      const playableIndex = findNextPlayableIndex(requestedIndex, list);
      if (playableIndex === -1) {
        setPhase("idle");
        phaseRef.current = "idle";
        setIsPlaying(false);
        isPlayingRef.current = false;
        setFadeStage(null);
        setNotice(
          "None of the listed songs had a playable audio preview. Try adjusting the titles or upload local audio files.",
        );
        return;
      }

      const nextTrack = list[playableIndex];
      const activeSession = sessionIdRef.current;

      setCurrentIndex(playableIndex);
      indexRef.current = playableIndex;
      setCurrentTime(0);
      setDuration(0);
      setNotice(null);
      setShowCompleted(false);

      const isShowOpening = prevTrack === null;
      const desiredKind: BreakKind = isShowOpening ? "intro" : "break";

      if (
        allowBanter &&
        shouldPlayBanter(playableIndex, modeRef.current, list)
      ) {
        const transitionStart = performance.now();
        const audio = audioRef.current;
        if (audio) {
          audio.pause();
        }
        setPhase("loading-break");
        phaseRef.current = "loading-break";
        setBreakKind(desiredKind);
        breakKindRef.current = desiredKind;
        setTurns([]);
        setIsDeepDive(false);
        setBreakSources([]);
        setTtsNotice(null);
        setFadeStage(null);
        setIsPlaying(true);
        isPlayingRef.current = true;

        // Cue Show Intro jingle on show open, or studio chime between records
        const useIntroSfx =
          sfxEnabledRef.current && studioSettingsRef.current.sfxIntroEnabled;
        const useChimeSfx =
          sfxEnabledRef.current && studioSettingsRef.current.sfxChimeEnabled;

        if (isShowOpening) {
          if (useIntroSfx) {
            appendRecordedSegment({
              kind: "sfx-intro",
              label: "Show Intro Jingle",
            });
            vinylSfx.playShowIntro();
          }
        } else if (useChimeSfx) {
          appendRecordedSegment({
            kind: "sfx-chime",
            label: "Studio Chime",
          });
          vinylSfx.playRadioChime();
        }

        const deepDive = shouldUseDeepDive(
          playableIndex,
          modeRef.current,
          list,
        );
        const breakData = await getOrPrefetchBreak(
          activeSession,
          playableIndex,
          prevTrack,
          nextTrack,
          deepDive,
          desiredKind,
        );

        if (sessionIdRef.current !== activeSession) {
          return;
        }

        if (breakData) {
          // Ensure at least a 2-second breathing pause after intro jingle or previous track fade-out
          const elapsedMs = performance.now() - transitionStart;
          const remainingPrePause = Math.max(0, COMMENTARY_PAUSE_MS - elapsedMs);
          if (remainingPrePause > 0) {
            const ok = await waitCommentaryPause(
              "pre",
              remainingPrePause,
              activeSession,
            );
            if (!ok || sessionIdRef.current !== activeSession) {
              return;
            }
          }

          setTurns(breakData.turns);
          turnsRef.current = breakData.turns;
          const resolvedKind = breakData.kind ?? desiredKind;
          setBreakKind(resolvedKind);
          breakKindRef.current = resolvedKind;
          setIsDeepDive(Boolean(breakData.deepDive));
          setBreakSources(breakData.sources ?? []);
          setTtsNotice(breakData.ttsError ?? null);
          setPhase("playing-break");
          phaseRef.current = "playing-break";
          setCurrentTime(0);
          setDuration(0);

          if (breakData.audioUrl && audioRef.current) {
            const activeDuo = hostsRef.current;
            const isSolo = studioSettingsRef.current.hostFormat === "solo";
            const breakSpeed = isSolo
              ? activeDuo[0].speed ?? 1.0
              : ((activeDuo[0].speed ?? 1.0) + (activeDuo[1].speed ?? 1.0)) / 2;
            const appliedBreakSpeed = Math.max(0.85, Math.min(1.2, breakSpeed));
            setSpeechTurnIndex(null);
            audioRef.current.volume = studioSettingsRef.current.voiceVolume;
            audioRef.current.playbackRate = appliedBreakSpeed;
            audioRef.current.src = breakData.audioUrl;
            audioRef.current.load();

            try {
              await audioRef.current.play();
              const hostTitle = isSolo
                ? activeDuo[0].name
                : `${activeDuo[0].name} & ${activeDuo[1].name}`;
              activeRecordedIdRef.current = appendRecordedSegment({
                kind: "break",
                label:
                  resolvedKind === "intro"
                    ? `Show Intro · ${hostTitle}`
                    : `${hostTitle} · ${nextTrack.title}`,
                audioUrl: breakData.audioUrl,
                playbackRate: appliedBreakSpeed,
              });
              setIsPlaying(true);
              isPlayingRef.current = true;
              return;
            } catch {
              // Fall back cleanly to browser speech instead of skipping or halting commentary
            }
          }

          setIsPlaying(true);
          isPlayingRef.current = true;
          await playBrowserHostedBreak(
            breakData.turns,
            playableIndex,
            activeSession,
          );
          return;
        }
      } else if (allowBanter && isShowOpening) {
        // Even in Chill mode, open the broadcast with a warm musical Show Intro bumper
        const audio = audioRef.current;
        if (audio) {
          audio.pause();
        }
        setPhase("loading-break");
        phaseRef.current = "loading-break";
        setBreakKind("intro");
        breakKindRef.current = "intro";
        setIsPlaying(true);
        isPlayingRef.current = true;
        if (sfxEnabledRef.current && studioSettingsRef.current.sfxIntroEnabled) {
          appendRecordedSegment({
            kind: "sfx-intro",
            label: "Show Intro Jingle",
          });
          vinylSfx.playShowIntro();
        }
        const ok = await waitCommentaryPause("pre", 1450, activeSession);
        if (!ok || sessionIdRef.current !== activeSession) {
          return;
        }
      }

      await playTrackAudio(playableIndex);
    },
    [
      appendRecordedSegment,
      cancelBrowserSpeech,
      cancelCommentaryPause,
      cancelPrefetchTimer,
      cancelSkipFade,
      findNextPlayableIndex,
      getOrPrefetchBreak,
      playBrowserHostedBreak,
      playTrackAudio,
      waitCommentaryPause,
    ],
  );

  const triggerShowOutro = useCallback(
    async (lastTrack: Track | null, sessionId: number) => {
      finalizeActiveRecordedSegment(false);
      cancelSkipFade();
      cancelCommentaryPause();
      cancelBrowserSpeech();
      cancelPrefetchTimer();

      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.playbackRate = 1;
        audio.volume = studioSettingsRef.current.voiceVolume;
      }

      setShowCompleted(false);
      setFadeStage(null);

      if (modeRef.current === "chill") {
        await completeBroadcastCleanly(sessionId, true);
        return;
      }

      const transitionStart = performance.now();
      setPhase("loading-break");
      phaseRef.current = "loading-break";
      setBreakKind("outro");
      breakKindRef.current = "outro";
      setTurns([]);
      setIsDeepDive(false);
      setBreakSources([]);
      setTtsNotice(null);
      setIsPlaying(true);
      isPlayingRef.current = true;

      if (sfxEnabledRef.current && studioSettingsRef.current.sfxChimeEnabled) {
        appendRecordedSegment({
          kind: "sfx-chime",
          label: "Studio Chime",
        });
        vinylSfx.playRadioChime();
      }

      const outroData = await getOrPrefetchBreak(
        sessionId,
        indexRef.current,
        lastTrack,
        null,
        false,
        "outro",
      );

      if (sessionIdRef.current !== sessionId) return;

      if (outroData) {
        const elapsedMs = performance.now() - transitionStart;
        const remainingPrePause = Math.max(0, COMMENTARY_PAUSE_MS - elapsedMs);
        if (remainingPrePause > 0) {
          const ok = await waitCommentaryPause("pre", remainingPrePause, sessionId);
          if (!ok || sessionIdRef.current !== sessionId) return;
        }

        setTurns(outroData.turns);
        turnsRef.current = outroData.turns;
        setBreakKind("outro");
        breakKindRef.current = "outro";
        setIsDeepDive(false);
        setBreakSources(outroData.sources ?? []);
        setTtsNotice(outroData.ttsError ?? null);
        setPhase("playing-break");
        phaseRef.current = "playing-break";
        setCurrentTime(0);
        setDuration(0);

        if (outroData.audioUrl && audioRef.current) {
          const activeDuo = hostsRef.current;
          const isSolo = studioSettingsRef.current.hostFormat === "solo";
          const breakSpeed = isSolo
            ? activeDuo[0].speed ?? 1.0
            : ((activeDuo[0].speed ?? 1.0) + (activeDuo[1].speed ?? 1.0)) / 2;
          const appliedOutroSpeed = Math.max(0.85, Math.min(1.2, breakSpeed));
          setSpeechTurnIndex(null);
          audioRef.current.volume = studioSettingsRef.current.voiceVolume;
          audioRef.current.playbackRate = appliedOutroSpeed;
          audioRef.current.src = outroData.audioUrl;
          audioRef.current.load();

          try {
            await audioRef.current.play();
            const hostTitle = isSolo
              ? activeDuo[0].name
              : `${activeDuo[0].name} & ${activeDuo[1].name}`;
            activeRecordedIdRef.current = appendRecordedSegment({
              kind: "break",
              label: `Show Outro · ${hostTitle}`,
              audioUrl: outroData.audioUrl,
              playbackRate: appliedOutroSpeed,
            });
            setIsPlaying(true);
            isPlayingRef.current = true;
            return;
          } catch {
            // Fall back cleanly to browser voices
          }
        }

        setIsPlaying(true);
        isPlayingRef.current = true;
        await playBrowserHostedBreak(outroData.turns, -1, sessionId);
        return;
      }

      await completeBroadcastCleanly(sessionId, true);
    },
    [
      appendRecordedSegment,
      cancelBrowserSpeech,
      cancelCommentaryPause,
      cancelPrefetchTimer,
      cancelSkipFade,
      completeBroadcastCleanly,
      finalizeActiveRecordedSegment,
      getOrPrefetchBreak,
      playBrowserHostedBreak,
      waitCommentaryPause,
    ],
  );

  const handleAudioEnded = useCallback(() => {
    finalizeActiveRecordedSegment(false);
    cancelSkipFade();
    if (phaseRef.current === "playing-break") {
      void transitionAfterBreak(indexRef.current, sessionIdRef.current);
      return;
    }

    if (phaseRef.current === "playing-track") {
      const prevTrack = tracksRef.current[indexRef.current] ?? null;
      const nextIdx = findNextPlayableIndex(indexRef.current + 1);
      if (nextIdx === -1) {
        void triggerShowOutro(prevTrack, sessionIdRef.current);
        return;
      }
      void startPlaybackAt(nextIdx, true, prevTrack);
    }
  }, [
    cancelSkipFade,
    finalizeActiveRecordedSegment,
    findNextPlayableIndex,
    startPlaybackAt,
    transitionAfterBreak,
    triggerShowOutro,
  ]);

  const handleAudioError = useCallback(() => {
    finalizeActiveRecordedSegment(false);
    cancelSkipFade();
    if (phaseRef.current === "playing-break") {
      if (turnsRef.current.length > 0) {
        void playBrowserHostedBreak(
          turnsRef.current,
          breakKindRef.current === "outro" ? -1 : indexRef.current,
          sessionIdRef.current,
        );
      } else if (breakKindRef.current === "outro") {
        void completeBroadcastCleanly(sessionIdRef.current, true);
      } else {
        void playTrackAudio(indexRef.current);
      }
      return;
    }

    if (phaseRef.current === "playing-track") {
      const nextIdx = findNextPlayableIndex(indexRef.current + 1);
      if (nextIdx !== -1) {
        void startPlaybackAt(
          nextIdx,
          false,
          tracksRef.current[indexRef.current] ?? null,
        );
      } else {
        void triggerShowOutro(
          tracksRef.current[indexRef.current] ?? null,
          sessionIdRef.current,
        );
      }
    }
  }, [
    cancelSkipFade,
    completeBroadcastCleanly,
    finalizeActiveRecordedSegment,
    findNextPlayableIndex,
    playBrowserHostedBreak,
    playTrackAudio,
    startPlaybackAt,
    triggerShowOutro,
  ]);

  const handleTogglePlayPause = useCallback(async () => {
    if (tracksRef.current.length === 0) return;
    const audio = audioRef.current;

    if (phaseRef.current === "idle") {
      const startIdx = showCompleted ? 0 : indexRef.current || 0;
      await startPlaybackAt(startIdx, true, null);
      return;
    }

    if (phaseRef.current === "loading-break") return;

    // Pause/Resume cleanly during browser-voice commentary without skipping lines
    if (phaseRef.current === "playing-break" && speechTurnIndex !== null) {
      if (isPlayingRef.current) {
        speechPausedRef.current = true;
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          try {
            window.speechSynthesis.pause();
          } catch {
            // Ignore
          }
        }
        setIsPlaying(false);
        isPlayingRef.current = false;
      } else {
        speechPausedRef.current = false;
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          try {
            window.speechSynthesis.resume();
          } catch {
            // Ignore
          }
        }
        setIsPlaying(true);
        isPlayingRef.current = true;
      }
      return;
    }

    if (!audio?.src) {
      const startIdx = showCompleted ? 0 : indexRef.current || 0;
      await startPlaybackAt(startIdx, true, null);
      return;
    }

    if (isPlayingRef.current) {
      cancelSkipFade();
      audio.pause();
      if (sfxEnabledRef.current && studioSettingsRef.current.sfxNeedleEnabled) {
        vinylSfx.playTonearmLift();
      }
      setIsPlaying(false);
      isPlayingRef.current = false;
    } else {
      try {
        await audio.play();
        if (
          phaseRef.current === "playing-track" &&
          sfxEnabledRef.current &&
          studioSettingsRef.current.sfxNeedleEnabled
        ) {
          vinylSfx.playNeedleDrop();
        }
        setIsPlaying(true);
        isPlayingRef.current = true;
      } catch {
        setIsPlaying(false);
        isPlayingRef.current = false;
      }
    }
  }, [cancelSkipFade, showCompleted, speechTurnIndex, startPlaybackAt]);

  const advanceToNextFromSkip = useCallback(() => {
    const prevTrack = tracksRef.current[indexRef.current] ?? null;
    const nextIdx = findNextPlayableIndex(indexRef.current + 1);
    if (nextIdx === -1) {
      void triggerShowOutro(prevTrack, sessionIdRef.current);
      return;
    }
    void startPlaybackAt(nextIdx, true, prevTrack);
  }, [findNextPlayableIndex, startPlaybackAt, triggerShowOutro]);

  const handleSkip = useCallback(() => {
    if (tracksRef.current.length === 0) return;
    if (sfxEnabledRef.current && studioSettingsRef.current.sfxNeedleEnabled) {
      vinylSfx.playTonearmLift();
    }

    if (
      phaseRef.current === "loading-break" ||
      phaseRef.current === "playing-break"
    ) {
      finalizeActiveRecordedSegment(false);
      sessionIdRef.current += 1;
      cancelCommentaryPause();
      cancelBrowserSpeech();
      if (breakKindRef.current === "outro") {
        void completeBroadcastCleanly(sessionIdRef.current, false);
        return;
      }
      void playTrackAudio(indexRef.current);
      return;
    }

    finalizeActiveRecordedSegment(
      sfxEnabledRef.current && studioSettingsRef.current.sfxNeedleEnabled,
    );

    // If user clicks skip again mid-fade, advance right away
    if (isSkippingFadeRef.current) {
      cancelSkipFade();
      advanceToNextFromSkip();
      return;
    }

    const audio = audioRef.current;
    if (
      fadeEnabledRef.current &&
      audio &&
      phaseRef.current === "playing-track" &&
      isPlayingRef.current &&
      audio.volume > 0.05
    ) {
      isSkippingFadeRef.current = true;
      setFadeStage("out");
      const startVol = audio.volume;
      const startTime = performance.now();

      const stepFadeOut = (now: number) => {
        if (!isSkippingFadeRef.current || !audioRef.current) return;
        const progress = Math.min(1, (now - startTime) / SKIP_FADE_MS);
        audioRef.current.volume = Math.max(
          0,
          startVol * (1 - easeCosine(progress)),
        );
        if (progress < 1) {
          skipRafRef.current = requestAnimationFrame(stepFadeOut);
        } else {
          skipRafRef.current = null;
          isSkippingFadeRef.current = false;
          advanceToNextFromSkip();
        }
      };

      skipRafRef.current = requestAnimationFrame(stepFadeOut);
      return;
    }

    advanceToNextFromSkip();
  }, [
    advanceToNextFromSkip,
    cancelBrowserSpeech,
    cancelCommentaryPause,
    cancelSkipFade,
    completeBroadcastCleanly,
    playTrackAudio,
  ]);

  const handleJumpToTrack = useCallback(
    (targetIndex: number) => {
      if (!tracksRef.current[targetIndex]) return;
      finalizeActiveRecordedSegment(sfxEnabledRef.current);
      const prevTrack = tracksRef.current[indexRef.current] ?? null;
      sessionIdRef.current += 1;
      cancelCommentaryPause();
      cancelBrowserSpeech();
      void startPlaybackAt(targetIndex, true, prevTrack);
    },
    [
      cancelBrowserSpeech,
      cancelCommentaryPause,
      finalizeActiveRecordedSegment,
      startPlaybackAt,
    ],
  );

  const handlePreviousTrack = useCallback(() => {
    const audio = audioRef.current;
    if (phaseRef.current === "playing-track" && audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const target = Math.max(0, indexRef.current - 1);
    if (target !== indexRef.current) {
      handleJumpToTrack(target);
    } else if (audio) {
      audio.currentTime = 0;
      setCurrentTime(0);
    }
  }, [handleJumpToTrack]);

  const handleReorderStagedTracks = useCallback((reordered: Track[]) => {
    setTracks(reordered);
    tracksRef.current = reordered;
  }, []);

  const handleShuffleStagedTracks = useCallback(() => {
    const list = tracksRef.current;
    if (list.length <= 1) return;
    vinylSfx.playCrateShuffle();
    const shuffled = shuffleArray(list);
    setTracks(shuffled);
    tracksRef.current = shuffled;
  }, []);

  const handleResetStagedOrder = useCallback(() => {
    const original = originalTracksRef.current;
    if (original.length === 0) return;
    vinylSfx.playSoftSwitch();
    const restored = [...original];
    setTracks(restored);
    tracksRef.current = restored;
  }, []);

  const handleMoveStagedTrack = useCallback(
    (fromIndex: number, direction: -1 | 1) => {
      const list = tracksRef.current;
      const toIndex = fromIndex + direction;
      if (toIndex < 0 || toIndex >= list.length) return;
      vinylSfx.playSoftSwitch();
      const copy = [...list];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      setTracks(copy);
      tracksRef.current = copy;
    },
    [],
  );

  const handleRemoveStagedTrack = useCallback((removeIndex: number) => {
    const list = tracksRef.current;
    if (list.length <= 1) return;
    vinylSfx.playSoftSwitch();
    const next = list.filter((_, idx) => idx !== removeIndex);
    setTracks(next);
    tracksRef.current = next;
  }, []);

  const handleLaunchRadioFromCrate = useCallback(async () => {
    const list = tracksRef.current;
    if (list.length === 0) return;
    clearRecordedMix();
    sessionIdRef.current += 1;
    setNotice(null);
    setShowCompleted(false);
    setBreakKind("intro");
    breakKindRef.current = "intro";
    setTurns([]);
    setIsDeepDive(false);
    setBreakSources([]);
    setTtsNotice(null);
    setCurrentIndex(0);
    indexRef.current = 0;
    setStudioView("booth");
    await startPlaybackAt(0, true, null, list);
  }, [clearRecordedMix, startPlaybackAt]);

  const handleApplyHosts = useCallback(
    (nextHosts: HostDuo, nextFormat: HostFormat) => {
      const sanitized = sanitizeHostDuo(nextHosts);
      vinylSfx.playSoftSwitch();
      setHosts(sanitized);
      hostsRef.current = sanitized;
      setStudioSettings((prev) => {
        const updated = { ...prev, hostFormat: nextFormat };
        studioSettingsRef.current = updated;
        saveStudioSettings(updated);
        return updated;
      });
      try {
        window.localStorage.setItem(
          HOSTS_STORAGE_KEY,
          JSON.stringify(sanitized),
        );
      } catch {
        // Ignore storage errors
      }
      breakCacheRef.current.clear();
      cancelPrefetchTimer();
      setIsHostModalOpen(false);
      if (phaseRef.current === "playing-track") {
        schedulePrefetchUpcomingBreak(indexRef.current, sessionIdRef.current);
      }
    },
    [cancelPrefetchTimer, schedulePrefetchUpcomingBreak],
  );

  const handleApplyStudioSettings = useCallback(
    (nextSettings: StudioSettings) => {
      setStudioSettings(nextSettings);
      studioSettingsRef.current = nextSettings;
      saveStudioSettings(nextSettings);
      breakCacheRef.current.clear();
      cancelPrefetchTimer();
      setIsCustomizerOpen(false);
      if (phaseRef.current === "playing-track") {
        schedulePrefetchUpcomingBreak(indexRef.current, sessionIdRef.current);
      }
    },
    [cancelPrefetchTimer, schedulePrefetchUpcomingBreak],
  );

  const handleChangeDeckMode = useCallback((mode: PlayerDeckMode) => {
    vinylSfx.playSoftSwitch();
    setStudioSettings((prev) => {
      const updated = { ...prev, deckMode: mode };
      studioSettingsRef.current = updated;
      saveStudioSettings(updated);
      return updated;
    });
  }, []);

  const handleReturnToCrate = useCallback(() => {
    vinylSfx.playSoftSwitch();
    finalizeActiveRecordedSegment(false);
    sessionIdRef.current += 1;
    cancelSkipFade();
    cancelCommentaryPause();
    cancelPrefetchTimer();
    cancelBrowserSpeech();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute("src");
    }
    setPhase("idle");
    phaseRef.current = "idle";
    setIsPlaying(false);
    isPlayingRef.current = false;
    setCurrentTime(0);
    setDuration(0);
    setFadeStage(null);
    setShowCompleted(false);
    setNotice(null);
    setStudioView("arrange");
  }, [
    cancelBrowserSpeech,
    cancelCommentaryPause,
    cancelPrefetchTimer,
    cancelSkipFade,
    finalizeActiveRecordedSegment,
  ]);

  const handleBuildPlaylist = useCallback(
    async (customText?: string) => {
      const textToUse = (customText ?? songText).trim();
      if (!textToUse) {
        setNotice("Paste at least one song or upload audio files to begin.");
        return;
      }

      setIsBuildingPlaylist(true);
      setNotice(null);

      try {
        const response = await fetch("/api/playlist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: textToUse }),
        });

        const data = (await response.json()) as PlaylistResponse & {
          error?: string;
        };

        if (!response.ok || !Array.isArray(data.tracks)) {
          throw new Error(data.error || "Could not load playlist.");
        }

        cancelSkipFade();
        cancelPrefetchTimer();
        cancelBrowserSpeech();
        if (audioRef.current) {
          audioRef.current.pause();
          audioRef.current.removeAttribute("src");
        }
        revokeAllObjectUrls();
        clearRecordedMix();
        breakCacheRef.current.clear();
        sessionIdRef.current += 1;

        originalTracksRef.current = data.tracks;
        setShowName(data.name || "POP Studio");
        setCrateNote(data.sourceNote ?? null);
        setTracks(data.tracks);
        tracksRef.current = data.tracks;
        setCurrentIndex(0);
        indexRef.current = 0;
        setPhase("idle");
        phaseRef.current = "idle";
        setIsPlaying(false);
        isPlayingRef.current = false;
        setFailedArtIds({});
        setTurns([]);
        setTtsNotice(null);
        setStudioView("arrange");
        vinylSfx.playCrateShuffle();
      } catch (error) {
        setNotice(
          error instanceof Error ? error.message : "Failed to load playlist.",
        );
      } finally {
        setIsBuildingPlaylist(false);
      }
    },
    [
      cancelBrowserSpeech,
      cancelPrefetchTimer,
      cancelSkipFade,
      clearRecordedMix,
      revokeAllObjectUrls,
      songText,
    ],
  );

  const handleFileUpload = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files ?? []);
      event.target.value = "";
      if (files.length === 0) return;

      const sortedFiles = [...files]
        .sort((a, b) =>
          a.name.localeCompare(b.name, undefined, {
            numeric: true,
            sensitivity: "base",
          }),
        )
        .slice(0, 50);

      setIsBuildingPlaylist(true);
      setNotice(null);

      cancelSkipFade();
      cancelPrefetchTimer();
      cancelBrowserSpeech();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute("src");
      }
      revokeAllObjectUrls();
      clearRecordedMix();
      breakCacheRef.current.clear();
      sessionIdRef.current += 1;

      const parsedEntries = sortedFiles.map((file) => {
        const meta = parseFilenameMetadata(file.name);
        const localUrl = URL.createObjectURL(file);
        objectUrlsRef.current.push(localUrl);
        return { file, meta, localUrl };
      });

      let enrichedTracks: Track[] = parsedEntries.map((entry, idx) => ({
        id: `local-${idx}-${entry.file.name}`,
        title: entry.meta.title,
        artist: entry.meta.artist,
        album: "Local Upload",
        year: "",
        genre: "",
        art: null,
        preview: entry.localUrl,
        isLocalFile: true,
        matched: false,
      }));

      let resolvedName = "Local Vinyl Session";
      try {
        const lookupText = parsedEntries.map((e) => e.meta.line).join("\n");
        const response = await fetch("/api/playlist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: lookupText }),
        });

        if (response.ok) {
          const data = (await response.json()) as PlaylistResponse;
          if (data.name) resolvedName = data.name;
          if (Array.isArray(data.tracks) && data.tracks.length > 0) {
            enrichedTracks = parsedEntries.map((entry, idx) => {
              const matched = data.tracks[idx];
              return {
                id: matched?.id
                  ? `local-${matched.id}-${idx}`
                  : `local-${idx}`,
                title: matched?.matched ? matched.title : entry.meta.title,
                artist: matched?.matched ? matched.artist : entry.meta.artist,
                album: matched?.album || "Local Upload",
                year: matched?.year || "",
                genre: matched?.genre || "",
                art: matched?.art ?? null,
                preview: entry.localUrl,
                isLocalFile: true,
                matched: matched?.matched ?? false,
              };
            });
          }
        }
      } catch {
        // Keep local parsed metadata if artwork lookup fails
      }

      originalTracksRef.current = enrichedTracks;
      setShowName(resolvedName);
      setCrateNote(null);
      setTracks(enrichedTracks);
      tracksRef.current = enrichedTracks;
      setCurrentIndex(0);
      indexRef.current = 0;
      setPhase("idle");
      phaseRef.current = "idle";
      setIsPlaying(false);
      isPlayingRef.current = false;
      setFailedArtIds({});
      setTurns([]);
      setTtsNotice(null);
      setIsBuildingPlaylist(false);
      setStudioView("arrange");
      vinylSfx.playCrateShuffle();
    },
    [
      cancelBrowserSpeech,
      cancelPrefetchTimer,
      cancelSkipFade,
      clearRecordedMix,
      revokeAllObjectUrls,
    ],
  );

  const handleMatchLocalFiles = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files ?? []);
      event.target.value = "";
      if (files.length === 0 || tracksRef.current.length === 0) return;

      const parsedFiles = files.map((file) => {
        const meta = parseFilenameMetadata(file.name);
        return {
          file,
          normTitle: normalizeMatchText(meta.title),
          normArtist: normalizeMatchText(meta.artist),
          normFull: normalizeMatchText(file.name.replace(/\.[^/.]+$/, "").replace(/_/g, " ")),
        };
      });

      const usedFiles = new Set<number>();
      let matchedCount = 0;

      const upgradeList = (list: Track[]) =>
        list.map((track) => {
          const targetTitle = normalizeMatchText(track.title);
          const targetArtist = normalizeMatchText(track.artist);
          if (!targetTitle) return track;

          let bestIdx = -1;
          let bestScore = 0;

          for (let i = 0; i < parsedFiles.length; i++) {
            if (usedFiles.has(i)) continue;
            const candidate = parsedFiles[i];
            let score = 0;

            if (candidate.normTitle === targetTitle) {
              score += 10;
            } else if (
              candidate.normTitle.includes(targetTitle) ||
              targetTitle.includes(candidate.normTitle) ||
              candidate.normFull.includes(targetTitle)
            ) {
              score += 6;
            }

            if (
              score > 0 &&
              targetArtist &&
              (candidate.normArtist === targetArtist ||
                candidate.normFull.includes(targetArtist) ||
                targetArtist.includes(candidate.normArtist))
            ) {
              score += 5;
            }

            if (score > bestScore) {
              bestScore = score;
              bestIdx = i;
            }
          }

          if (bestIdx !== -1 && bestScore >= 6) {
            usedFiles.add(bestIdx);
            matchedCount += 1;
            const localUrl = URL.createObjectURL(parsedFiles[bestIdx].file);
            objectUrlsRef.current.push(localUrl);
            return {
              ...track,
              preview: localUrl,
              isLocalFile: true,
              matched: true,
            };
          }

          return track;
        });

      const updatedTracks = upgradeList(tracksRef.current);
      if (matchedCount > 0) {
        const upgradedIdMap = new Map(
          updatedTracks
            .filter((t) => t.isLocalFile)
            .map((t) => [t.id, t.preview] as const),
        );
        originalTracksRef.current = originalTracksRef.current.map((t) => {
          const localPreview = upgradedIdMap.get(t.id);
          return localPreview
            ? { ...t, preview: localPreview, isLocalFile: true, matched: true }
            : t;
        });
        setTracks(updatedTracks);
        tracksRef.current = updatedTracks;
        vinylSfx.playCrateShuffle();
        setNotice(
          `Matched ${matchedCount} ${matchedCount === 1 ? "track" : "tracks"} to full local audio files.`,
        );
      } else {
        setNotice(
          "No matching song filenames were found in this crate. Name files like 'Artist - Title.mp3' to match them.",
        );
      }
    },
    [],
  );

  const handleSeek = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    if (!audio || phaseRef.current !== "playing-track") return;
    const nextTime = Number(event.target.value);
    if (Number.isFinite(nextTime)) {
      audio.currentTime = nextTime;
      setCurrentTime(nextTime);
    }
  }, []);

  const lineCount = useMemo(() => {
    return songText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0).length;
  }, [songText]);

  const currentTrack = tracks[currentIndex] ?? null;

  const upNextTracks = useMemo(() => {
    return tracks
      .map((track, idx) => ({ track, idx }))
      .slice(currentIndex + 1, currentIndex + 9);
  }, [tracks, currentIndex]);

  const statusLine = useMemo(() => {
    const isSolo = studioSettings.hostFormat === "solo";
    const hostIntroSubject = isSolo
      ? `${hostA.name} is`
      : `${hostA.name} and ${hostB.name} are`;
    if (phase === "loading-break") {
      if (breakKind === "intro") {
        if (pauseStage === "pre") {
          return `Show Intro · Tuning into ${effectiveShowName}…`;
        }
        if (pauseStage === "post") {
          return "Dropping the opening needle…";
        }
        return `${hostIntroSubject} opening the show…`;
      }
      if (breakKind === "outro") {
        if (pauseStage === "pre") {
          return "Show Outro · Cueing the sign-off mics…";
        }
        if (pauseStage === "post") {
          return `Signing off ${effectiveShowName}…`;
        }
        return `${hostIntroSubject} wrapping up the show…`;
      }
      if (pauseStage === "pre") {
        return "Cueing the studio mics…";
      }
      if (pauseStage === "post") {
        return "Dropping the needle next…";
      }
      return isSolo
        ? `${hostA.name} is getting notes together…`
        : "The hosts are getting their notes together…";
    }
    if (phase === "playing-break") {
      const label = isSolo ? `${hostA.name} on mic` : "Hosts talking";
      if (breakKind === "intro") return `${label} · Show Intro`;
      if (breakKind === "outro") return `${label} · Show Outro`;
      return label;
    }
    if (phase === "playing-track") {
      const base = currentTrack?.isLocalFile
        ? "Playing your file"
        : "Playing 30-second preview";
      if (fadeStage === "in") return `${base} · Fading in`;
      if (fadeStage === "out") return `${base} · Fading out`;
      return base;
    }
    return "Needle resting";
  }, [
    phase,
    breakKind,
    pauseStage,
    currentTrack,
    fadeStage,
    hostA.name,
    hostB.name,
    studioSettings.hostFormat,
    effectiveShowName,
  ]);

  const effectivePalette = useMemo(
    () =>
      resolveStudioPalette(
        albumPalette,
        studioSettings.themePreset,
        studioSettings.customAccent,
      ),
    [albumPalette, studioSettings.themePreset, studioSettings.customAccent],
  );

  const glowColor =
    activeHostSlot === "A"
      ? "rgba(255, 182, 120, 0.65)"
      : activeHostSlot === "B"
        ? "rgba(130, 240, 200, 0.65)"
        : isRecordSpinning || studioView === "booth"
          ? effectivePalette.glow
          : DEFAULT_AMBIENT_PALETTE.glow;

  const subtitleParts = useMemo(() => {
    if (!currentTrack) return "";
    const parts: string[] = [currentTrack.artist];
    if (currentTrack.album) {
      const albumWithYear = currentTrack.year
        ? `${currentTrack.album} (${currentTrack.year})`
        : currentTrack.album;
      parts.push(albumWithYear);
    } else if (currentTrack.year) {
      parts.push(`(${currentTrack.year})`);
    }
    return parts.join(" · ");
  }, [currentTrack]);

  const progressPercent =
    duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const hasArt = Boolean(currentTrack?.art && !failedArtIds[currentTrack.id]);

  // Extract real ambient colors directly from the current playing song's album cover
  useEffect(() => {
    let cancelled = false;

    if (studioView !== "booth" || !currentTrack?.art || failedArtIds[currentTrack.id]) {
      setAlbumPalette(DEFAULT_AMBIENT_PALETTE);
      return;
    }

    void extractAlbumPalette(currentTrack.art).then((nextPalette) => {
      if (!cancelled) {
        setAlbumPalette(nextPalette);
      }
    });

    // Warm the next track's palette in background for instant transitions
    const nextArt = tracks[currentIndex + 1]?.art;
    if (nextArt) {
      void extractAlbumPalette(nextArt);
    }

    return () => {
      cancelled = true;
    };
  }, [studioView, currentTrack?.id, currentTrack?.art, failedArtIds, tracks, currentIndex]);

  // Background Discogs / Cover Art Archive lookup for real disc artwork & colored vinyl pressings
  useEffect(() => {
    if (studioView !== "booth" || !currentTrack) return;
    if (discInfoByTrackId[currentTrack.id]) return;

    let cancelled = false;
    const params = new URLSearchParams({
      artist: currentTrack.artist,
      title: currentTrack.title,
      album: currentTrack.album || "",
    });

    void fetch(`/api/disc-art?${params.toString()}`)
      .then((res) => (res.ok ? (res.json() as Promise<DiscArtInfo>) : null))
      .then((info) => {
        if (!cancelled && info) {
          setDiscInfoByTrackId((prev) => ({
            ...prev,
            [currentTrack.id]: info,
          }));
        }
      })
      .catch(() => {
        // Keep standard album cover fallback
      });

    return () => {
      cancelled = true;
    };
  }, [studioView, currentTrack, discInfoByTrackId]);

  // Sync resolved studio / album theme tokens onto CSS custom properties & data-ambient attribute
  useEffect(() => {
    const rootEl = document.documentElement;
    rootEl.dataset.ambient = effectivePalette.isDarkAmbient ? "dark" : "light";
    const root = rootEl.style;
    root.setProperty("--ps-canvas", effectivePalette.canvas);
    root.setProperty("--ps-cloud-1", effectivePalette.cloud1);
    root.setProperty("--ps-cloud-2", effectivePalette.cloud2);
    root.setProperty("--ps-cloud-3", effectivePalette.cloud3);
    root.setProperty("--ps-ink", effectivePalette.ink);
    root.setProperty("--ps-muted", effectivePalette.muted);
    root.setProperty("--ps-accent", effectivePalette.accent);
    root.setProperty("--ps-accent-hover", effectivePalette.accentHover);
    root.setProperty("--ps-accent-border", effectivePalette.accentBorder);
    root.setProperty("--ps-accent-ink", effectivePalette.accentInk);
    root.setProperty("--ps-accent-2", effectivePalette.accent2);
    root.setProperty("--ps-accent-2-border", effectivePalette.accent2Border);
    root.setProperty("--ps-accent-2-ink", effectivePalette.accent2Ink);
    root.setProperty("--ps-border", effectivePalette.border);
    root.setProperty("--ps-glow", effectivePalette.glow);
    root.setProperty("--ps-shadow", effectivePalette.shadow);
    root.setProperty("--ps-progress-from", effectivePalette.progressFrom);
    root.setProperty("--ps-progress-via", effectivePalette.progressVia);
    root.setProperty("--ps-progress-to", effectivePalette.progressTo);
  }, [effectivePalette]);

  return (
    <div className="min-h-screen bg-[var(--ps-canvas)] text-[var(--ps-ink)] theme-transition flex flex-col relative overflow-x-hidden">
      {/* Subtle Apple-style Ambient Artwork Wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        {studioView === "booth" &&
          hasArt &&
          currentTrack?.art &&
          studioSettings.themePreset === "auto" && (
            <>
              <img
                src={currentTrack.art}
                alt=""
                referrerPolicy="no-referrer"
                className={
                  effectivePalette.isDarkAmbient
                    ? "absolute inset-0 w-full h-full object-cover scale-125 blur-[110px] saturate-130 opacity-40 transition-opacity duration-700"
                    : "absolute inset-0 w-full h-full object-cover scale-125 blur-[110px] saturate-120 opacity-24 transition-opacity duration-700"
                }
              />
              {effectivePalette.isDarkAmbient && (
                <div className="absolute inset-0 bg-black/35" />
              )}
            </>
          )}
        <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[520px] rounded-full bg-[var(--ps-cloud-1)] blur-3xl opacity-75 theme-transition" />
        <div className="absolute -bottom-48 -right-28 w-[580px] h-[580px] rounded-full bg-[var(--ps-cloud-2)] blur-3xl opacity-60 theme-transition" />
      </div>

      <audio
        ref={audioRef}
        preload="auto"
        onTimeUpdate={() => {
          const audio = audioRef.current;
          if (audio) setCurrentTime(audio.currentTime);
        }}
        onLoadedMetadata={() => {
          const audio = audioRef.current;
          if (audio && Number.isFinite(audio.duration)) {
            setDuration(audio.duration);
          }
        }}
        onDurationChange={() => {
          const audio = audioRef.current;
          if (audio && Number.isFinite(audio.duration)) {
            setDuration(audio.duration);
          }
        }}
        onEnded={handleAudioEnded}
        onError={handleAudioError}
      />

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".mp3,.m4a,.wav,.flac,.ogg,audio/*"
        onChange={handleFileUpload}
        className="sr-only"
        aria-label="Upload MP3 or audio files"
      />

      <input
        ref={matchFileInputRef}
        type="file"
        multiple
        accept=".mp3,.m4a,.wav,.flac,.ogg,audio/*"
        onChange={handleMatchLocalFiles}
        className="sr-only"
        aria-label="Match local audio files to crate tracks"
      />

      {/* Clean 3-Zone Apple Toolbar Header */}
      <header className="sticky top-0 z-20 border-b liquid-glass-bar">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-8 h-14 flex items-center justify-between gap-3">
          {/* Left: Station Mark & Live Status */}
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <div className="w-8 h-8 rounded-lg border border-[var(--ps-border)] bg-black/5 dark:bg-white/10 overflow-hidden shrink-0 flex items-center justify-center">
              {!logoFailed ? (
                <img
                  src="/src/assets/images/pop_studio_vinyl_logo_1796832504922.jpg"
                  alt="POP Studio logo"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Disc3
                  className="w-4 h-4 text-[var(--ps-muted)]"
                  aria-hidden="true"
                />
              )}
            </div>
            <span className="font-display text-[17px] font-semibold tracking-tight text-[var(--ps-ink)] whitespace-nowrap max-w-[140px] sm:max-w-[200px] truncate">
              {studioSettings.stationName.trim() || "POP Studio"}
            </span>
            <div
              role="status"
              aria-live="polite"
              className="hidden sm:inline-flex items-center gap-1.5 pl-2 border-l border-[var(--ps-border)] text-[11px] font-medium text-[var(--ps-muted)] whitespace-nowrap shrink-0"
            >
              <span
                aria-hidden="true"
                className={
                  isOnAir
                    ? "w-2 h-2 rounded-full bg-[#FA2D48]"
                    : "w-2 h-2 rounded-full bg-current opacity-25"
                }
              />
              <span className={isOnAir ? "text-[var(--ps-ink)] font-semibold" : ""}>
                {isOnAir ? "On Air" : "Standby"}
              </span>
            </div>
          </div>

          {/* Center: Clean Segmented View Switcher */}
          {tracks.length > 0 && (
            <nav
              aria-label="Studio workspace views"
              className="hidden md:flex items-center p-0.5 rounded-lg bg-black/[0.05] dark:bg-white/[0.08] border border-[var(--ps-border)] shrink-0"
            >
              <button
                type="button"
                onClick={() => {
                  if (studioView === "booth") {
                    handleReturnToCrate();
                  }
                  vinylSfx.playSoftSwitch();
                  setNotice(null);
                  setStudioView("input");
                }}
                className={
                  studioView === "input"
                    ? "px-3 py-1 rounded-md liquid-glass-control text-xs font-semibold text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                    : "px-3 py-1 rounded-md text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] transition-colors whitespace-nowrap shrink-0"
                }
              >
                Add Songs
              </button>
              <button
                type="button"
                onClick={() => {
                  if (studioView === "booth") {
                    handleReturnToCrate();
                  } else {
                    vinylSfx.playSoftSwitch();
                    setNotice(null);
                    setStudioView("arrange");
                  }
                }}
                className={
                  studioView === "arrange"
                    ? "px-3 py-1 rounded-md liquid-glass-control text-xs font-semibold text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                    : "px-3 py-1 rounded-md text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] transition-colors whitespace-nowrap shrink-0"
                }
              >
                Arrange
              </button>
              <button
                type="button"
                onClick={() => {
                  if (studioView !== "booth") {
                    void handleLaunchRadioFromCrate();
                  }
                }}
                className={
                  studioView === "booth"
                    ? "px-3 py-1 rounded-md liquid-glass-control text-xs font-semibold text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                    : "px-3 py-1 rounded-md text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] transition-colors whitespace-nowrap shrink-0"
                }
              >
                On Air
              </button>
            </nav>
          )}

          {/* Right: Quiet Toolbar Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                vinylSfx.playSoftSwitch();
                setIsHostModalOpen(true);
              }}
              aria-label={
                studioSettings.hostFormat === "solo"
                  ? `Change host, currently ${hostA.name}`
                  : `Change commenters, currently ${hostA.name} and ${hostB.name}`
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[var(--ps-ink)] liquid-glass-control rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
            >
              <Users className="w-3.5 h-3.5 text-[var(--ps-muted)] shrink-0" aria-hidden="true" />
              <span className="max-w-[115px] sm:max-w-[150px] truncate">
                {studioSettings.hostFormat === "solo"
                  ? hostA.name
                  : `${hostA.name} & ${hostB.name}`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                vinylSfx.playSoftSwitch();
                setIsCustomizerOpen(true);
              }}
              aria-label="Customize radio station, deck, theme, and mix"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[var(--ps-ink)] liquid-glass-control rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--ps-muted)] shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Customize</span>
            </button>

            {!isDesktopApp && exeDownload && (
              <a
                href={exeDownload.url}
                download={exeDownload.filename}
                target="_blank"
                rel="noopener noreferrer"
                title={
                  exeDownload.sizeBytes
                    ? `Download ${exeDownload.filename} (${Math.round(exeDownload.sizeBytes / (1024 * 1024))} MB)`
                    : `Download ${exeDownload.filename}`
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[var(--ps-ink)] liquid-glass-control rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
              >
                <Download className="w-3.5 h-3.5 text-[var(--ps-muted)] shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Get App</span>
              </a>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={
          studioView === "input"
            ? "relative z-10 flex-1 max-w-[1160px] w-full mx-auto px-4 sm:px-8 py-8 sm:py-10"
            : "relative z-10 flex-1 max-w-[1160px] w-full mx-auto px-4 sm:px-8 py-6 sm:py-8 pb-24"
        }
      >
        <AnimatePresence mode="wait">
          {studioView === "input" ? (
            <motion.section
              key="setup-crate"
              aria-label="Playlist setup"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-2xl mx-auto pt-2 sm:pt-6"
            >
              <div className="mb-6">
                <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--ps-ink)] leading-[1.15] [text-wrap:balance]">
                  Turn any playlist into your radio show.
                </h1>
                <p className="mt-2 text-sm sm:text-base text-[var(--ps-muted)]">
                  {studioSettings.hostFormat === "solo"
                    ? `Paste tracks or links below and ${hostA.name} will host every spin.`
                    : `Paste tracks or links below and ${hostA.name} & ${hostB.name} will host every spin.`}
                </p>
              </div>

              <div className="liquid-glass-surface rounded-2xl p-5 sm:p-7 space-y-5">
                <div>
                  <div className="flex items-center justify-between gap-4 mb-2">
                    <label
                      htmlFor="playlist-textarea"
                      className="text-xs font-semibold text-[var(--ps-ink)]"
                    >
                      Songs or Spotify / Apple Music Links
                    </label>
                    <span className="text-xs font-mono tabular-nums text-[var(--ps-muted)]">
                      {Math.min(lineCount, 50)} / 50
                    </span>
                  </div>

                  <textarea
                    id="playlist-textarea"
                    rows={8}
                    value={songText}
                    onChange={(e) => setSongText(e.target.value)}
                    placeholder="Daft Punk - Get Lucky&#10;https://open.spotify.com/playlist/...&#10;https://music.apple.com/us/playlist/..."
                    className="w-full rounded-xl bg-black/[0.03] dark:bg-white/[0.05] border border-[var(--ps-border)] px-3.5 py-3 text-sm text-[var(--ps-ink)] placeholder:text-[var(--ps-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)] studio-scroll resize-y"
                  />
                  <p className="mt-2 text-xs text-[var(--ps-muted)]">
                    One &ldquo;Artist - Title&rdquo; per line, or paste public Spotify / Apple Music links (30-second previews).
                  </p>
                  {lineCount > 50 && (
                    <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400">
                      Only the first 50 lines will be queued for this show.
                    </p>
                  )}
                </div>

                {notice && (
                  <div
                    role="alert"
                    className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs sm:text-sm text-[var(--ps-ink)]"
                  >
                    {notice}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <motion.button
                    type="button"
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                    disabled={isBuildingPlaylist}
                    onClick={() => handleBuildPlaylist()}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] font-semibold text-sm disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)] focus-visible:ring-offset-2"
                  >
                    <ListMusic className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {isBuildingPlaylist ? "Loading tracks…" : "Build Playlist"}
                    </span>
                  </motion.button>

                  <button
                    type="button"
                    disabled={isBuildingPlaylist}
                    onClick={() => {
                      setSongText(SAMPLE_SONGS);
                      void handleBuildPlaylist(SAMPLE_SONGS);
                    }}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl liquid-glass-control text-sm font-medium text-[var(--ps-ink)] disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                  >
                    <span>Load sample mix</span>
                  </button>
                </div>

                <div className="pt-4 border-t border-[var(--ps-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-[var(--ps-muted)]">
                    Have MP3, M4A, WAV, or FLAC files? Upload them to play full-length songs locally.
                  </p>

                  <button
                    type="button"
                    disabled={isBuildingPlaylist}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl liquid-glass-control text-xs font-semibold text-[var(--ps-ink)] disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Upload audio files</span>
                  </button>
                </div>
              </div>
            </motion.section>
          ) : studioView === "arrange" ? (
            <motion.section
              key="arrange-crate"
              aria-label="Arrange broadcast order"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-3xl mx-auto pt-1 sm:pt-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-5">
                <div>
                  <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--ps-ink)] [text-wrap:balance]">
                    Arrange your crate
                  </h1>
                  <p className="mt-1 text-xs sm:text-sm text-[var(--ps-muted)]">
                    Drag to reorder before going on air
                    <span className="mx-1.5" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono tabular-nums">
                      {tracks.length} tracks
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={tracks.length <= 1}
                    onClick={handleShuffleStagedTracks}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl liquid-glass-control text-xs font-medium text-[var(--ps-ink)] disabled:opacity-45 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                  >
                    <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Shuffle</span>
                  </button>

                  {tracks.some((t) => !t.isLocalFile) && (
                    <button
                      type="button"
                      onClick={() => matchFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl liquid-glass-control text-xs font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Match MP3s</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleResetStagedOrder}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl liquid-glass-control text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reset</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      vinylSfx.playSoftSwitch();
                      setNotice(null);
                      setStudioView("input");
                    }}
                    className="md:hidden px-3 py-2 rounded-xl liquid-glass-control text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                  >
                    Edit songs
                  </button>

                  <motion.button
                    type="button"
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                    onClick={() => void handleLaunchRadioFromCrate()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)] focus-visible:ring-offset-2"
                  >
                    <Radio className="w-4 h-4" aria-hidden="true" />
                    <span>Start Show</span>
                  </motion.button>
                </div>
              </div>

              {(crateNote || notice) && (
                <div className="mb-4 space-y-2">
                  {crateNote && (
                    <div className="rounded-xl liquid-glass-subtle px-3.5 py-2.5 text-xs text-[var(--ps-muted)]">
                      {crateNote}
                    </div>
                  )}
                  {notice && (
                    <div
                      role="status"
                      className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-[var(--ps-ink)]"
                    >
                      {notice}
                    </div>
                  )}
                </div>
              )}

              <div className="liquid-glass-surface rounded-2xl overflow-hidden">
                <Reorder.Group
                  axis="y"
                  values={tracks}
                  onReorder={handleReorderStagedTracks}
                  className="divide-y divide-[var(--ps-border)]"
                >
                  {tracks.map((track, idx) => {
                    const playable = Boolean(track.preview);
                    return (
                      <Reorder.Item
                        key={track.id}
                        value={track}
                        whileDrag={{
                          scale: 1.01,
                          boxShadow: "0 12px 28px rgba(0, 0, 0, 0.14)",
                        }}
                        className="group flex items-center gap-3 px-3.5 sm:px-4 py-2.5 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] cursor-grab active:cursor-grabbing select-none transition-colors"
                      >
                        <GripVertical
                          className="w-4 h-4 text-[var(--ps-muted)]/60 shrink-0"
                          aria-hidden="true"
                        />

                        <span className="w-5 text-xs font-mono tabular-nums text-[var(--ps-muted)] shrink-0 text-right">
                          {idx + 1}
                        </span>

                        <div className="w-10 h-10 rounded-lg overflow-hidden border border-[var(--ps-border)] bg-black/5 dark:bg-white/10 shrink-0 flex items-center justify-center">
                          {track.art && !failedArtIds[track.id] ? (
                            <img
                              src={track.art}
                              alt={`${track.title} cover`}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedArtIds((prev) => ({
                                  ...prev,
                                  [track.id]: true,
                                }))
                              }
                              className="w-full h-full object-cover pointer-events-none"
                            />
                          ) : (
                            <Disc3
                              className="w-4 h-4 text-[var(--ps-muted)]/65"
                              aria-hidden="true"
                            />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-[var(--ps-ink)] truncate">
                            {track.title}
                          </p>
                          <p className="text-xs text-[var(--ps-muted)] truncate">
                            {track.artist}
                            {track.album ? ` · ${track.album}` : ""}
                            {!playable
                              ? " · No preview"
                              : track.isLocalFile
                                ? " · Full song"
                                : " · 30s preview"}
                          </p>
                        </div>

                        <div
                          className="flex items-center gap-0.5 shrink-0"
                          onPointerDown={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveStagedTrack(idx, -1)}
                            aria-label={`Move ${track.title} up`}
                            className="p-1.5 rounded-lg text-[var(--ps-muted)] hover:text-[var(--ps-ink)] hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
                          >
                            <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            disabled={idx === tracks.length - 1}
                            onClick={() => handleMoveStagedTrack(idx, 1)}
                            aria-label={`Move ${track.title} down`}
                            className="p-1.5 rounded-lg text-[var(--ps-muted)] hover:text-[var(--ps-ink)] hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
                          >
                            <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>

                          {tracks.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveStagedTrack(idx)}
                              aria-label={`Remove ${track.title}`}
                              className="p-1.5 rounded-lg text-[var(--ps-muted)] hover:text-[#FA2D48] hover:bg-[#FA2D48]/10 transition-colors"
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </Reorder.Item>
                    );
                  })}
                </Reorder.Group>
              </div>
            </motion.section>
          ) : (
            <motion.div
              key="listening-booth"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
            >
              {/* Left Stage: Now Playing Apple Music Player */}
              <section
                aria-label="Now playing"
                className="lg:col-span-7 liquid-glass-surface rounded-2xl p-5 sm:p-8 flex flex-col items-center justify-between text-center overflow-hidden"
              >
                {/* Deck Switcher & Interactive Deck Visual */}
                <div className="w-full flex flex-col items-center">
                  <PlayerDeckStage
                    deckMode={studioSettings.deckMode}
                    onChangeDeckMode={handleChangeDeckMode}
                    vinylColorMode={studioSettings.vinylColorMode}
                    discInfo={currentTrack ? discInfoByTrackId[currentTrack.id] ?? null : null}
                    currentTrack={currentTrack}
                    tracks={tracks}
                    currentIndex={currentIndex}
                    hasArt={hasArt}
                    failedArtIds={failedArtIds}
                    onArtError={(trackId) =>
                      setFailedArtIds((prev) => ({
                        ...prev,
                        [trackId]: true,
                      }))
                    }
                    palette={effectivePalette}
                    glowColor={glowColor}
                    isPlaying={isPlaying}
                    isRecordSpinning={isRecordSpinning}
                    isDiscPulledOut={isDiscPulledOut}
                    phase={phase}
                    stationName={effectiveShowName}
                    stationFrequency={studioSettings.stationFrequency}
                    stationTagline={studioSettings.stationTagline}
                    hosts={hosts}
                    hostFormat={studioSettings.hostFormat}
                    activeHostSlot={activeHostSlot}
                    activeHostName={activeHostName}
                    turns={turns}
                    currentTime={currentTime}
                    duration={duration}
                    progressPercent={progressPercent}
                    prefersReducedMotion={Boolean(prefersReducedMotion)}
                    onTogglePlayPause={() => void handleTogglePlayPause()}
                    onSkip={handleSkip}
                    onJumpToTrack={handleJumpToTrack}
                    onSeek={handleSeek}
                  />
                </div>

                {/* Track Info, Scrubber & Integrated Transport */}
                <div className="w-full max-w-[440px] mt-1">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={`meta-${currentTrack?.id ?? "none"}`}
                      initial={
                        prefersReducedMotion ? false : { opacity: 0, y: 5 }
                      }
                      animate={{ opacity: 1, y: 0 }}
                      exit={
                        prefersReducedMotion ? undefined : { opacity: 0, y: -5 }
                      }
                      transition={{ duration: 0.2, ease: "easeOut" }}
                    >
                      <h1 className="font-display text-2xl sm:text-[28px] font-semibold tracking-tight text-[var(--ps-ink)] leading-tight [text-wrap:balance]">
                        {currentTrack?.title ?? effectiveShowName}
                      </h1>

                      {subtitleParts && (
                        <p className="mt-1 text-sm text-[var(--ps-muted)] truncate">
                          {subtitleParts}
                        </p>
                      )}
                    </motion.div>
                  </AnimatePresence>

                  {/* Quiet Inline Host Indicator */}
                  <div
                    className="mt-3 flex items-center justify-center gap-4 text-xs"
                    aria-label="Studio hosts"
                  >
                    <div
                      className={
                        activeHostSlot === "A"
                          ? "inline-flex items-center gap-1.5 font-semibold text-[var(--ps-ink)]"
                          : "inline-flex items-center gap-1.5 font-medium text-[var(--ps-muted)]"
                      }
                    >
                      <span
                        aria-hidden="true"
                        className={
                          activeHostSlot === "A"
                            ? "w-1.5 h-1.5 rounded-full bg-amber-500"
                            : "w-1.5 h-1.5 rounded-full bg-current opacity-25"
                        }
                      />
                      <span>{hostA.name}</span>
                      {activeHostSlot === "A" && (
                        <VoiceBars
                          colorClass="bg-amber-500"
                          reducedMotion={prefersReducedMotion}
                        />
                      )}
                    </div>

                    {studioSettings.hostFormat === "duo" && (
                      <div
                        className={
                          activeHostSlot === "B"
                            ? "inline-flex items-center gap-1.5 font-semibold text-[var(--ps-ink)]"
                            : "inline-flex items-center gap-1.5 font-medium text-[var(--ps-muted)]"
                        }
                      >
                        <span
                          aria-hidden="true"
                          className={
                            activeHostSlot === "B"
                              ? "w-1.5 h-1.5 rounded-full bg-teal-500"
                              : "w-1.5 h-1.5 rounded-full bg-current opacity-25"
                          }
                        />
                        <span>{hostB.name}</span>
                        {activeHostSlot === "B" && (
                          <VoiceBars
                            colorClass="bg-teal-500"
                            reducedMotion={prefersReducedMotion}
                          />
                        )}
                      </div>
                    )}
                  </div>

                  {/* Apple Music Scrubber */}
                  <div className="mt-4 w-full">
                    <div className="group relative h-5 flex items-center">
                      <div className="w-full h-1.5 group-hover:h-2 transition-all rounded-full bg-black/[0.08] dark:bg-white/[0.14] overflow-hidden">
                        <div
                          className={
                            activeHostSlot === "A"
                              ? "h-full bg-amber-500 transition-[width] duration-150"
                              : activeHostSlot === "B"
                                ? "h-full bg-teal-500 transition-[width] duration-150"
                                : "h-full bg-[var(--ps-accent)] transition-[width] duration-150"
                          }
                          style={{ width: `${progressPercent}%` }}
                        />
                      </div>
                      {phase === "playing-track" && duration > 0 && (
                        <input
                          type="range"
                          min={0}
                          max={duration}
                          step={0.25}
                          value={Math.min(currentTime, duration)}
                          onChange={handleSeek}
                          aria-label="Seek track position"
                          className="absolute inset-0 w-full opacity-0 cursor-pointer"
                        />
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[var(--ps-muted)] mt-0.5">
                      <span>{formatTime(currentTime)}</span>
                      <span>{formatTime(duration)}</span>
                    </div>
                  </div>

                  {/* Centered Transport Controls Directly Under Scrubber */}
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-pressed={fadeEnabled}
                      aria-label={
                        fadeEnabled
                          ? "Smooth fade enabled"
                          : "Smooth fade disabled"
                      }
                      onClick={() => {
                        vinylSfx.playSoftSwitch();
                        setFadeEnabled((prev) => !prev);
                      }}
                      className={
                        fadeEnabled
                          ? "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--ps-accent)]/12 text-xs font-semibold text-[var(--ps-accent)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                          : "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                      }
                    >
                      <AudioLines className="w-3.5 h-3.5" aria-hidden="true" />
                      <span className="hidden sm:inline">Fade</span>
                    </button>

                    <div className="flex items-center gap-4 sm:gap-5">
                      <motion.button
                        type="button"
                        whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
                        disabled={tracks.length === 0}
                        onClick={handlePreviousTrack}
                        aria-label="Previous track"
                        className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--ps-ink)] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-35 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                      >
                        <SkipBack className="w-5 h-5 fill-current" aria-hidden="true" />
                      </motion.button>

                      <motion.button
                        type="button"
                        whileTap={prefersReducedMotion ? undefined : { scale: 0.93 }}
                        disabled={tracks.length === 0 || phase === "loading-break"}
                        onClick={handleTogglePlayPause}
                        aria-label={isPlaying ? "Pause playback" : "Play playback"}
                        className="w-14 h-14 rounded-full bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)] focus-visible:ring-offset-2"
                      >
                        {isPlaying ? (
                          <Pause className="w-6 h-6 fill-current" aria-hidden="true" />
                        ) : (
                          <Play
                            className="w-6 h-6 fill-current translate-x-0.5"
                            aria-hidden="true"
                          />
                        )}
                      </motion.button>

                      <motion.button
                        type="button"
                        whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
                        disabled={tracks.length === 0}
                        onClick={handleSkip}
                        aria-label="Skip forward"
                        className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--ps-ink)] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] disabled:opacity-35 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                      >
                        <SkipForward className="w-5 h-5 fill-current" aria-hidden="true" />
                      </motion.button>
                    </div>

                    <button
                      type="button"
                      aria-pressed={sfxEnabled}
                      aria-label={
                        sfxEnabled
                          ? "Vinyl sound effects enabled"
                          : "Vinyl sound effects muted"
                      }
                      onClick={() => {
                        const next = !sfxEnabled;
                        setSfxEnabled(next);
                        vinylSfx.setEnabled(next);
                        if (next) vinylSfx.playSoftSwitch();
                      }}
                      className={
                        sfxEnabled
                          ? "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--ps-accent)]/12 text-xs font-semibold text-[var(--ps-accent)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                          : "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                      }
                    >
                      {sfxEnabled ? (
                        <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span className="hidden sm:inline">SFX</span>
                    </button>
                  </div>

                  {/* Status Line & Completion Actions */}
                  <div className="mt-3 min-h-[22px] flex flex-wrap items-center justify-center gap-2.5">
                    <AnimatePresence mode="wait">
                      <motion.p
                        key={notice ?? statusLine}
                        initial={
                          prefersReducedMotion ? false : { opacity: 0, y: 3 }
                        }
                        animate={{ opacity: 1, y: 0 }}
                        exit={
                          prefersReducedMotion ? undefined : { opacity: 0, y: -3 }
                        }
                        transition={{ duration: 0.16 }}
                        aria-live="polite"
                        className="text-xs font-medium text-[var(--ps-muted)]"
                      >
                        {notice ?? statusLine}
                      </motion.p>
                    </AnimatePresence>
                    {showCompleted && phase === "idle" && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleLaunchRadioFromCrate()}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] text-xs font-semibold transition-colors"
                        >
                          <RotateCcw className="w-3 h-3" aria-hidden="true" />
                          <span>Replay</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            vinylSfx.playSoftSwitch();
                            snapshotActiveRecordedSegment(false);
                            setIsExportModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg liquid-glass-control text-xs font-semibold text-[var(--ps-ink)] transition-colors"
                        >
                          <Download className="w-3 h-3" aria-hidden="true" />
                          <span>Export Mix</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Compact Audio Spectrum Meter */}
                  <div className="mt-4">
                    <RetroEqualizerCanvas
                      audioElement={audioRef.current}
                      phase={phase}
                      isPlaying={isPlaying}
                      activeHostSlot={activeHostSlot}
                      activeHostName={activeHostName}
                      trackId={currentTrack?.id ?? null}
                      genre={currentTrack?.genre ?? ""}
                      reducedMotion={Boolean(prefersReducedMotion)}
                      palette={effectivePalette}
                      styleMode={studioSettings.eqStyle}
                    />
                  </div>
                </div>
              </section>

              {/* Right Column: Unified Apple Music Sidebar (Liner Notes + Up Next) */}
              <aside
                aria-label="Liner notes and upcoming queue"
                className="lg:col-span-5 liquid-glass-surface rounded-2xl flex flex-col overflow-hidden"
              >
                {/* Liner Notes & Host Transcript */}
                <section
                  aria-label="Host transcript"
                  className="p-5 flex flex-col flex-1 min-h-[240px]"
                >
                  <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--ps-border)]">
                    <div className="min-w-0">
                      <h2 className="font-display text-sm font-semibold text-[var(--ps-ink)]">
                        Liner Notes
                      </h2>
                      <p className="text-[11px] text-[var(--ps-muted)] truncate">
                        {breakKind === "intro" && turns.length > 0
                          ? `Show Intro · ${effectiveShowName}`
                          : breakKind === "outro" && turns.length > 0
                            ? `Show Outro · ${effectiveShowName}`
                            : isDeepDive
                              ? `Deep Dive · ${effectiveShowName}`
                              : effectiveShowName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        vinylSfx.playSoftSwitch();
                        setIsHostModalOpen(true);
                      }}
                      className="px-2.5 py-1 rounded-lg liquid-glass-control text-[11px] font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                    >
                      Hosts
                    </button>
                  </div>

                  <div className="mt-3.5 max-h-[250px] overflow-y-auto studio-scroll space-y-3 pr-1">
                    {ttsNotice && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs rounded-xl liquid-glass-subtle px-3 py-2 text-[var(--ps-muted)]">
                        <span>{ttsNotice}</span>
                        {isDesktopApp && (
                          <button
                            type="button"
                            onClick={() => {
                              void (
                                window as Window & {
                                  popStudioDesktop?: {
                                    openConfigFolder?: () => Promise<string>;
                                  };
                                }
                              ).popStudioDesktop?.openConfigFolder?.();
                            }}
                            className="px-2 py-1 rounded-lg liquid-glass-control text-[11px] font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                          >
                            Open .env folder
                          </button>
                        )}
                      </div>
                    )}

                    {phase === "loading-break" ? (
                      <div className="py-8 text-center text-xs sm:text-sm text-[var(--ps-muted)]">
                        {breakKind === "intro"
                          ? pauseStage === "post"
                            ? "Dropping the needle on the opening track…"
                            : studioSettings.hostFormat === "solo"
                              ? `Cueing the ${effectiveShowName} intro… ${hostA.name} is stepping up to the mic.`
                              : `Cueing the ${effectiveShowName} intro… ${hostA.name} and ${hostB.name} are stepping up to the mic.`
                          : breakKind === "outro"
                            ? pauseStage === "post"
                              ? `Lifting the tonearm and fading out ${effectiveShowName}…`
                              : "Wrapping up tonight's session for the Show Outro…"
                            : pauseStage === "pre"
                              ? studioSettings.hostFormat === "solo"
                                ? `Cueing ${hostA.name} to the mic…`
                                : `Cueing ${hostA.name} and ${hostB.name} to the mic…`
                              : pauseStage === "post"
                                ? "Dropping the needle next…"
                                : studioSettings.hostFormat === "solo"
                                  ? `${hostA.name} is checking the liner notes…`
                                  : `${hostA.name} and ${hostB.name} are checking the liner notes…`}
                      </div>
                    ) : turns.length > 0 ? (
                      <>
                        {turns.map((turn, idx) => {
                          const isTurnActive =
                            phase === "playing-break" && idx === activeTurnIndex;
                          const slot = resolveTurnSlot(turn, hosts);
                          return (
                            <motion.div
                              key={`${idx}-${turn.host}`}
                              ref={(el) => {
                                turnRefs.current[idx] = el;
                              }}
                              animate={{
                                opacity: isTurnActive
                                  ? 1
                                  : phase === "playing-break"
                                    ? 0.45
                                    : 0.9,
                              }}
                              transition={{ duration: 0.18 }}
                              className="text-sm leading-relaxed"
                            >
                              <span
                                className={
                                  slot === "A"
                                    ? effectivePalette.isDarkAmbient
                                      ? "text-xs font-semibold text-amber-300 mr-2"
                                      : "text-xs font-semibold text-amber-700 mr-2"
                                    : effectivePalette.isDarkAmbient
                                      ? "text-xs font-semibold text-teal-300 mr-2"
                                      : "text-xs font-semibold text-teal-700 mr-2"
                                }
                              >
                                {turn.host}
                              </span>
                              <span className="text-[var(--ps-ink)]">
                                {turn.text}
                              </span>
                            </motion.div>
                          );
                        })}

                        {breakSources.length > 0 && (
                          <div className="pt-2.5 border-t border-[var(--ps-border)] flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ps-muted)]">
                            <span>Sources:</span>
                            {breakSources.map((source) => (
                              <a
                                key={source.url}
                                href={source.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="underline decoration-[var(--ps-accent)] underline-offset-2 hover:text-[var(--ps-ink)] rounded-sm"
                              >
                                {source.title}
                              </a>
                            ))}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="py-8 text-center text-xs sm:text-sm text-[var(--ps-muted)]">
                        {banterMode === "chill"
                          ? "Chill mode is active — uninterrupted music."
                          : "Host notes and track commentary appear here between songs."}
                      </div>
                    )}
                  </div>
                </section>

                {/* Hairline-Separated Up Next Queue */}
                <section
                  aria-label="Up next"
                  className="border-t border-[var(--ps-border)] p-5 bg-black/[0.015] dark:bg-white/[0.02]"
                >
                  <div className="flex items-center justify-between gap-4 pb-2.5">
                    <h2 className="font-display text-sm font-semibold text-[var(--ps-ink)]">
                      Up Next
                    </h2>

                    <span className="text-xs font-mono tabular-nums text-[var(--ps-muted)]">
                      {currentIndex + 1} / {tracks.length}
                    </span>
                  </div>

                  {upNextTracks.length === 0 ? (
                    <p className="py-5 text-center text-xs text-[var(--ps-muted)]">
                      Final track of the show.
                    </p>
                  ) : (
                    <ul className="max-h-[250px] overflow-y-auto studio-scroll divide-y divide-[var(--ps-border)]">
                      {upNextTracks.map(({ track, idx }) => {
                        const playable = Boolean(track.preview);
                        return (
                          <motion.li
                            key={track.id}
                            layout={!prefersReducedMotion}
                            transition={{
                              type: "spring",
                              stiffness: 320,
                              damping: 28,
                            }}
                          >
                            <button
                              type="button"
                              disabled={!playable}
                              onClick={() => handleJumpToTrack(idx)}
                              className="group w-full py-2 px-1.5 -mx-1.5 rounded-lg flex items-center gap-3 text-left hover:bg-black/[0.04] dark:hover:bg-white/[0.06] disabled:opacity-45 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                            >
                              <div className="w-9 h-9 rounded-md overflow-hidden border border-[var(--ps-border)] bg-black/5 dark:bg-white/10 shrink-0 flex items-center justify-center">
                                {track.art && !failedArtIds[track.id] ? (
                                  <img
                                    src={track.art}
                                    alt={`${track.title} cover`}
                                    referrerPolicy="no-referrer"
                                    onError={() =>
                                      setFailedArtIds((prev) => ({
                                        ...prev,
                                        [track.id]: true,
                                      }))
                                    }
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Disc3
                                    className="w-4 h-4 text-[var(--ps-muted)]/65"
                                    aria-hidden="true"
                                  />
                                )}
                              </div>

                              <div className="min-w-0 flex-1">
                                <p className="text-xs sm:text-sm font-medium text-[var(--ps-ink)] truncate">
                                  {track.title}
                                </p>
                                <p className="text-[11px] sm:text-xs text-[var(--ps-muted)] truncate">
                                  {track.artist}
                                  {!playable ? " · No preview" : ""}
                                </p>
                              </div>
                            </button>
                          </motion.li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </aside>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Lightweight Bottom Studio Bar (Banter Frequency, Recording, Mix Export) */}
      {studioView !== "input" && tracks.length > 0 && (
        <footer className="fixed bottom-0 inset-x-0 z-30 border-t liquid-glass-bar">
          <div className="max-w-[1160px] mx-auto px-4 sm:px-8 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="hidden md:inline text-xs font-medium text-[var(--ps-muted)] shrink-0">
                Banter
              </span>
              <div
                role="radiogroup"
                aria-label="Host banter frequency"
                className="flex items-center p-0.5 rounded-lg bg-black/[0.05] dark:bg-white/[0.08] border border-[var(--ps-border)] overflow-x-auto"
              >
                {(
                  [
                    { value: "every", label: "Every song" },
                    { value: "three", label: "Every 3" },
                    { value: "chill", label: "Chill" },
                  ] as const
                ).map((option) => {
                  const selected = banterMode === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => {
                        vinylSfx.playSoftSwitch();
                        setBanterMode(option.value);
                      }}
                      className={
                        selected
                          ? "px-2.5 py-1 rounded-md liquid-glass-control text-[var(--ps-ink)] text-xs font-semibold whitespace-nowrap shrink-0"
                          : "px-2.5 py-1 rounded-md text-[var(--ps-muted)] hover:text-[var(--ps-ink)] text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                      }
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {studioView === "booth" && (
                <button
                  type="button"
                  aria-pressed={isRecordingMix}
                  aria-label={
                    isRecordingMix
                      ? "Session mix recording active, click to pause"
                      : "Session mix recording paused, click to resume"
                  }
                  onClick={() => {
                    vinylSfx.playSoftSwitch();
                    handleToggleRecordingMix();
                  }}
                  className={
                    isRecordingMix
                      ? "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg liquid-glass-control text-xs font-semibold text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                      : "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                  }
                >
                  <span
                    aria-hidden="true"
                    className={
                      isRecordingMix
                        ? "w-2 h-2 rounded-full bg-[#FA2D48]"
                        : "w-2 h-2 rounded-full bg-current opacity-35"
                    }
                  />
                  <span>{isRecordingMix ? "Rec" : "Paused"}</span>
                </button>
              )}

              {tracks.some((t) => Boolean(t.preview)) && (
                <button
                  type="button"
                  onClick={() => {
                    vinylSfx.playSoftSwitch();
                    snapshotActiveRecordedSegment(false);
                    setIsExportModalOpen(true);
                  }}
                  aria-label="Export radio show audio mix"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Export Mix</span>
                  {recordedSegments.some((s) => Boolean(s.audioUrl)) && (
                    <span className="px-1.5 py-0.5 rounded-full bg-white/25 text-[10px] font-mono tabular-nums leading-none">
                      {recordedSegments.filter((s) => Boolean(s.audioUrl)).length}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>
        </footer>
      )}

      <HostSelectorModal
        open={isHostModalOpen}
        hosts={hosts}
        hostFormat={studioSettings.hostFormat}
        stationName={effectiveShowName}
        onClose={() => setIsHostModalOpen(false)}
        onApply={handleApplyHosts}
      />

      <StudioCustomizerModal
        open={isCustomizerOpen}
        settings={studioSettings}
        playlistName={showName}
        onClose={() => setIsCustomizerOpen(false)}
        onApply={handleApplyStudioSettings}
        onOpenHostModal={() => {
          setIsCustomizerOpen(false);
          setIsHostModalOpen(true);
        }}
      />

      <ExportMixModal
        open={isExportModalOpen}
        showName={effectiveShowName}
        segments={recordedSegments}
        fullShowItems={fullShowItems}
        showCompleted={showCompleted}
        isRecording={isRecordingMix}
        defaultIncludeSfx={sfxEnabled}
        defaultIncludeFades={fadeEnabled}
        fadeSeconds={studioSettings.fadeSeconds}
        musicVolume={studioSettings.musicVolume}
        voiceVolume={studioSettings.voiceVolume}
        onPrepareSegments={prepareExportSegments}
        onPrepareFullShowSegments={prepareFullShowSegments}
        onClose={() => setIsExportModalOpen(false)}
        onToggleRecording={handleToggleRecordingMix}
        onClearRecording={clearRecordedMix}
      />
    </div>
  );
}
