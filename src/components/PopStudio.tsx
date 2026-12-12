import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, Reorder, motion, useReducedMotion } from "motion/react";
import {
  ArrowDown,
  ArrowUp,
  AudioLines,
  Bookmark,
  CassetteTape,
  Check,
  Disc,
  Disc3,
  Download,
  GripVertical,
  Home,
  Infinity as InfinityIcon,
  Layers,
  ListMusic,
  Maximize2,
  Mic,
  Moon,
  Pause,
  PhoneCall,
  Play,
  Plus,
  Radio,
  Repeat,
  RotateCcw,
  Search,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Users,
  Volume2,
  VolumeX,
  X,
  Youtube,
} from "lucide-react";
import {
  DEFAULT_AMBIENT_PALETTE,
  extractAlbumPalette,
  type AlbumPalette,
} from "../lib/albumPalette";
import {
  DEFAULT_HOST_DUO,
  computeBrowserSpeechProsody,
  getVoiceOption,
  pickBrowserSpeechDuo,
  sanitizeHostDuo,
} from "../lib/hosts";
import {
  createSavedStationEntry,
  loadSavedStations,
  persistSavedStations,
  sanitizePortableTracks,
} from "../lib/savedStations";
import { decodeSharedStationFromHash } from "../lib/stationShare";
import {
  loadStudioSettings,
  resolveStudioPalette,
  saveStudioSettings,
} from "../lib/studioSettings";
import { fetchClockWeatherContext } from "../lib/clockWeather";
import {
  computeCassetteSplit,
  computeShowChapters,
  getCassetteSideForIndex,
} from "../lib/cassetteHelper";
import {
  createLiveRoomSmart,
  createStationSnapshotSmart,
  fetchAutoDjSmart,
  fetchDesktopDownloadInfo,
  fetchLiveRoomSmart,
  fetchStationSnapshotSmart,
  generateBreakSmart,
  lookupDiscArtSmart,
  lookupPlaylistSmart,
  lookupYoutubeMatchSmart,
  resolveExportFetchUrl,
  resolveWebSocketUrl,
  searchSongsSmart,
} from "../lib/apiClient";
import { masterVoiceAudioToBlobUrl } from "../lib/voiceMastering";
import {
  YOUTUBE_NOMINAL_VOLUME,
  analyzeAndPrepareTrackAudio,
  clearTrackLoudnessCache,
  computeYoutubeVolumeTrim,
  ensureBroadcastAudioBus,
  getCachedTrackAudio,
  pinActivePlaybackUrl,
  prefetchTrackLoudness,
} from "../lib/audioLeveling";
import showcaseCassetteDeckImg from "../assets/images/showcase_cassette_deck_1796914406447.jpg";
import showcaseVinylBoothImg from "../assets/images/showcase_vinyl_booth_1796914408123.jpg";
import { vinylSfx } from "../lib/sfx";
import CallInModal from "./CallInModal";
import CassetteJCardModal from "./CassetteJCardModal";
import CrateFlipbook from "./CrateFlipbook";
import CrateOrbAssistant from "./CrateOrbAssistant";
import FullscreenShowcaseModal from "./FullscreenShowcaseModal";
import HostSelectorModal from "./HostSelectorModal";
import MiniBroadcastPlayer from "./MiniBroadcastPlayer";
import PlayerDeckStage, { type DiscArtInfo } from "./PlayerDeckStage";
import PressingPickerModal from "./PressingPickerModal";
import RetroEqualizerCanvas from "./RetroEqualizerCanvas";
import SavedStationsModal from "./SavedStationsModal";
import ShareRoomModal from "./ShareRoomModal";
import StartExperience from "./StartExperience";
import StudioCustomizerModal from "./StudioCustomizerModal";
import YouTubeMonitor, { type YouTubePlayerHandle } from "./YouTubeMonitor";
import type {
  BanterMode,
  BanterTurn,
  BreakKind,
  BreakResponse,
  BreakSource,
  CallInNote,
  ClockWeatherContext,
  DiscArtMetadata,
  HostDuo,
  HostFormat,
  HostPersona,
  LiveRoomState,
  MiniBroadcastAction,
  MiniBroadcastState,
  PlaybackPhase,
  PlayerDeckMode,
  PlaylistResponse,
  PopStudioDesktopBridge,
  PressingVariant,
  RecordedMixSegment,
  SavedStation,
  StudioSettings,
  Track,
  TransitionBridgeContext,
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

const STARTER_CRATES: Array<{
  id: string;
  title: string;
  subtitle: string;
  songs: string[];
}> = [
  {
    id: "late-night-rotation",
    title: "Late Night Rotation",
    subtitle: "French touch, warm grooves, and neon synth classics",
    songs: [
      "Daft Punk - Get Lucky",
      "Fleetwood Mac - Dreams",
      "Frank Ocean - Pink + White",
      "OutKast - Hey Ya!",
      "Sade - Smooth Operator",
      "Tame Impala - The Less I Know the Better",
    ],
  },
  {
    id: "cassette-chillwave",
    title: "Cassette Tape Dreams",
    subtitle: "Chrome tape midnight synthpop & analog ballads",
    songs: [
      "M83 - Midnight City",
      "The Weeknd - Blinding Lights",
      "Phoenix - 1901",
      "Kavinsky - Nightcall",
      "Tears for Fears - Everybody Wants to Rule the World",
    ],
  },
  {
    id: "velvet-soul-sunday",
    title: "Velvet Sunday FM",
    subtitle: "Neo-soul, silky basslines, and timeless R&B",
    songs: [
      "Stevie Wonder - Sir Duke",
      "Anderson .Paak - Come Down",
      "Erykah Badu - On & On",
      "Marvin Gaye - What's Going On",
      "Thundercat - Them Changes",
    ],
  },
  {
    id: "golden-hour-indie",
    title: "Golden Hour Drive",
    subtitle: "Sun-bleached guitars and rooftop festival anthems",
    songs: [
      "Vampire Weekend - A-Punk",
      "MGMT - Electric Feel",
      "Parcels - Tieduprightnow",
      "Men I Trust - Show Me How",
      "Mac DeMarco - Chamber of Reflection",
    ],
  },
];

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
  let withoutExt = filename.replace(/\.[^/.]+$/, "").replace(/_/g, " ").trim();
  withoutExt = withoutExt.replace(/^(?:\[\d{1,3}\]|\d{1,3}[.)])\s+/, "").trim();

  const dashMatch = withoutExt.match(/^(.+?)\s+[-–—|]\s+(.+)$/);
  if (dashMatch) {
    const artist = dashMatch[1].trim();
    const title = dashMatch[2].trim();
    return { artist, title, line: `${artist} - ${title}` };
  }

  const byMatch = withoutExt.match(/^(.+?)\s+by\s+(.+)$/i);
  if (byMatch) {
    const title = byMatch[1].trim();
    const artist = byMatch[2].trim();
    return { artist, title, line: `${title} by ${artist}` };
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

function canPlayTrack(
  track: Track | null | undefined,
  useYoutube: boolean,
): boolean {
  if (!track) return false;
  if (track.isLocalFile) return Boolean(track.preview);
  if (useYoutube && track.youtubeId) return true;
  return Boolean(track.preview);
}

function getPlayableOrderPosition(
  list: Track[],
  targetIndex: number,
  useYoutube = true,
): number {
  let count = 0;
  for (let i = 0; i < targetIndex && i < list.length; i++) {
    if (canPlayTrack(list[i], useYoutube)) count += 1;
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

function shouldUseStationId(
  trackIndex: number,
  mode: BanterMode,
  list: Track[] = [],
): boolean {
  if (mode === "chill") return false;
  const orderIdx =
    list.length > 0 ? getPlayableOrderPosition(list, trackIndex) : trackIndex;
  return orderIdx > 0 && orderIdx % 3 === 0;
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
  const base = `${hosts[0].name}:${hosts[0].voice}:${hosts[0].speed ?? 1}:${hosts[0].pitch ?? 1}:${hosts[0].persona}+${hosts[1].name}:${hosts[1].voice}:${hosts[1].speed ?? 1}:${hosts[1].pitch ?? 1}:${hosts[1].persona}`;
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
    window.setTimeout(finish, 900);
  });
}

const SILENT_AUDIO_PRIME_URI =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

function createSilentKeepaliveWavUrl(): string {
  const sampleRate = 8000;
  const numSamples = 4000;
  const buffer = new ArrayBuffer(44 + numSamples);
  const view = new DataView(buffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + numSamples, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  writeStr(36, "data");
  view.setUint32(40, numSamples, true);
  new Uint8Array(buffer, 44).fill(0x80);
  const blob = new Blob([buffer], { type: "audio/wav" });
  return URL.createObjectURL(blob);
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
  const [fadeStage, setFadeStage] = useState<"in" | "out" | null>(null);
  const [turns, setTurns] = useState<BanterTurn[]>([]);
  const [hosts, setHosts] = useState<HostDuo>(loadSavedHosts);
  const [studioSettings, setStudioSettings] =
    useState<StudioSettings>(loadStudioSettings);
  const [isHostModalOpen, setIsHostModalOpen] = useState(false);
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);
  const [isStationsModalOpen, setIsStationsModalOpen] = useState(false);
  const [savedStations, setSavedStations] = useState<SavedStation[]>(() =>
    loadSavedStations(),
  );
  const [shareCopied, setShareCopied] = useState(false);
  const [autoDjEnabled, setAutoDjEnabled] = useState(false);
  const [isFetchingAutoDj, setIsFetchingAutoDj] = useState(false);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [sleepMinutes, setSleepMinutes] = useState<0 | 15 | 30 | 60>(0);
  const [sleepEndAt, setSleepEndAt] = useState<number | null>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [isSearchingSongs, setIsSearchingSongs] = useState(false);
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);
  const [arrangeSearchQuery, setArrangeSearchQuery] = useState("");
  const [arrangeSearchResults, setArrangeSearchResults] = useState<Track[]>([]);
  const [isSearchingArrange, setIsSearchingArrange] = useState(false);
  const [isRequestOpen, setIsRequestOpen] = useState(false);
  const [requestQuery, setRequestQuery] = useState("");
  const [requestNote, setRequestNote] = useState("");
  const [requestResults, setRequestResults] = useState<Track[]>([]);
  const [isSearchingRequests, setIsSearchingRequests] = useState(false);
  const [discInfoByTrackId, setDiscInfoByTrackId] = useState<
    Record<string, DiscArtInfo>
  >({});
  const [selectedPressings, setSelectedPressings] = useState<
    Record<string, PressingVariant>
  >({});
  const [isPressingPickerOpen, setIsPressingPickerOpen] = useState(false);
  const [isJCardOpen, setIsJCardOpen] = useState(false);
  const [jCardLinerNote, setJCardLinerNote] = useState("");
  const [isFlippingTape, setIsFlippingTape] = useState(false);
  const [isCallInOpen, setIsCallInOpen] = useState(false);
  const [callInQueue, setCallInQueue] = useState<CallInNote[]>([]);
  const [activeCallIn, setActiveCallIn] = useState<CallInNote | null>(null);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isCreatingRoom, setIsCreatingRoom] = useState(false);
  const [liveRoomSession, setLiveRoomSession] = useState<{
    roomId: string;
    hostKey: string;
  } | null>(null);
  const [tunedRoomId, setTunedRoomId] = useState<string | null>(null);
  const [liveListenerCount, setLiveListenerCount] = useState(0);
  const [upNextView, setUpNextView] = useState<"list" | "crate">("crate");
  const [bridgeAnchorTrackId, setBridgeAnchorTrackId] = useState<string | null>(
    null,
  );
  const [armedBridge, setArmedBridge] =
    useState<TransitionBridgeContext | null>(null);
  const [isRecordingMix] = useState(false);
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
  const [studioView, setStudioView] = useState<
    "start" | "input" | "arrange" | "booth"
  >("start");
  const [crateSourceTab, setCrateSourceTab] = useState<
    "tracklist" | "local" | "curated"
  >("tracklist");
  const [quickSongInput, setQuickSongInput] = useState("");
  const [isDraggingAudio, setIsDraggingAudio] = useState(false);
  const [crateNote, setCrateNote] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [failedArtIds, setFailedArtIds] = useState<Record<string, boolean>>({});
  const [activeTrackEngine, setActiveTrackEngine] = useState<"audio" | "youtube">(
    "audio",
  );
  const [activeYoutubeId, setActiveYoutubeId] = useState<string | null>(null);
  const [ytLiveVolume, setYtLiveVolume] = useState<number>(1);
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
      (window as Window & { popStudioDesktop?: PopStudioDesktopBridge })
        .popStudioDesktop?.isDesktop,
    );
  const [detachMode, setDetachMode] = useState<
    "none" | "desktop" | "pip" | "floating"
  >("none");
  const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);
  const pipWindowRef = useRef<Window | null>(null);
  const [isFullscreenShowcase, setIsFullscreenShowcase] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [fullscreenBlockedByFrame, setFullscreenBlockedByFrame] = useState(false);
  const enteredNativeFsRef = useRef(false);
  const enteredDesktopFsRef = useRef(false);
  const lastMiniIpcSentAtRef = useRef<number>(0);
  const lastMiniSignatureRef = useRef<string>("");

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const keepaliveAudioRef = useRef<HTMLAudioElement | null>(null);
  const keepaliveUrlRef = useRef<string | null>(null);
  const ytMonitorRef = useRef<YouTubePlayerHandle | null>(null);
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
  const activeTrackEngineRef = useRef<"audio" | "youtube">("audio");
  const activeYoutubeCandidateIdxRef = useRef<number>(0);
  const ytLiveVolumeRef = useRef<number>(1);
  const ytLoudnessTrimRef = useRef<number>(YOUTUBE_NOMINAL_VOLUME);
  const ytLastUiSyncRef = useRef<number>(0);
  const trackPlayTokenRef = useRef<number>(0);
  const youtubeFallbackSearchedRef = useRef<Set<string>>(new Set());
  const youtubeDesktopWatchTriedRef = useRef<Set<string>>(new Set());
  const youtubeLookupInFlightRef = useRef<Map<string, Promise<string | null>>>(
    new Map(),
  );
  const breakKindRef = useRef<BreakKind>(breakKind);
  const showNameRef = useRef<string>(showName);
  const modeRef = useRef<BanterMode>(banterMode);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const intendedPlayingRef = useRef<boolean>(false);
  const fadeEnabledRef = useRef<boolean>(fadeEnabled);
  const sfxEnabledRef = useRef<boolean>(sfxEnabled);
  const autoDjEnabledRef = useRef<boolean>(autoDjEnabled);
  const autoDjInFlightRef = useRef<Promise<number> | null>(null);
  const loopEnabledRef = useRef<boolean>(loopEnabled);
  const isMutedRef = useRef<boolean>(isMuted);
  const sleepFadeMultiplierRef = useRef<number>(1);
  const isRecordingMixRef = useRef<boolean>(isRecordingMix);
  const recordedSegmentsRef = useRef<RecordedMixSegment[]>(recordedSegments);
  const activeRecordedIdRef = useRef<string | null>(null);
  const isSkippingFadeRef = useRef<boolean>(false);
  const skipRafRef = useRef<number | null>(null);
  const volumeRafRef = useRef<number | null>(null);
  const ytRecoveryTimerRef = useRef<number | null>(null);
  const ytResumeAttemptRef = useRef<number>(0);
  const audioRecoveryTimerRef = useRef<number | null>(null);
  const prefetchTimerRef = useRef<number | null>(null);
  const pauseTimerRef = useRef<number | null>(null);
  const pauseResolveRef = useRef<((completed: boolean) => void) | null>(null);
  const speechTimerRef = useRef<number | null>(null);
  const speechPausedRef = useRef<boolean>(false);
  const speechRunIdRef = useRef<number>(0);
  const sessionIdRef = useRef<number>(0);
  const breakRoundNonceRef = useRef<number>(1);
  const broadcastSessionSeedRef = useRef<string>(
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
  );
  const playedTrackHistoryRef = useRef<Array<{ title: string; artist: string }>>(
    [],
  );
  const breakCacheRef = useRef<Map<string, Promise<CachedBreak | null>>>(
    new Map(),
  );
  const recentBreaksRef = useRef<string[]>([]);
  const objectUrlsRef = useRef<string[]>([]);
  const armedBridgeRef = useRef<TransitionBridgeContext | null>(armedBridge);
  const callInQueueRef = useRef<CallInNote[]>(callInQueue);
  const callInStageRef = useRef<"idle" | "caller-audio" | "host-reply">("idle");
  const pendingCallInBreakRef = useRef<{
    breakData: CachedBreak;
    playableIndex: number;
    activeSession: number;
  } | null>(null);
  const cassetteFlipTimerRef = useRef<number | null>(null);
  const roomWsRef = useRef<WebSocket | null>(null);
  const selectedPressingsRef = useRef<Record<string, PressingVariant>>(selectedPressings);
  const jCardLinerNoteRef = useRef<string>(jCardLinerNote);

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
  autoDjEnabledRef.current = autoDjEnabled;
  loopEnabledRef.current = loopEnabled;
  isMutedRef.current = isMuted;
  isRecordingMixRef.current = isRecordingMix;
  armedBridgeRef.current = armedBridge;
  callInQueueRef.current = callInQueue;
  selectedPressingsRef.current = selectedPressings;
  jCardLinerNoteRef.current = jCardLinerNote;

  const [hostA, hostB] = hosts;

  const cancelSkipFade = useCallback(() => {
    if (skipRafRef.current !== null) {
      window.clearInterval(skipRafRef.current);
      skipRafRef.current = null;
    }
    isSkippingFadeRef.current = false;
  }, []);

  const clearPlaybackRecoveryTimers = useCallback(() => {
    if (ytRecoveryTimerRef.current !== null) {
      window.clearTimeout(ytRecoveryTimerRef.current);
      ytRecoveryTimerRef.current = null;
    }
    if (audioRecoveryTimerRef.current !== null) {
      window.clearTimeout(audioRecoveryTimerRef.current);
      audioRecoveryTimerRef.current = null;
    }
    ytResumeAttemptRef.current = 0;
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
    pinActivePlaybackUrl(null);
    clearTrackLoudnessCache();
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
    fetchDesktopDownloadInfo()
      .then((data) => {
        if (cancelled || !data?.available || !data.url) return;
        setExeDownload({
          url: data.url,
          filename: data.filename || "POP-Studio-Setup.exe",
          sizeBytes: data.sizeBytes,
        });
      })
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
      clearPlaybackRecoveryTimers();
      cancelPrefetchTimer();
      cancelCommentaryPause();
      cancelBrowserSpeech();
      if (volumeRafRef.current !== null) {
        window.clearInterval(volumeRafRef.current);
      }
      if (keepaliveUrlRef.current) {
        URL.revokeObjectURL(keepaliveUrlRef.current);
        keepaliveUrlRef.current = null;
      }
      revokeAllObjectUrls();
    };
  }, [
    cancelBrowserSpeech,
    cancelCommentaryPause,
    cancelPrefetchTimer,
    cancelSkipFade,
    clearPlaybackRecoveryTimers,
    revokeAllObjectUrls,
  ]);

  // Keep a silent top-level <audio> stream active during broadcast so browsers do not throttle timers or suspend YouTube/audio on tab switch
  useEffect(() => {
    const keepalive = keepaliveAudioRef.current;
    if (!keepalive) return;

    if (isPlaying && phase !== "idle") {
      if (!keepaliveUrlRef.current) {
        keepaliveUrlRef.current = createSilentKeepaliveWavUrl();
      }
      if (keepalive.src !== keepaliveUrlRef.current) {
        keepalive.src = keepaliveUrlRef.current;
      }
      keepalive.volume = 0.005;
      if (keepalive.paused) {
        void keepalive.play().catch(() => {});
      }
    } else if (!keepalive.paused) {
      keepalive.pause();
    }
  }, [isPlaying, phase]);

  // Interval-driven volume envelope & time polling (runs reliably even when tab is backgrounded, unlike requestAnimationFrame)
  useEffect(() => {
    if (volumeRafRef.current !== null) {
      window.clearInterval(volumeRafRef.current);
      volumeRafRef.current = null;
    }

    const tickVolume = () => {
      const nowMs = performance.now();
      const isTabHidden =
        typeof document !== "undefined" && Boolean(document.hidden);
      const s = studioSettingsRef.current;
      const masterMul =
        (isMutedRef.current ? 0 : 1) * sleepFadeMultiplierRef.current;

      if (phaseRef.current !== "playing-track") {
        if (!isSkippingFadeRef.current && audioRef.current) {
          audioRef.current.volume = Math.max(
            0,
            Math.min(1, s.voiceVolume * masterMul),
          );
        }
        setFadeStage(null);
        return;
      }

      if (activeTrackEngineRef.current === "youtube") {
        const yt = ytMonitorRef.current;
        const t = yt?.getCurrentTime() ?? 0;
        const d = yt?.getDuration() ?? 0;
        const ytNominalMax = Math.max(
          0.1,
          Math.min(1, s.musicVolume * ytLoudnessTrimRef.current),
        );

        if (!isSkippingFadeRef.current) {
          let targetVolume = ytNominalMax * masterMul;
          if (!fadeEnabledRef.current) {
            setFadeStage(null);
          } else {
            const fadeSec = Math.max(1, Math.min(6, s.fadeSeconds));
            // Do not stall fade-in at quiet volume when tab is backgrounded
            const fadeIn = isTabHidden
              ? 1
              : t < fadeSec
                ? easeCosine(t / fadeSec)
                : 1;
            const fadeOut =
              d > fadeSec * 2 && d - t <= fadeSec
                ? easeCosine(Math.max(0, d - t) / fadeSec)
                : 1;
            const minAudibleFloor =
              !isMutedRef.current && masterMul > 0
                ? Math.min(0.03, ytNominalMax * masterMul)
                : 0;
            targetVolume = Math.max(
              minAudibleFloor,
              Math.min(1, Math.min(fadeIn, fadeOut) * ytNominalMax * masterMul),
            );
            if (fadeOut < 0.98) {
              setFadeStage("out");
            } else if (fadeIn < 0.98) {
              setFadeStage("in");
            } else {
              setFadeStage(null);
            }
          }

          if (Math.abs(targetVolume - ytLiveVolumeRef.current) >= 0.008) {
            yt?.setVolume(targetVolume);
            ytLiveVolumeRef.current = targetVolume;
          }
        }

        if (isTabHidden || nowMs - ytLastUiSyncRef.current >= 180) {
          ytLastUiSyncRef.current = nowMs;
          setCurrentTime(t);
          if (d > 0) setDuration(d);
          setYtLiveVolume(ytLiveVolumeRef.current);
        }
        return;
      }

      const audio = audioRef.current;
      if (!audio) return;

      if (!isSkippingFadeRef.current) {
        if (!fadeEnabledRef.current) {
          audio.volume = Math.max(0, Math.min(1, s.musicVolume * masterMul));
          setFadeStage(null);
        } else {
          const t = audio.currentTime;
          const d = Number.isFinite(audio.duration) ? audio.duration : 0;
          const fadeSec = Math.max(1, Math.min(6, s.fadeSeconds));

          const fadeIn = isTabHidden
            ? 1
            : t < fadeSec
              ? easeCosine(t / fadeSec)
              : 1;
          const fadeOut =
            d > fadeSec * 2 && d - t <= fadeSec
              ? easeCosine(Math.max(0, d - t) / fadeSec)
              : 1;

          const targetVolume = Math.max(
            0,
            Math.min(1, Math.min(fadeIn, fadeOut) * s.musicVolume * masterMul),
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
    };

    const masterMul =
      (isMutedRef.current ? 0 : 1) * sleepFadeMultiplierRef.current;
    if (isPlaying && phase === "playing-track") {
      tickVolume();
      volumeRafRef.current = window.setInterval(tickVolume, 100);
    } else if (phase === "playing-break" && audioRef.current) {
      audioRef.current.volume = Math.max(
        0,
        Math.min(1, studioSettingsRef.current.voiceVolume * masterMul),
      );
      setFadeStage(null);
    } else if (!fadeEnabled || isMuted) {
      const targetMusicVol = Math.max(
        0,
        Math.min(1, studioSettingsRef.current.musicVolume * masterMul),
      );
      if (activeTrackEngineRef.current === "youtube") {
        const scaledYtVol = Math.max(
          0,
          Math.min(1, targetMusicVol * ytLoudnessTrimRef.current),
        );
        ytMonitorRef.current?.setVolume(scaledYtVol);
        ytLiveVolumeRef.current = scaledYtVol;
        setYtLiveVolume(scaledYtVol);
      } else if (audioRef.current) {
        audioRef.current.volume = targetMusicVol;
      }
      setFadeStage(null);
    }

    return () => {
      if (volumeRafRef.current !== null) {
        window.clearInterval(volumeRafRef.current);
        volumeRafRef.current = null;
      }
    };
  }, [
    isPlaying,
    phase,
    activeTrackEngine,
    fadeEnabled,
    isMuted,
    studioSettings.fadeSeconds,
    studioSettings.musicVolume,
    studioSettings.voiceVolume,
  ]);

  // Recover playback immediately if the browser tries to pause or mute audio/YouTube on tab switch
  useEffect(() => {
    if (typeof document === "undefined") return;
    let checkTimerA: number | null = null;
    let checkTimerB: number | null = null;

    const clearChecks = () => {
      if (checkTimerA !== null) {
        window.clearTimeout(checkTimerA);
        checkTimerA = null;
      }
      if (checkTimerB !== null) {
        window.clearTimeout(checkTimerB);
        checkTimerB = null;
      }
    };

    const verifyBackgroundPlayback = () => {
      if (!intendedPlayingRef.current || isSkippingFadeRef.current) return;
      const keepalive = keepaliveAudioRef.current;
      if (keepalive && keepalive.paused && keepaliveUrlRef.current) {
        void keepalive.play().catch(() => {});
      }

      if (
        phaseRef.current === "playing-track" &&
        activeTrackEngineRef.current === "youtube"
      ) {
        const yt = ytMonitorRef.current;
        if (!yt) return;
        const state = yt.getPlayerState();
        if (state !== 1 && state !== 3) {
          yt.play();
        }
        return;
      }

      const audio = audioRef.current;
      if (
        audio &&
        audio.paused &&
        !audio.ended &&
        audio.src &&
        ((phaseRef.current === "playing-track" &&
          activeTrackEngineRef.current === "audio") ||
          phaseRef.current === "playing-break")
      ) {
        void audio.play().catch(() => {});
      }
    };

    const onVisibilityChange = () => {
      clearChecks();
      if (document.hidden) {
        if (!intendedPlayingRef.current) return;
        verifyBackgroundPlayback();
        checkTimerA = window.setTimeout(verifyBackgroundPlayback, 250);
        checkTimerB = window.setTimeout(verifyBackgroundPlayback, 1100);
      } else {
        if (
          phaseRef.current === "playing-track" &&
          activeTrackEngineRef.current === "youtube"
        ) {
          const t = ytMonitorRef.current?.getCurrentTime() ?? 0;
          const d = ytMonitorRef.current?.getDuration() ?? 0;
          setCurrentTime(t);
          if (d > 0) setDuration(d);
        } else if (audioRef.current && audioRef.current.src) {
          setCurrentTime(audioRef.current.currentTime);
          if (Number.isFinite(audioRef.current.duration)) {
            setDuration(audioRef.current.duration);
          }
        }
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      clearChecks();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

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
      const useYoutube = studioSettingsRef.current.youtubeFullSongs;
      for (let i = startIndex; i < list.length; i++) {
        if (canPlayTrack(list[i], useYoutube)) {
          return i;
        }
      }
      return -1;
    },
    [],
  );

  const resolveYoutubeForTrack = useCallback(
    async (track: Track): Promise<string | null> => {
      if (track.isLocalFile) return null;
      if (track.youtubeId) return track.youtubeId;
      const inflight = youtubeLookupInFlightRef.current.get(track.id);
      if (inflight) return inflight;

      const promise = (async () => {
        try {
          const data = await lookupYoutubeMatchSmart(track.title, track.artist);
          if (!data) return null;
          const videoId = data.videoId ?? null;
          if (videoId) {
            const candidates =
              Array.isArray(data.candidates) && data.candidates.length > 0
                ? data.candidates
                : [videoId];
            setTracks((prev) => {
              const updated = prev.map((t) =>
                t.id === track.id
                  ? { ...t, youtubeId: videoId, youtubeCandidates: candidates }
                  : t,
              );
              tracksRef.current = updated;
              return updated;
            });
            originalTracksRef.current = originalTracksRef.current.map((t) =>
              t.id === track.id
                ? { ...t, youtubeId: videoId, youtubeCandidates: candidates }
                : t,
            );
          }
          return videoId;
        } catch {
          return null;
        } finally {
          youtubeLookupInFlightRef.current.delete(track.id);
        }
      })();

      youtubeLookupInFlightRef.current.set(track.id, promise);
      return promise;
    },
    [],
  );

  // Lazily enrich remaining tracks (>12) with YouTube IDs in background on Arrange/Booth
  useEffect(() => {
    if (
      (studioView !== "arrange" && studioView !== "booth") ||
      !studioSettings.youtubeFullSongs
    ) {
      return;
    }
    const missing = tracks.filter(
      (t) => !t.isLocalFile && !t.youtubeId && t.title.trim().length > 0,
    );
    if (missing.length === 0) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        for (let i = 0; i < missing.length; i += 4) {
          if (cancelled) return;
          await Promise.all(
            missing.slice(i, i + 4).map((t) => resolveYoutubeForTrack(t)),
          );
        }
      })();
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [studioView, studioSettings.youtubeFullSongs, tracks, resolveYoutubeForTrack]);

  const getOrPrefetchBreak = useCallback(
    (
      _sessionId: number,
      targetIndex: number,
      prevTrack: Track | null,
      nextTrack: Track | null,
      deepDive: boolean,
      kind: BreakKind = nextTrack === null ? "outro" : prevTrack === null ? "intro" : "break",
      options?: {
        callInNote?: CallInNote | null;
        clockContext?: ClockWeatherContext | null;
      },
    ): Promise<CachedBreak | null> => {
      const showLabel = showNameRef.current;
      const trackCount = tracksRef.current.length;
      const activeHosts = hostsRef.current;
      const activeSettings = studioSettingsRef.current;
      const hostSig = getHostSignature(activeHosts, activeSettings);
      const activeBridge = armedBridgeRef.current;
      const matchedBridge =
        kind === "break" &&
        activeBridge &&
        prevTrack &&
        nextTrack &&
        activeBridge.fromTrackId === prevTrack.id &&
        activeBridge.toTrackId === nextTrack.id
          ? activeBridge
          : null;
      const bridgeSig = matchedBridge
        ? `${matchedBridge.mode}:${matchedBridge.fromTrackId}->${matchedBridge.toTrackId}`
        : "";
      const hasCallIn = Boolean(options?.callInNote);
      const skipCache = hasCallIn;
      const cacheKey = `${hostSig}|${kind}:${showLabel}:${prevTrack?.id ?? "start"}->${nextTrack?.id ?? "end"}:${nextTrack?.requestNote ?? ""}:${bridgeSig}:${deepDive ? "deep" : "std"}`;
      if (!skipCache) {
        const existing = breakCacheRef.current.get(cacheKey);
        if (existing) {
          return existing;
        }
      }

      const upcomingTrack =
        targetIndex >= 0 && targetIndex + 1 < tracksRef.current.length
          ? tracksRef.current[targetIndex + 1] ?? null
          : null;
      const earlierTracks = playedTrackHistoryRef.current
        .filter(
          (item) =>
            item.title !== prevTrack?.title && item.title !== nextTrack?.title,
        )
        .slice(-5);

      const promise = (async (): Promise<CachedBreak | null> => {
        try {
          const clockCtx =
            options?.clockContext ??
            (await fetchClockWeatherContext().catch(() => null));

          const data = await generateBreakSmart({
            prev: prevTrack,
            next: nextTrack,
            upcomingTrack,
            recentBreaks: recentBreaksRef.current.slice(-6),
            earlierTracks,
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
            nonce: `${broadcastSessionSeedRef.current}-r-${breakRoundNonceRef.current}`,
            broadcastSeed: broadcastSessionSeedRef.current,
            bridgeContext: matchedBridge,
            callInNote: options?.callInNote
              ? {
                  callerName: options.callInNote.callerName,
                  transcript: options.callInNote.transcript,
                }
              : null,
            clockContext: clockCtx,
            isStationId: kind === "station-id",
          });

          if (!data || !Array.isArray(data.turns) || data.turns.length === 0) {
            if (!skipCache) breakCacheRef.current.delete(cacheKey);
            return null;
          }

          const summary = data.turns
            .map((t) => `${t.host}: ${t.text}`)
            .join(" ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 320);
          if (summary && recentBreaksRef.current[recentBreaksRef.current.length - 1] !== summary) {
            recentBreaksRef.current = [...recentBreaksRef.current.slice(-5), summary];
          }

          let audioUrl: string | null = null;
          if (data.audio && data.mimeType) {
            audioUrl = await masterVoiceAudioToBlobUrl(data.audio, data.mimeType);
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
          if (!skipCache) breakCacheRef.current.delete(cacheKey);
          return null;
        }
      })();

      if (!skipCache) {
        breakCacheRef.current.set(cacheKey, promise);
      }
      return promise;
    },
    [],
  );

  const fetchMoreAutoDjTracks = useCallback(async (): Promise<number> => {
    if (autoDjInFlightRef.current) {
      return autoDjInFlightRef.current;
    }
    const list = tracksRef.current;
    if (list.length === 0) return -1;

    const activeSession = sessionIdRef.current;
    const promise = (async (): Promise<number> => {
      setIsFetchingAutoDj(true);
      try {
        const incoming = await fetchAutoDjSmart({
          recentTracks: list.slice(-16).map((t) => ({
            title: t.title,
            artist: t.artist,
            genre: t.genre,
            year: t.year,
          })),
          stationName: showNameRef.current,
          customVibe: studioSettingsRef.current.customVibePrompt,
          count: 4,
        });
        if (incoming.length === 0 || sessionIdRef.current !== activeSession) {
          return -1;
        }

        const existingKeys = new Set(
          tracksRef.current.map(
            (t) => `${t.title.toLowerCase()}::${t.artist.toLowerCase()}`,
          ),
        );
        const filtered = incoming.filter(
          (t) =>
            !existingKeys.has(`${t.title.toLowerCase()}::${t.artist.toLowerCase()}`),
        );
        if (filtered.length === 0) return -1;

        const insertStartIdx = tracksRef.current.length;
        const nextList = [...tracksRef.current, ...filtered];
        tracksRef.current = nextList;
        setTracks(nextList);
        return insertStartIdx;
      } catch {
        return -1;
      } finally {
        autoDjInFlightRef.current = null;
        setIsFetchingAutoDj(false);
      }
    })();

    autoDjInFlightRef.current = promise;
    return promise;
  }, []);

  const schedulePrefetchUpcomingBreak = useCallback(
    (currentIdx: number, sessionId: number) => {
      cancelPrefetchTimer();
      const list = tracksRef.current;
      const nextIdx = findNextPlayableIndex(currentIdx + 1, list);
      const hostSig = getHostSignature(hostsRef.current, studioSettingsRef.current);

      if (nextIdx === -1) {
        if (autoDjEnabledRef.current) {
          void fetchMoreAutoDjTracks();
          return;
        }
        if (loopEnabledRef.current) {
          if (modeRef.current === "chill") return;
          const wrapIdx = findNextPlayableIndex(0, list);
          if (wrapIdx !== -1 && shouldPlayBanter(wrapIdx, modeRef.current, list)) {
            const prevTrack = list[currentIdx] ?? null;
            const nextTrack = list[wrapIdx];
            if (nextTrack) {
              prefetchTimerRef.current = window.setTimeout(() => {
                prefetchTimerRef.current = null;
                if (
                  sessionIdRef.current === sessionId &&
                  phaseRef.current === "playing-track"
                ) {
                  void getOrPrefetchBreak(
                    sessionId,
                    wrapIdx,
                    prevTrack,
                    nextTrack,
                    false,
                    "break",
                  );
                }
              }, 1_500);
            }
          }
          return;
        }

        if (modeRef.current === "chill") return;
        const lastTrack = list[currentIdx] ?? null;
        if (!lastTrack) return;

        const cacheKey = `${hostSig}|outro:${showNameRef.current}:${lastTrack.id}->end::std`;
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

      const prevTrack = list[currentIdx] ?? null;
      const nextTrack = list[nextIdx];
      if (!nextTrack) return;

      const activeBridge = armedBridgeRef.current;
      const matchedBridge =
        activeBridge &&
        prevTrack &&
        activeBridge.fromTrackId === prevTrack.id &&
        activeBridge.toTrackId === nextTrack.id
          ? activeBridge
          : null;

      if (!shouldPlayBanter(nextIdx, modeRef.current, list) && !matchedBridge) {
        return;
      }

      const upcomingKind: BreakKind =
        !matchedBridge && shouldUseStationId(nextIdx, modeRef.current, list)
          ? "station-id"
          : "break";
      const deepDive =
        upcomingKind === "station-id"
          ? false
          : shouldUseDeepDive(nextIdx, modeRef.current, list);
      const bridgeSig = matchedBridge
        ? `${matchedBridge.mode}:${matchedBridge.fromTrackId}->${matchedBridge.toTrackId}`
        : "";
      const cacheKey = `${hostSig}|${upcomingKind}:${showNameRef.current}:${prevTrack?.id ?? "start"}->${nextTrack.id}:${nextTrack.requestNote ?? ""}:${bridgeSig}:${deepDive ? "deep" : "std"}`;
      if (breakCacheRef.current.has(cacheKey)) {
        return;
      }

      // Prefetch upcoming track audio loudness + break 1.5s into playback so transitions are instant & leveled
      prefetchTimerRef.current = window.setTimeout(() => {
        prefetchTimerRef.current = null;
        if (
          sessionIdRef.current === sessionId &&
          phaseRef.current === "playing-track"
        ) {
          prefetchTrackLoudness(nextTrack);
          void getOrPrefetchBreak(
            sessionId,
            nextIdx,
            prevTrack,
            nextTrack,
            deepDive,
            upcomingKind,
          );
        }
      }, 1_500);
    },
    [
      cancelPrefetchTimer,
      fetchMoreAutoDjTracks,
      findNextPlayableIndex,
      getOrPrefetchBreak,
    ],
  );

  // Pre-warm opening Show Intro and first track loudness while user views/arranges the crate
  const firstPlayableTrack = useMemo(
    () =>
      tracks.find((t) => canPlayTrack(t, studioSettings.youtubeFullSongs)) ??
      null,
    [tracks, studioSettings.youtubeFullSongs],
  );
  const firstPlayableIndex = useMemo(
    () =>
      tracks.findIndex((t) => canPlayTrack(t, studioSettings.youtubeFullSongs)),
    [tracks, studioSettings.youtubeFullSongs],
  );

  useEffect(() => {
    if (studioView !== "arrange" || !firstPlayableTrack) {
      return;
    }
    prefetchTrackLoudness(firstPlayableTrack);
    if (banterMode === "chill" || firstPlayableIndex < 0) {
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

  const playAudioPreviewOnElement = useCallback(
    async (playableIndex: number, track: Track) => {
      const audio = audioRef.current;
      if (!audio || !track.preview) return;

      const myPlayToken = (trackPlayTokenRef.current += 1);
      const activeSession = sessionIdRef.current;

      ytMonitorRef.current?.stop();
      activeTrackEngineRef.current = "audio";
      setActiveTrackEngine("audio");
      setActiveYoutubeId(null);

      setCurrentIndex(playableIndex);
      indexRef.current = playableIndex;
      setPhase("playing-track");
      phaseRef.current = "playing-track";
      setCurrentTime(0);
      setDuration(0);

      const bus = ensureBroadcastAudioBus(audio);
      bus?.resume();

      let prepared = getCachedTrackAudio(track);
      if (!prepared) {
        const analysisPromise = analyzeAndPrepareTrackAudio(track);
        const raced = await Promise.race([
          analysisPromise,
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 650)),
        ]);
        if (
          trackPlayTokenRef.current !== myPlayToken ||
          sessionIdRef.current !== activeSession
        ) {
          return;
        }
        prepared = raced;
        if (!prepared) {
          void analysisPromise.then((late) => {
            if (
              late &&
              trackPlayTokenRef.current === myPlayToken &&
              sessionIdRef.current === activeSession &&
              phaseRef.current === "playing-track" &&
              activeTrackEngineRef.current === "audio"
            ) {
              ensureBroadcastAudioBus(audioRef.current)?.setMode("music", late.gain);
            }
          });
        }
      }

      const playbackUrl =
        prepared?.playbackUrl ??
        (track.isLocalFile ? track.preview : resolveExportFetchUrl(track.preview));
      const trackGain = prepared?.gain ?? 1.0;
      pinActivePlaybackUrl(playbackUrl);
      bus?.setMode("music", trackGain);

      const isTabHidden =
        typeof document !== "undefined" && Boolean(document.hidden);
      const shouldFadeIn = fadeEnabledRef.current && !isTabHidden;
      audio.volume = isMutedRef.current
        ? 0
        : shouldFadeIn
          ? 0
          : studioSettingsRef.current.musicVolume;
      audio.playbackRate = 1;
      setFadeStage(shouldFadeIn ? "in" : null);
      audio.src = playbackUrl;
      audio.load();

      const useNeedleSfx =
        sfxEnabledRef.current && studioSettingsRef.current.sfxNeedleEnabled;

      try {
        intendedPlayingRef.current = true;
        await audio.play();
        if (
          trackPlayTokenRef.current !== myPlayToken ||
          sessionIdRef.current !== activeSession
        ) {
          return;
        }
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
        intendedPlayingRef.current = false;
        setIsPlaying(false);
        isPlayingRef.current = false;
      }
    },
    [appendRecordedSegment],
  );

  const playTrackAudio = useCallback(
    async (targetIndex: number) => {
      trackPlayTokenRef.current += 1;
      finalizeActiveRecordedSegment(false);
      cancelSkipFade();
      cancelCommentaryPause();
      cancelBrowserSpeech();
      cancelPrefetchTimer();

      const list = tracksRef.current;
      const playableIndex = findNextPlayableIndex(targetIndex, list);
      if (playableIndex === -1) {
        ytMonitorRef.current?.stop();
        activeTrackEngineRef.current = "audio";
        setActiveTrackEngine("audio");
        setActiveYoutubeId(null);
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
      const activeSession = sessionIdRef.current;
      playedTrackHistoryRef.current = [
        ...playedTrackHistoryRef.current.filter(
          (item) =>
            !(item.title === track.title && item.artist === track.artist),
        ),
        { title: track.title, artist: track.artist },
      ].slice(-8);
      setNotice(null);

      let resolvedYoutubeId =
        !track.isLocalFile && studioSettingsRef.current.youtubeFullSongs
          ? track.youtubeId ?? null
          : null;

      if (
        !track.isLocalFile &&
        studioSettingsRef.current.youtubeFullSongs &&
        !resolvedYoutubeId
      ) {
        resolvedYoutubeId = await resolveYoutubeForTrack(track);
        if (sessionIdRef.current !== activeSession) return;
      }

      if (
        !track.isLocalFile &&
        studioSettingsRef.current.youtubeFullSongs &&
        resolvedYoutubeId &&
        ytMonitorRef.current
      ) {
        if (audioRef.current) {
          audioRef.current.pause();
          audioRef.current.removeAttribute("src");
        }
        activeTrackEngineRef.current = "youtube";
        setActiveTrackEngine("youtube");
        activeYoutubeCandidateIdxRef.current = 0;
        setActiveYoutubeId(resolvedYoutubeId);

        setCurrentIndex(playableIndex);
        indexRef.current = playableIndex;
        setPhase("playing-track");
        phaseRef.current = "playing-track";
        setCurrentTime(0);
        setDuration(0);

        const cachedLoudness = getCachedTrackAudio(track);
        const initialYtTrim = computeYoutubeVolumeTrim(
          cachedLoudness?.rmsDb ?? null,
          ytMonitorRef.current.isDesktopWatch?.() ?? false,
        );
        ytLoudnessTrimRef.current = initialYtTrim;
        if (!cachedLoudness && track.preview) {
          void analyzeAndPrepareTrackAudio(track).then((prepared) => {
            if (
              prepared &&
              sessionIdRef.current === activeSession &&
              tracksRef.current[indexRef.current]?.id === track.id &&
              phaseRef.current === "playing-track" &&
              activeTrackEngineRef.current === "youtube"
            ) {
              ytLoudnessTrimRef.current = computeYoutubeVolumeTrim(
                prepared.rmsDb,
                ytMonitorRef.current?.isDesktopWatch?.() ?? false,
              );
            }
          });
        }

        const isTabHidden =
          typeof document !== "undefined" && Boolean(document.hidden);
        const shouldFadeIn = fadeEnabledRef.current && !isTabHidden;
        const maxYtVol = Math.max(
          0.1,
          Math.min(1, studioSettingsRef.current.musicVolume * initialYtTrim),
        );
        // Start YouTube above 0 when not muted so Chromium never classifies it as a muted background video
        const initVol = isMutedRef.current
          ? 0
          : shouldFadeIn
            ? Math.min(0.04, maxYtVol)
            : maxYtVol;
        ytLiveVolumeRef.current = initVol;
        setYtLiveVolume(initVol);
        setFadeStage(shouldFadeIn ? "in" : null);

        const useNeedleSfx =
          sfxEnabledRef.current && studioSettingsRef.current.sfxNeedleEnabled;
        if (useNeedleSfx) vinylSfx.playNeedleDrop();

        clearPlaybackRecoveryTimers();
        intendedPlayingRef.current = true;
        youtubeFallbackSearchedRef.current.delete(track.id);
        youtubeDesktopWatchTriedRef.current.delete(track.id);
        ytMonitorRef.current.loadAndPlay(resolvedYoutubeId, initVol);
        setIsPlaying(true);
        isPlayingRef.current = true;
        if (
          autoDjEnabledRef.current &&
          tracksRef.current.length - 1 - playableIndex <= 1
        ) {
          void fetchMoreAutoDjTracks();
        }
        schedulePrefetchUpcomingBreak(playableIndex, sessionIdRef.current);
        return;
      }

      await playAudioPreviewOnElement(playableIndex, track);
      if (
        autoDjEnabledRef.current &&
        tracksRef.current.length - 1 - playableIndex <= 1
      ) {
        void fetchMoreAutoDjTracks();
      }
      schedulePrefetchUpcomingBreak(playableIndex, sessionIdRef.current);
    },
    [
      cancelBrowserSpeech,
      cancelCommentaryPause,
      cancelPrefetchTimer,
      cancelSkipFade,
      fetchMoreAutoDjTracks,
      finalizeActiveRecordedSegment,
      findNextPlayableIndex,
      playAudioPreviewOnElement,
      resolveYoutubeForTrack,
      schedulePrefetchUpcomingBreak,
    ],
  );

  const completeBroadcastCleanly = useCallback(
    async (sessionId: number, playStinger = true) => {
      finalizeActiveRecordedSegment(false);
      ytMonitorRef.current?.stop();
      activeTrackEngineRef.current = "audio";
      setActiveTrackEngine("audio");
      setActiveYoutubeId(null);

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
      intendedPlayingRef.current = false;
      clearPlaybackRecoveryTimers();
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
      callInStageRef.current = "idle";
      pendingCallInBreakRef.current = null;
      setActiveCallIn(null);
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

      // On Web/Desktop, still speak with default OS voice if getVoices() hasn't populated yet
      const canSpeak =
        speechSupported && (hasEnglishVoice || voices.length === 0);
      if (speechSupported && voices.length > 0 && !hasEnglishVoice) {
        setTtsNotice((prev) =>
          prev
            ? prev.includes("English")
              ? prev
              : `${prev} Showing live host captions.`
            : "Studio & neural audio unavailable—showing live host captions.",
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

        const cleanSpoken = (turn.speechText || turn.text)
          .replace(/<(?:laugh|chuckle)>/gi, "Haha, ")
          .replace(/<[^>]+>/g, "")
          .replace(/\|([^|]+)\|/g, "$1")
          .replace(/\s+/g, " ")
          .trim();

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
              const utterance = new SpeechSynthesisUtterance(cleanSpoken || turn.text);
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
        intendedPlayingRef.current = false;
        clearPlaybackRecoveryTimers();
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
      intendedPlayingRef.current = true;

      const nextTrack = list[playableIndex];
      const activeSession = sessionIdRef.current;

      setCurrentIndex(playableIndex);
      indexRef.current = playableIndex;
      setCurrentTime(0);
      setDuration(0);
      setNotice(null);
      setShowCompleted(false);

      const isShowOpening = prevTrack === null;
      const activeBridge = armedBridgeRef.current;
      const isArmedBridgeHere = Boolean(
        !isShowOpening &&
          activeBridge &&
          prevTrack &&
          activeBridge.fromTrackId === prevTrack.id &&
          activeBridge.toTrackId === nextTrack.id,
      );

      const matchedCallIn = !isShowOpening
        ? callInQueueRef.current.find(
            (n) =>
              !n.aired &&
              (n.targetTrackId === nextTrack.id || n.targetTrackId === "NEXT"),
          ) ?? null
        : null;

      const isStationIdHere =
        allowBanter &&
        !isShowOpening &&
        !isArmedBridgeHere &&
        !matchedCallIn &&
        shouldUseStationId(playableIndex, modeRef.current, list);
      const desiredKind: BreakKind = isShowOpening
        ? "intro"
        : isStationIdHere
          ? "station-id"
          : "break";

      if (
        (allowBanter &&
          (shouldPlayBanter(playableIndex, modeRef.current, list) ||
            isArmedBridgeHere)) ||
        Boolean(matchedCallIn)
      ) {
        ytMonitorRef.current?.stop();
        activeTrackEngineRef.current = "audio";
        setActiveTrackEngine("audio");
        setActiveYoutubeId(null);

        const transitionStart = performance.now();
        const audio = audioRef.current;
        if (audio) {
          audio.pause();
          // Prime HTMLAudioElement synchronously during user gesture so async break fetch won't lose autoplay permission
          if (!audio.getAttribute("src")) {
            try {
              audio.volume = 0;
              audio.src = SILENT_AUDIO_PRIME_URI;
              const p = audio.play();
              if (p && typeof p.then === "function") {
                void p.then(() => {
                  if (phaseRef.current === "loading-break") {
                    audio.pause();
                  }
                }).catch(() => {
                  // Ignore priming errors
                });
              }
            } catch {
              // Ignore priming errors
            }
          }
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

        if (matchedCallIn) {
          const updatedCallIns = callInQueueRef.current.map((n) =>
            n.id === matchedCallIn.id ? { ...n, aired: true } : n,
          );
          callInQueueRef.current = updatedCallIns;
          setCallInQueue(updatedCallIns);
        }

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

        const deepDive =
          desiredKind === "station-id"
            ? false
            : shouldUseDeepDive(playableIndex, modeRef.current, list);
        const breakData = await getOrPrefetchBreak(
          activeSession,
          playableIndex,
          prevTrack,
          nextTrack,
          deepDive,
          desiredKind,
          matchedCallIn ? { callInNote: matchedCallIn } : undefined,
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
          if (isArmedBridgeHere) {
            armedBridgeRef.current = null;
            setArmedBridge(null);
          }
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

          // If a Call-In note was queued, air the listener's voice note clip FIRST before host reply!
          if (matchedCallIn?.audioDataUrl && audioRef.current) {
            callInStageRef.current = "caller-audio";
            pendingCallInBreakRef.current = {
              breakData,
              playableIndex,
              activeSession,
            };
            setActiveCallIn(matchedCallIn);
            setSpeechTurnIndex(null);
            const bus = ensureBroadcastAudioBus(audioRef.current);
            bus?.resume();
            bus?.setMode("voice", 1.0);
            audioRef.current.pause();
            audioRef.current.volume = studioSettingsRef.current.voiceVolume;
            audioRef.current.playbackRate = 1;
            audioRef.current.src = matchedCallIn.audioDataUrl;
            audioRef.current.load();

            try {
              await audioRef.current.play();
              if (sessionIdRef.current !== activeSession) return;
              setIsPlaying(true);
              isPlayingRef.current = true;
              return;
            } catch {
              // If caller audio couldn't play, fall straight through to host reply
              callInStageRef.current = "host-reply";
              pendingCallInBreakRef.current = null;
            }
          }

          if (breakData.audioUrl && audioRef.current) {
            const activeDuo = hostsRef.current;
            const isSolo = studioSettingsRef.current.hostFormat === "solo";
            setSpeechTurnIndex(null);
            const bus = ensureBroadcastAudioBus(audioRef.current);
            bus?.resume();
            bus?.setMode("voice", 1.0);
            pinActivePlaybackUrl(breakData.audioUrl);
            audioRef.current.pause();
            audioRef.current.volume = studioSettingsRef.current.voiceVolume;
            audioRef.current.playbackRate = 1;
            audioRef.current.src = breakData.audioUrl;
            audioRef.current.load();

            try {
              await audioRef.current.play();
              if (sessionIdRef.current !== activeSession) {
                return;
              }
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
                playbackRate: 1,
              });
              setIsPlaying(true);
              isPlayingRef.current = true;
              return;
            } catch (playErr) {
              if (sessionIdRef.current !== activeSession || phaseRef.current !== "playing-break") {
                return;
              }
              const errName = playErr instanceof Error ? playErr.name : "";
              if (errName === "NotAllowedError") {
                setTtsNotice("Browser paused autoplay — click Play to hear host audio.");
              }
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
      ytMonitorRef.current?.stop();
      activeTrackEngineRef.current = "audio";
      setActiveTrackEngine("audio");
      setActiveYoutubeId(null);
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
          setSpeechTurnIndex(null);
          const bus = ensureBroadcastAudioBus(audioRef.current);
          bus?.resume();
          bus?.setMode("voice", 1.0);
          pinActivePlaybackUrl(outroData.audioUrl);
          audioRef.current.pause();
          audioRef.current.volume = studioSettingsRef.current.voiceVolume;
          audioRef.current.playbackRate = 1;
          audioRef.current.src = outroData.audioUrl;
          audioRef.current.load();

          try {
            await audioRef.current.play();
            if (sessionIdRef.current !== sessionId) {
              return;
            }
            const hostTitle = isSolo
              ? activeDuo[0].name
              : `${activeDuo[0].name} & ${activeDuo[1].name}`;
            activeRecordedIdRef.current = appendRecordedSegment({
              kind: "break",
              label: `Show Outro · ${hostTitle}`,
              audioUrl: outroData.audioUrl,
              playbackRate: 1,
            });
            setIsPlaying(true);
            isPlayingRef.current = true;
            return;
          } catch {
            if (sessionIdRef.current !== sessionId || phaseRef.current !== "playing-break") {
              return;
            }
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

  const advanceAfterTrack = useCallback(
    async (prevTrack: Track | null, allowBanter: boolean) => {
      const activeSession = sessionIdRef.current;
      const prevIdx = indexRef.current;
      const nextIdx = findNextPlayableIndex(prevIdx + 1);
      if (nextIdx !== -1) {
        if (
          studioSettingsRef.current.deckMode === "cassette" &&
          tracksRef.current.length > 1
        ) {
          const { splitIndex } = computeCassetteSplit(tracksRef.current);
          if (prevIdx < splitIndex && nextIdx >= splitIndex) {
            vinylSfx.playCassetteFlip();
            setIsFlippingTape(true);
            if (cassetteFlipTimerRef.current !== null) {
              window.clearTimeout(cassetteFlipTimerRef.current);
            }
            cassetteFlipTimerRef.current = window.setTimeout(() => {
              cassetteFlipTimerRef.current = null;
              setIsFlippingTape(false);
            }, 680);
            setNotice("Flipping cassette to Side B…");
            await new Promise((r) => window.setTimeout(r, 420));
            if (sessionIdRef.current !== activeSession) return;
          }
        }
        await startPlaybackAt(nextIdx, allowBanter, prevTrack);
        return;
      }

      if (autoDjEnabledRef.current) {
        setNotice("Auto-DJ is queuing the next wave of tracks…");
        const appendedIdx = await fetchMoreAutoDjTracks();
        if (sessionIdRef.current !== activeSession) return;
        if (appendedIdx !== -1) {
          await startPlaybackAt(appendedIdx, allowBanter, prevTrack);
          return;
        }
      }

      if (loopEnabledRef.current) {
        const loopIdx = findNextPlayableIndex(0);
        if (loopIdx !== -1) {
          breakCacheRef.current.clear();
          breakRoundNonceRef.current += 1;
          broadcastSessionSeedRef.current = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
          playedTrackHistoryRef.current = [];
          await startPlaybackAt(loopIdx, allowBanter, prevTrack);
          return;
        }
      }

      await triggerShowOutro(prevTrack, activeSession);
    },
    [
      fetchMoreAutoDjTracks,
      findNextPlayableIndex,
      startPlaybackAt,
      triggerShowOutro,
    ],
  );

  const handleAudioEnded = useCallback(() => {
    finalizeActiveRecordedSegment(false);
    cancelSkipFade();
    if (phaseRef.current === "playing-break") {
      if (
        callInStageRef.current === "caller-audio" &&
        pendingCallInBreakRef.current
      ) {
        const pending = pendingCallInBreakRef.current;
        pendingCallInBreakRef.current = null;
        callInStageRef.current = "host-reply";
        if (sessionIdRef.current !== pending.activeSession) {
          callInStageRef.current = "idle";
          setActiveCallIn(null);
          return;
        }
        if (pending.breakData.audioUrl && audioRef.current) {
          const bus = ensureBroadcastAudioBus(audioRef.current);
          bus?.resume();
          bus?.setMode("voice", 1.0);
          pinActivePlaybackUrl(pending.breakData.audioUrl);
          audioRef.current.pause();
          audioRef.current.volume = studioSettingsRef.current.voiceVolume;
          audioRef.current.playbackRate = 1;
          audioRef.current.src = pending.breakData.audioUrl;
          audioRef.current.load();
          void audioRef.current
            .play()
            .then(() => {
              if (sessionIdRef.current === pending.activeSession) {
                setIsPlaying(true);
                isPlayingRef.current = true;
              }
            })
            .catch(() => {
              if (sessionIdRef.current === pending.activeSession) {
                void playBrowserHostedBreak(
                  pending.breakData.turns,
                  pending.playableIndex,
                  pending.activeSession,
                );
              }
            });
          return;
        }
        void playBrowserHostedBreak(
          pending.breakData.turns,
          pending.playableIndex,
          pending.activeSession,
        );
        return;
      }

      void transitionAfterBreak(indexRef.current, sessionIdRef.current);
      return;
    }

    if (phaseRef.current === "playing-track") {
      const prevTrack = tracksRef.current[indexRef.current] ?? null;
      void advanceAfterTrack(prevTrack, true);
    }
  }, [
    advanceAfterTrack,
    cancelSkipFade,
    finalizeActiveRecordedSegment,
    playBrowserHostedBreak,
    transitionAfterBreak,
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
      const prevTrack = tracksRef.current[indexRef.current] ?? null;
      void advanceAfterTrack(prevTrack, false);
    }
  }, [
    advanceAfterTrack,
    cancelSkipFade,
    completeBroadcastCleanly,
    finalizeActiveRecordedSegment,
    playBrowserHostedBreak,
    playTrackAudio,
  ]);

  const handleYoutubePlaying = useCallback(() => {
    if (
      phaseRef.current !== "playing-track" ||
      activeTrackEngineRef.current !== "youtube"
    ) {
      return;
    }
    clearPlaybackRecoveryTimers();
    intendedPlayingRef.current = true;
    const ytDur = ytMonitorRef.current?.getDuration() ?? 0;
    if (ytDur > 0) setDuration(ytDur);
    setIsPlaying(true);
    isPlayingRef.current = true;
  }, [clearPlaybackRecoveryTimers]);

  const handleYoutubePaused = useCallback(() => {
    if (
      phaseRef.current !== "playing-track" ||
      activeTrackEngineRef.current !== "youtube" ||
      isSkippingFadeRef.current
    ) {
      return;
    }

    if (!intendedPlayingRef.current) {
      setIsPlaying(false);
      isPlayingRef.current = false;
      return;
    }

    // Browser or YouTube auto-paused when tab was hidden/unfocused — immediately recover playback
    if (ytRecoveryTimerRef.current !== null) {
      window.clearTimeout(ytRecoveryTimerRef.current);
      ytRecoveryTimerRef.current = null;
    }
    ytMonitorRef.current?.play();

    ytRecoveryTimerRef.current = window.setTimeout(() => {
      ytRecoveryTimerRef.current = null;
      if (
        !intendedPlayingRef.current ||
        phaseRef.current !== "playing-track" ||
        activeTrackEngineRef.current !== "youtube"
      ) {
        return;
      }
      const state = ytMonitorRef.current?.getPlayerState() ?? -1;
      if (state === 1 || state === 3) {
        ytResumeAttemptRef.current = 0;
        return;
      }

      if (ytResumeAttemptRef.current < 2) {
        ytResumeAttemptRef.current += 1;
        ytMonitorRef.current?.play();
        ytRecoveryTimerRef.current = window.setTimeout(() => {
          ytRecoveryTimerRef.current = null;
          if (
            !intendedPlayingRef.current ||
            phaseRef.current !== "playing-track" ||
            activeTrackEngineRef.current !== "youtube"
          ) {
            return;
          }
          const retryState = ytMonitorRef.current?.getPlayerState() ?? -1;
          if (retryState === 1 || retryState === 3) {
            ytResumeAttemptRef.current = 0;
            return;
          }
          const track = tracksRef.current[indexRef.current];
          if (typeof document !== "undefined" && document.hidden && track?.preview) {
            setNotice(
              "Switched to background-safe audio stream so music continues while you work.",
            );
            void playAudioPreviewOnElement(indexRef.current, track);
            return;
          }
          intendedPlayingRef.current = false;
          setIsPlaying(false);
          isPlayingRef.current = false;
        }, 1600);
        return;
      }

      const track = tracksRef.current[indexRef.current];
      if (typeof document !== "undefined" && document.hidden && track?.preview) {
        setNotice(
          "Switched to background-safe audio stream so music continues while you work.",
        );
        void playAudioPreviewOnElement(indexRef.current, track);
        return;
      }
      intendedPlayingRef.current = false;
      setIsPlaying(false);
      isPlayingRef.current = false;
    }, 350);
  }, [clearPlaybackRecoveryTimers, playAudioPreviewOnElement]);

  const handleYoutubeEnded = useCallback(() => {
    cancelSkipFade();
    clearPlaybackRecoveryTimers();
    if (
      phaseRef.current !== "playing-track" ||
      activeTrackEngineRef.current !== "youtube"
    ) {
      return;
    }
    const prevTrack = tracksRef.current[indexRef.current] ?? null;
    void advanceAfterTrack(prevTrack, true);
  }, [advanceAfterTrack, cancelSkipFade, clearPlaybackRecoveryTimers]);

  const handleYoutubeError = useCallback(async () => {
    if (
      phaseRef.current !== "playing-track" ||
      activeTrackEngineRef.current !== "youtube"
    ) {
      return;
    }
    const sessionAtError = sessionIdRef.current;
    const indexAtError = indexRef.current;
    const track = tracksRef.current[indexAtError];
    const candidates = track?.youtubeCandidates ?? [];
    const currentCandidate = candidates[activeYoutubeCandidateIdxRef.current];
    let nextCandIdx = activeYoutubeCandidateIdxRef.current + 1;
    while (
      nextCandIdx < candidates.length &&
      candidates[nextCandIdx] === currentCandidate
    ) {
      nextCandIdx += 1;
    }

    const getInitialYtVolume = (forDesktopWatch = false) => {
      const hidden = typeof document !== "undefined" && Boolean(document.hidden);
      if (isMutedRef.current) return 0;
      const trim = forDesktopWatch
        ? computeYoutubeVolumeTrim(
            getCachedTrackAudio(track)?.rmsDb ?? null,
            true,
          )
        : ytLoudnessTrimRef.current;
      const maxVol = Math.max(
        0.1,
        Math.min(1, studioSettingsRef.current.musicVolume * trim),
      );
      if (fadeEnabledRef.current && !hidden) {
        return Math.min(0.04, maxVol);
      }
      return maxVol;
    };

    const watchVideoId = track?.youtubeId ?? candidates[0] ?? null;
    if (
      track &&
      watchVideoId &&
      ytMonitorRef.current?.canUseDesktopWatchFallback?.() &&
      !youtubeDesktopWatchTriedRef.current.has(track.id)
    ) {
      youtubeDesktopWatchTriedRef.current.add(track.id);
      const desktopTrim = computeYoutubeVolumeTrim(
        getCachedTrackAudio(track)?.rmsDb ?? null,
        true,
      );
      const initVol = getInitialYtVolume(true);
      ytLoudnessTrimRef.current = desktopTrim;
      ytLiveVolumeRef.current = initVol;
      setYtLiveVolume(initVol);
      if (ytMonitorRef.current.loadDesktopWatch(watchVideoId, initVol)) {
        setNotice("Playing full track via Desktop Player.");
        return;
      }
      ytLoudnessTrimRef.current = computeYoutubeVolumeTrim(
        getCachedTrackAudio(track)?.rmsDb ?? null,
        false,
      );
    }

    if (nextCandIdx < candidates.length && ytMonitorRef.current) {
      const nextVideoId = candidates[nextCandIdx];
      activeYoutubeCandidateIdxRef.current = nextCandIdx;
      setActiveYoutubeId(nextVideoId);
      const initVol = getInitialYtVolume();
      ytLiveVolumeRef.current = initVol;
      setYtLiveVolume(initVol);
      ytMonitorRef.current.loadAndPlay(nextVideoId, initVol);
      return;
    }

    if (
      track &&
      !track.isLocalFile &&
      !youtubeFallbackSearchedRef.current.has(track.id)
    ) {
      youtubeFallbackSearchedRef.current.add(track.id);
      const fallbackData = await lookupYoutubeMatchSmart(
        track.title,
        track.artist,
        { excludeIds: candidates, fallback: true },
      ).catch(() => null);

      if (
        sessionIdRef.current !== sessionAtError ||
        indexRef.current !== indexAtError ||
        phaseRef.current !== "playing-track" ||
        activeTrackEngineRef.current !== "youtube"
      ) {
        return;
      }

      const existingSet = new Set(candidates);
      const freshCandidates = (fallbackData?.candidates ?? []).filter(
        (id) => !existingSet.has(id),
      );
      if (freshCandidates.length > 0 && ytMonitorRef.current) {
        const mergedCandidates = [...candidates, ...freshCandidates];
        setTracks((prev) => {
          const updated = prev.map((t) =>
            t.id === track.id ? { ...t, youtubeCandidates: mergedCandidates } : t,
          );
          tracksRef.current = updated;
          return updated;
        });
        originalTracksRef.current = originalTracksRef.current.map((t) =>
          t.id === track.id ? { ...t, youtubeCandidates: mergedCandidates } : t,
        );
        const firstFresh = freshCandidates[0];
        activeYoutubeCandidateIdxRef.current = candidates.length;
        setActiveYoutubeId(firstFresh);
        const canUseDesktop =
          ytMonitorRef.current.canUseDesktopWatchFallback?.() ?? false;
        const initVol = getInitialYtVolume(canUseDesktop);
        if (canUseDesktop) {
          ytLoudnessTrimRef.current = computeYoutubeVolumeTrim(
            getCachedTrackAudio(track)?.rmsDb ?? null,
            true,
          );
        }
        ytLiveVolumeRef.current = initVol;
        setYtLiveVolume(initVol);
        if (
          canUseDesktop &&
          ytMonitorRef.current.loadDesktopWatch(firstFresh, initVol)
        ) {
          return;
        }
        ytLoudnessTrimRef.current = computeYoutubeVolumeTrim(
          getCachedTrackAudio(track)?.rmsDb ?? null,
          false,
        );
        ytMonitorRef.current.loadAndPlay(firstFresh, getInitialYtVolume(false));
        return;
      }
    }

    const latestTrack = tracksRef.current[indexAtError] ?? track;

    if (latestTrack?.preview) {
      setNotice(
        "YouTube embed restricted for this song — playing 30-second preview.",
      );
      void playAudioPreviewOnElement(indexAtError, latestTrack);
      return;
    }

    handleAudioError();
  }, [handleAudioError, playAudioPreviewOnElement]);

  const handleTogglePlayPause = useCallback(async () => {
    if (tracksRef.current.length === 0) return;
    const audio = audioRef.current;

    if (phaseRef.current === "idle") {
      if (showCompleted) {
        breakCacheRef.current.clear();
        breakRoundNonceRef.current += 1;
        broadcastSessionSeedRef.current = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
        playedTrackHistoryRef.current = [];
      }
      const startIdx = showCompleted ? 0 : indexRef.current || 0;
      await startPlaybackAt(startIdx, true, null);
      return;
    }

    if (phaseRef.current === "loading-break") return;

    // Pause/Resume cleanly during browser/native-voice commentary without skipping lines
    if (phaseRef.current === "playing-break" && speechTurnIndex !== null) {
      if (isPlayingRef.current) {
        intendedPlayingRef.current = false;
        clearPlaybackRecoveryTimers();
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
        intendedPlayingRef.current = true;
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

    if (
      phaseRef.current === "playing-track" &&
      activeTrackEngineRef.current === "youtube"
    ) {
      const yt = ytMonitorRef.current;
      if (!yt) return;
      if (isPlayingRef.current) {
        intendedPlayingRef.current = false;
        clearPlaybackRecoveryTimers();
        cancelSkipFade();
        yt.pause();
        if (sfxEnabledRef.current && studioSettingsRef.current.sfxNeedleEnabled) {
          vinylSfx.playTonearmLift();
        }
        setIsPlaying(false);
        isPlayingRef.current = false;
      } else {
        intendedPlayingRef.current = true;
        clearPlaybackRecoveryTimers();
        yt.play();
        if (sfxEnabledRef.current && studioSettingsRef.current.sfxNeedleEnabled) {
          vinylSfx.playNeedleDrop();
        }
        setIsPlaying(true);
        isPlayingRef.current = true;
      }
      return;
    }

    if (!audio?.src) {
      if (showCompleted) {
        breakCacheRef.current.clear();
        breakRoundNonceRef.current += 1;
        broadcastSessionSeedRef.current = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
        playedTrackHistoryRef.current = [];
      }
      const startIdx = showCompleted ? 0 : indexRef.current || 0;
      await startPlaybackAt(startIdx, true, null);
      return;
    }

    if (isPlayingRef.current) {
      intendedPlayingRef.current = false;
      clearPlaybackRecoveryTimers();
      cancelSkipFade();
      audio.pause();
      if (sfxEnabledRef.current && studioSettingsRef.current.sfxNeedleEnabled) {
        vinylSfx.playTonearmLift();
      }
      setIsPlaying(false);
      isPlayingRef.current = false;
    } else {
      try {
        intendedPlayingRef.current = true;
        clearPlaybackRecoveryTimers();
        ensureBroadcastAudioBus(audio)?.resume();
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
        intendedPlayingRef.current = false;
        setIsPlaying(false);
        isPlayingRef.current = false;
      }
    }
  }, [
    cancelSkipFade,
    clearPlaybackRecoveryTimers,
    showCompleted,
    speechTurnIndex,
    startPlaybackAt,
  ]);

  const advanceToNextFromSkip = useCallback(() => {
    const prevTrack = tracksRef.current[indexRef.current] ?? null;
    void advanceAfterTrack(prevTrack, true);
  }, [advanceAfterTrack]);

  const handleSkip = useCallback(() => {
    if (tracksRef.current.length === 0) return;
    intendedPlayingRef.current = true;
    clearPlaybackRecoveryTimers();
    if (sfxEnabledRef.current && studioSettingsRef.current.sfxNeedleEnabled) {
      vinylSfx.playTonearmLift();
    }

    if (
      phaseRef.current === "loading-break" ||
      phaseRef.current === "playing-break"
    ) {
      callInStageRef.current = "idle";
      pendingCallInBreakRef.current = null;
      setActiveCallIn(null);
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

    // If user clicks skip again mid-fade or tab is hidden, advance right away
    const isTabHidden =
      typeof document !== "undefined" && Boolean(document.hidden);
    if (isSkippingFadeRef.current || isTabHidden) {
      cancelSkipFade();
      ytMonitorRef.current?.stop();
      advanceToNextFromSkip();
      return;
    }

    if (
      fadeEnabledRef.current &&
      activeTrackEngineRef.current === "youtube" &&
      phaseRef.current === "playing-track" &&
      isPlayingRef.current &&
      ytLiveVolumeRef.current > 0.05
    ) {
      isSkippingFadeRef.current = true;
      setFadeStage("out");
      const startVol = ytLiveVolumeRef.current;
      const startTime = performance.now();

      skipRafRef.current = window.setInterval(() => {
        if (!isSkippingFadeRef.current || !ytMonitorRef.current) {
          cancelSkipFade();
          return;
        }
        const progress = Math.min(
          1,
          (performance.now() - startTime) / SKIP_FADE_MS,
        );
        const nextVol = Math.max(0, startVol * (1 - easeCosine(progress)));
        if (
          Math.abs(nextVol - ytLiveVolumeRef.current) >= 0.015 ||
          nextVol === 0
        ) {
          ytMonitorRef.current.setVolume(nextVol);
          ytLiveVolumeRef.current = nextVol;
          setYtLiveVolume(nextVol);
        }
        if (progress >= 1) {
          cancelSkipFade();
          ytMonitorRef.current.stop();
          advanceToNextFromSkip();
        }
      }, 45);
      return;
    }

    const audio = audioRef.current;
    if (
      fadeEnabledRef.current &&
      activeTrackEngineRef.current === "audio" &&
      audio &&
      phaseRef.current === "playing-track" &&
      isPlayingRef.current &&
      audio.volume > 0.05
    ) {
      isSkippingFadeRef.current = true;
      setFadeStage("out");
      const startVol = audio.volume;
      const startTime = performance.now();

      skipRafRef.current = window.setInterval(() => {
        if (!isSkippingFadeRef.current || !audioRef.current) {
          cancelSkipFade();
          return;
        }
        const progress = Math.min(
          1,
          (performance.now() - startTime) / SKIP_FADE_MS,
        );
        audioRef.current.volume = Math.max(
          0,
          startVol * (1 - easeCosine(progress)),
        );
        if (progress >= 1) {
          cancelSkipFade();
          advanceToNextFromSkip();
        }
      }, 45);
      return;
    }

    ytMonitorRef.current?.stop();
    advanceToNextFromSkip();
  }, [
    advanceToNextFromSkip,
    cancelBrowserSpeech,
    cancelCommentaryPause,
    cancelSkipFade,
    clearPlaybackRecoveryTimers,
    completeBroadcastCleanly,
    finalizeActiveRecordedSegment,
    playTrackAudio,
  ]);

  const handleJumpToTrack = useCallback(
    (targetIndex: number) => {
      const targetTrack = tracksRef.current[targetIndex];
      if (!targetTrack) return;
      const currentArmed = armedBridgeRef.current;
      if (
        currentArmed &&
        targetTrack.id !== currentArmed.fromTrackId &&
        targetTrack.id !== currentArmed.toTrackId
      ) {
        armedBridgeRef.current = null;
        setArmedBridge(null);
      }
      setBridgeAnchorTrackId(null);
      finalizeActiveRecordedSegment(sfxEnabledRef.current);
      const prevTrack = tracksRef.current[indexRef.current] ?? null;
      if (targetIndex <= indexRef.current) {
        breakCacheRef.current.clear();
        breakRoundNonceRef.current += 1;
      }
      callInStageRef.current = "idle";
      pendingCallInBreakRef.current = null;
      setActiveCallIn(null);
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

  const handleBridgeWithNowPlaying = useCallback(
    (targetIndex: number) => {
      const list = [...tracksRef.current];
      const currIdx = indexRef.current;
      const fromTrack = list[currIdx];
      const targetTrack = list[targetIndex];
      if (!fromTrack || !targetTrack || targetIndex <= currIdx) return;

      const [removed] = list.splice(targetIndex, 1);
      const insertAt = currIdx + 1;
      if (targetIndex !== insertAt) {
        list.splice(insertAt, 0, removed);
        tracksRef.current = list;
        setTracks(list);
      }

      const bridge: TransitionBridgeContext = {
        mode: "now-playing",
        fromTrackId: fromTrack.id,
        toTrackId: targetTrack.id,
        fromTitle: fromTrack.title,
        fromArtist: fromTrack.artist,
        toTitle: targetTrack.title,
        toArtist: targetTrack.artist,
      };
      armedBridgeRef.current = bridge;
      setArmedBridge(bridge);
      setBridgeAnchorTrackId(null);
      breakRoundNonceRef.current += 1;

      if (phaseRef.current === "playing-track") {
        schedulePrefetchUpcomingBreak(currIdx, sessionIdRef.current);
      }
      setNotice(
        `Transition armed: "${fromTrack.title}" → "${targetTrack.title}".`,
      );
    },
    [schedulePrefetchUpcomingBreak],
  );

  const handleSelectSleeveForPair = useCallback(
    (selectedTrack: Track, selectedIdx: number) => {
      if (!bridgeAnchorTrackId) {
        setBridgeAnchorTrackId(selectedTrack.id);
        setNotice(
          `Pick a 2nd sleeve to bridge right after "${selectedTrack.title}".`,
        );
        return;
      }

      if (bridgeAnchorTrackId === selectedTrack.id) {
        setBridgeAnchorTrackId(null);
        setNotice(null);
        return;
      }

      const list = tracksRef.current;
      const anchorTrack = list.find((t) => t.id === bridgeAnchorTrackId);
      const targetTrack = list[selectedIdx];
      if (!anchorTrack || !targetTrack || anchorTrack.id === targetTrack.id) {
        setBridgeAnchorTrackId(null);
        return;
      }

      const currentTrackAtCurr = list[indexRef.current] ?? null;
      const remaining = list.filter(
        (t) => t.id !== anchorTrack.id && t.id !== targetTrack.id,
      );
      const currPos = currentTrackAtCurr
        ? remaining.findIndex((t) => t.id === currentTrackAtCurr.id)
        : -1;
      const insertAt =
        currPos >= 0
          ? currPos + 1
          : Math.min(remaining.length, Math.max(0, indexRef.current + 1));
      const nextList = [...remaining];
      nextList.splice(insertAt, 0, anchorTrack, targetTrack);
      tracksRef.current = nextList;
      setTracks(nextList);

      const resolvedCurrIdx = currPos >= 0 ? currPos : indexRef.current;
      if (currPos >= 0 && currPos !== indexRef.current) {
        indexRef.current = currPos;
        setCurrentIndex(currPos);
      }

      const bridge: TransitionBridgeContext = {
        mode: "paired",
        fromTrackId: anchorTrack.id,
        toTrackId: targetTrack.id,
        fromTitle: anchorTrack.title,
        fromArtist: anchorTrack.artist,
        toTitle: targetTrack.title,
        toArtist: targetTrack.artist,
      };
      armedBridgeRef.current = bridge;
      setArmedBridge(bridge);
      setBridgeAnchorTrackId(null);
      breakRoundNonceRef.current += 1;

      if (phaseRef.current === "playing-track") {
        schedulePrefetchUpcomingBreak(resolvedCurrIdx, sessionIdRef.current);
      }
      setNotice(
        `Paired bridge armed: "${anchorTrack.title}" → "${targetTrack.title}".`,
      );
    },
    [bridgeAnchorTrackId, schedulePrefetchUpcomingBreak],
  );

  const handleCancelBridgePairing = useCallback(() => {
    setBridgeAnchorTrackId(null);
    setNotice(null);
  }, []);

  const handleClearArmedBridge = useCallback(() => {
    armedBridgeRef.current = null;
    setArmedBridge(null);
    setBridgeAnchorTrackId(null);
    if (phaseRef.current === "playing-track") {
      schedulePrefetchUpcomingBreak(indexRef.current, sessionIdRef.current);
    }
    setNotice(null);
  }, [schedulePrefetchUpcomingBreak]);

  const handlePlayArmedBridgeNow = useCallback(() => {
    const active = armedBridgeRef.current;
    if (!active) return;
    const list = tracksRef.current;
    const currTrack = list[indexRef.current] ?? null;

    if (currTrack && currTrack.id === active.fromTrackId) {
      const toIdx = list.findIndex((t) => t.id === active.toTrackId);
      if (toIdx !== -1) {
        finalizeActiveRecordedSegment(sfxEnabledRef.current);
        sessionIdRef.current += 1;
        cancelCommentaryPause();
        cancelBrowserSpeech();
        void startPlaybackAt(toIdx, true, currTrack);
      }
      return;
    }

    const fromIdx = list.findIndex((t) => t.id === active.fromTrackId);
    if (fromIdx !== -1) {
      handleJumpToTrack(fromIdx);
    }
  }, [
    cancelBrowserSpeech,
    cancelCommentaryPause,
    finalizeActiveRecordedSegment,
    handleJumpToTrack,
    startPlaybackAt,
  ]);

  const handlePreviousTrack = useCallback(() => {
    if (
      phaseRef.current === "playing-track" &&
      activeTrackEngineRef.current === "youtube"
    ) {
      const ytTime = ytMonitorRef.current?.getCurrentTime() ?? 0;
      if (ytTime > 3) {
        ytMonitorRef.current?.seekTo(0);
        setCurrentTime(0);
        return;
      }
      const target = Math.max(0, indexRef.current - 1);
      if (target !== indexRef.current) {
        handleJumpToTrack(target);
      } else {
        ytMonitorRef.current?.seekTo(0);
        setCurrentTime(0);
      }
      return;
    }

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
    setIsRequestOpen(false);
    callInStageRef.current = "idle";
    pendingCallInBreakRef.current = null;
    setActiveCallIn(null);
    clearRecordedMix();
    armedBridgeRef.current = null;
    setArmedBridge(null);
    setBridgeAnchorTrackId(null);
    breakCacheRef.current.clear();
    breakRoundNonceRef.current += 1;
    broadcastSessionSeedRef.current = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    playedTrackHistoryRef.current = [];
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
      breakRoundNonceRef.current += 1;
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
      const ytChanged =
        studioSettingsRef.current.youtubeFullSongs !==
        nextSettings.youtubeFullSongs;
      setStudioSettings(nextSettings);
      studioSettingsRef.current = nextSettings;
      saveStudioSettings(nextSettings);
      breakCacheRef.current.clear();
      breakRoundNonceRef.current += 1;
      cancelPrefetchTimer();
      setIsCustomizerOpen(false);
      if (phaseRef.current === "playing-track") {
        if (ytChanged) {
          if (!nextSettings.youtubeFullSongs) {
            ytMonitorRef.current?.stop();
          }
          void playTrackAudio(indexRef.current);
        } else {
          schedulePrefetchUpcomingBreak(indexRef.current, sessionIdRef.current);
        }
      }
    },
    [cancelPrefetchTimer, playTrackAudio, schedulePrefetchUpcomingBreak],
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

  const handleToggleYoutubeFullSongs = useCallback(
    (enabled: boolean) => {
      vinylSfx.playSoftSwitch();
      const updated = {
        ...studioSettingsRef.current,
        youtubeFullSongs: enabled,
      };
      studioSettingsRef.current = updated;
      setStudioSettings(updated);
      saveStudioSettings(updated);
      if (phaseRef.current === "playing-track") {
        if (!enabled) {
          ytMonitorRef.current?.stop();
        }
        void playTrackAudio(indexRef.current);
      }
    },
    [playTrackAudio],
  );

  const handleReturnToCrate = useCallback(() => {
    vinylSfx.playSoftSwitch();
    intendedPlayingRef.current = false;
    clearPlaybackRecoveryTimers();
    finalizeActiveRecordedSegment(false);
    sessionIdRef.current += 1;
    cancelSkipFade();
    cancelCommentaryPause();
    cancelPrefetchTimer();
    cancelBrowserSpeech();
    ytMonitorRef.current?.stop();
    activeTrackEngineRef.current = "audio";
    setActiveTrackEngine("audio");
    setActiveYoutubeId(null);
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
    setIsRequestOpen(false);
    callInStageRef.current = "idle";
    pendingCallInBreakRef.current = null;
    setActiveCallIn(null);
    setBridgeAnchorTrackId(null);
    armedBridgeRef.current = null;
    setArmedBridge(null);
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
        const data = await lookupPlaylistSmart(textToUse);
        if (!Array.isArray(data.tracks)) {
          throw new Error("Could not load playlist.");
        }

        intendedPlayingRef.current = false;
        clearPlaybackRecoveryTimers();
        cancelSkipFade();
        cancelPrefetchTimer();
        cancelBrowserSpeech();
        if (audioRef.current) {
          audioRef.current.pause();
          audioRef.current.removeAttribute("src");
        }
        revokeAllObjectUrls();
        clearRecordedMix();
        armedBridgeRef.current = null;
        setArmedBridge(null);
        setBridgeAnchorTrackId(null);
        breakCacheRef.current.clear();
        breakRoundNonceRef.current += 1;
        broadcastSessionSeedRef.current = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
        playedTrackHistoryRef.current = [];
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

  const handleApplyOrbTracks = useCallback(
    (
      orbTracks: Track[],
      meta: { note: string; stationTitle: string },
    ) => {
      if (orbTracks.length === 0) return;

      intendedPlayingRef.current = false;
      clearPlaybackRecoveryTimers();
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
      breakRoundNonceRef.current += 1;
      broadcastSessionSeedRef.current = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      playedTrackHistoryRef.current = [];
      sessionIdRef.current += 1;

      const rundownLines = orbTracks
        .map((track) => `${track.artist} - ${track.title}`)
        .join("\n");

      originalTracksRef.current = orbTracks;
      setSongText(rundownLines);
      setShowName(meta.stationTitle || "Orb Crate");
      setCrateNote(meta.note || null);
      setTracks(orbTracks);
      tracksRef.current = orbTracks;
      setCurrentIndex(0);
      indexRef.current = 0;
      setPhase("idle");
      phaseRef.current = "idle";
      setIsPlaying(false);
      isPlayingRef.current = false;
      setFailedArtIds({});
      setTurns([]);
      setTtsNotice(null);
      setNotice(null);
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

  const handleAppendOrbLines = useCallback(
    (linesText: string, note: string) => {
      const cleaned = linesText.trim();
      if (!cleaned) return;
      setSongText((prev) => {
        const trimmedPrev = prev.trim();
        return trimmedPrev ? `${trimmedPrev}\n${cleaned}` : cleaned;
      });
      setCrateSourceTab("tracklist");
      if (note) {
        setCrateNote(note);
      }
      setNotice(null);
      vinylSfx.playCrateShuffle();
    },
    [],
  );

  const processLocalAudioFiles = useCallback(
    async (files: File[]) => {
      const audioFiles = files.filter(
        (file) =>
          file.type.startsWith("audio/") ||
          /\.(mp3|m4a|wav|flac|ogg|aac)$/i.test(file.name),
      );
      if (audioFiles.length === 0) {
        setNotice(
          "No supported audio files found. Drop MP3, M4A, WAV, FLAC, or OGG files.",
        );
        return;
      }

      const sortedFiles = [...audioFiles]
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
      breakRoundNonceRef.current += 1;
      broadcastSessionSeedRef.current = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      playedTrackHistoryRef.current = [];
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
        const data = await lookupPlaylistSmart(lookupText);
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

  const handleFileUpload = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files ?? []);
      event.target.value = "";
      if (files.length === 0) return;
      await processLocalAudioFiles(files);
    },
    [processLocalAudioFiles],
  );

  const handleAddQuickSong = useCallback(() => {
    const trimmed = quickSongInput.trim();
    if (!trimmed) return;
    vinylSfx.playSoftSwitch();
    setSongText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${trimmed}` : trimmed));
    setQuickSongInput("");
    setNotice(null);
  }, [quickSongInput]);

  const handleMatchLocalFiles = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(event.target.files ?? []);
      event.target.value = "";
      if (files.length === 0 || tracksRef.current.length === 0) return;

      const parsedFiles = files.map((file) => {
        const meta = parseFilenameMetadata(file.name);
        const normFull = normalizeMatchText(
          file.name.replace(/\.[^/.]+$/, "").replace(/_/g, " "),
        );
        return {
          file,
          normTitle: normalizeMatchText(meta.title),
          normArtist: normalizeMatchText(meta.artist),
          normFull,
          fullTokens: new Set(normFull.split(" ").filter(Boolean)),
        };
      });

      const usedFiles = new Set<number>();
      let matchedCount = 0;

      const upgradeList = (list: Track[]) =>
        list.map((track) => {
          const targetTitle = normalizeMatchText(track.title);
          const rawArtist = normalizeMatchText(track.artist);
          const targetArtist =
            rawArtist === "independent artist" || rawArtist === "local audio"
              ? ""
              : rawArtist;
          if (!targetTitle) return track;

          const titleTokens = targetTitle.split(" ").filter(Boolean);
          const artistTokens = targetArtist.split(" ").filter(Boolean);

          let bestIdx = -1;
          let bestScore = 0;

          for (let i = 0; i < parsedFiles.length; i++) {
            if (usedFiles.has(i)) continue;
            const candidate = parsedFiles[i];

            let titleScore = 0;
            if (
              candidate.normTitle === targetTitle ||
              candidate.normArtist === targetTitle
            ) {
              titleScore = 12;
            } else if (
              (candidate.normTitle &&
                (candidate.normTitle.includes(targetTitle) ||
                  targetTitle.includes(candidate.normTitle))) ||
              (candidate.normArtist &&
                (candidate.normArtist.includes(targetTitle) ||
                  targetTitle.includes(candidate.normArtist))) ||
              candidate.normFull.includes(targetTitle)
            ) {
              titleScore = 8;
            } else if (
              titleTokens.length > 0 &&
              titleTokens.every((t) => candidate.fullTokens.has(t))
            ) {
              titleScore = 7;
            }

            if (titleScore === 0) continue;

            let artistScore = 0;
            if (targetArtist) {
              if (
                candidate.normArtist === targetArtist ||
                candidate.normTitle === targetArtist
              ) {
                artistScore = 8;
              } else if (
                (candidate.normArtist &&
                  (candidate.normArtist.includes(targetArtist) ||
                    targetArtist.includes(candidate.normArtist))) ||
                (candidate.normTitle &&
                  (candidate.normTitle.includes(targetArtist) ||
                    targetArtist.includes(candidate.normTitle))) ||
                candidate.normFull.includes(targetArtist)
              ) {
                artistScore = 5;
              } else if (
                artistTokens.length > 0 &&
                artistTokens.every((t) => candidate.fullTokens.has(t))
              ) {
                artistScore = 4;
              }
            }

            const score = titleScore + artistScore;
            if (score > bestScore) {
              bestScore = score;
              bestIdx = i;
            }
          }

          if (bestIdx !== -1 && bestScore >= 7) {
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
          "No matching song filenames were found in this crate. Include both the song name and artist in the filename to match them.",
        );
      }
    },
    [],
  );

  const handleSeek = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    if (phaseRef.current !== "playing-track") return;
    const nextTime = Number(event.target.value);
    if (!Number.isFinite(nextTime)) return;
    if (activeTrackEngineRef.current === "youtube") {
      ytMonitorRef.current?.seekTo(nextTime);
      setCurrentTime(nextTime);
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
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

  const portableTrackCount = useMemo(
    () => sanitizePortableTracks(tracks).length,
    [tracks],
  );

  const toggleMute = useCallback(() => {
    vinylSfx.playSoftSwitch();
    setIsMuted((prev) => !prev);
  }, []);

  const toggleLoop = useCallback(() => {
    vinylSfx.playSoftSwitch();
    setLoopEnabled((prev) => {
      const next = !prev;
      loopEnabledRef.current = next;
      if (phaseRef.current === "playing-track") {
        schedulePrefetchUpcomingBreak(indexRef.current, sessionIdRef.current);
      }
      return next;
    });
  }, [schedulePrefetchUpcomingBreak]);

  const toggleAutoDj = useCallback(() => {
    vinylSfx.playSoftSwitch();
    setAutoDjEnabled((prev) => {
      const next = !prev;
      autoDjEnabledRef.current = next;
      if (next && phaseRef.current === "playing-track") {
        if (tracksRef.current.length - 1 - indexRef.current <= 1) {
          void fetchMoreAutoDjTracks();
        }
        schedulePrefetchUpcomingBreak(indexRef.current, sessionIdRef.current);
      }
      return next;
    });
  }, [fetchMoreAutoDjTracks, schedulePrefetchUpcomingBreak]);

  const cycleSleepTimer = useCallback(() => {
    vinylSfx.playSoftSwitch();
    const order: Array<0 | 15 | 30 | 60> = [0, 15, 30, 60];
    const next = order[(order.indexOf(sleepMinutes) + 1) % order.length];
    setSleepMinutes(next);
    if (next === 0) {
      setSleepEndAt(null);
      setSleepRemainingSec(0);
      sleepFadeMultiplierRef.current = 1;
      setNotice("Sleep timer turned off.");
    } else {
      const target = Date.now() + next * 60_000;
      setSleepEndAt(target);
      setSleepRemainingSec(next * 60);
      sleepFadeMultiplierRef.current = 1;
      setNotice(`Sleep timer set for ${next} minutes.`);
    }
  }, [sleepMinutes]);

  // Sleep timer countdown + gentle 10-second fade-out
  useEffect(() => {
    if (sleepEndAt === null) {
      sleepFadeMultiplierRef.current = 1;
      return;
    }

    const tickSleep = () => {
      const remainingMs = sleepEndAt - Date.now();
      if (remainingMs <= 0) {
        sleepFadeMultiplierRef.current = 1;
        intendedPlayingRef.current = false;
        clearPlaybackRecoveryTimers();
        setSleepMinutes(0);
        setSleepEndAt(null);
        setSleepRemainingSec(0);
        cancelSkipFade();
        cancelCommentaryPause();
        cancelBrowserSpeech();
        if (audioRef.current) {
          audioRef.current.pause();
        }
        ytMonitorRef.current?.pause();
        setIsPlaying(false);
        isPlayingRef.current = false;
        setNotice("Sleep timer finished — goodnight from POP Studio.");
        return;
      }

      const sec = Math.ceil(remainingMs / 1000);
      setSleepRemainingSec(sec);
      sleepFadeMultiplierRef.current =
        remainingMs <= 10_000 ? Math.max(0, remainingMs / 10_000) : 1;
    };

    tickSleep();
    const id = window.setInterval(tickSleep, 1000);
    return () => window.clearInterval(id);
  }, [cancelBrowserSpeech, cancelCommentaryPause, cancelSkipFade, sleepEndAt]);

  // Hydrate shared station from ?snapshot=, ?room=, or #station= on initial load
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const snapshotId = params.get("snapshot")?.trim();
    const roomId = params.get("room")?.trim();
    const hash = window.location.hash;

    let cancelled = false;

    if (roomId) {
      void fetchLiveRoomSmart(roomId).then((room) => {
        if (cancelled || !room) return;
        originalTracksRef.current = room.tracks;
        setTracks(room.tracks);
        tracksRef.current = room.tracks;
        setShowName(room.showName);
        setBanterMode(room.banterMode);
        setHosts(room.hosts);
        hostsRef.current = room.hosts;
        setStudioSettings(room.settings);
        studioSettingsRef.current = room.settings;
        if (room.selectedPressings) {
          setSelectedPressings(room.selectedPressings);
        }
        setCurrentIndex(Math.min(room.currentIndex, Math.max(0, room.tracks.length - 1)));
        indexRef.current = Math.min(room.currentIndex, Math.max(0, room.tracks.length - 1));
        setTurns(room.turns ?? []);
        setLiveListenerCount(room.listenerCount ?? 1);
        setTunedRoomId(room.roomId);
        setStudioView("booth");
        setNotice(`Tuned into live room "${room.showName}".`);
      });
      return () => {
        cancelled = true;
      };
    }

    if (snapshotId) {
      void fetchStationSnapshotSmart(snapshotId).then((snap) => {
        if (cancelled || !snap) return;
        originalTracksRef.current = snap.tracks;
        setTracks(snap.tracks);
        tracksRef.current = snap.tracks;
        setShowName(snap.showName);
        setBanterMode(snap.banterMode);
        setHosts(snap.hosts);
        hostsRef.current = snap.hosts;
        setStudioSettings(snap.settings);
        studioSettingsRef.current = snap.settings;
        saveStudioSettings(snap.settings);
        if (snap.selectedPressings) {
          setSelectedPressings(snap.selectedPressings);
        }
        if (snap.jCardNote) {
          setJCardLinerNote(snap.jCardNote);
        }
        setCurrentIndex(0);
        indexRef.current = 0;
        setPhase("idle");
        phaseRef.current = "idle";
        setStudioView("arrange");
        setNotice(`Loaded shared station "${snap.showName}". Ready to spin.`);
      });
      return () => {
        cancelled = true;
      };
    }

    if (!hash || !hash.includes("station=")) return;

    void decodeSharedStationFromHash(hash).then((shared) => {
      if (cancelled || !shared) return;
      originalTracksRef.current = shared.tracks;
      setTracks(shared.tracks);
      tracksRef.current = shared.tracks;
      setShowName(shared.showName);
      setBanterMode(shared.banterMode);
      setHosts(shared.hosts);
      hostsRef.current = shared.hosts;
      setStudioSettings(shared.settings);
      studioSettingsRef.current = shared.settings;
      saveStudioSettings(shared.settings);
      try {
        window.localStorage.setItem(
          HOSTS_STORAGE_KEY,
          JSON.stringify(shared.hosts),
        );
      } catch {
        // Ignore
      }
      setCurrentIndex(0);
      indexRef.current = 0;
      setPhase("idle");
      phaseRef.current = "idle";
      setStudioView("arrange");
      setNotice(`Tuned into shared station "${shared.showName}". Ready to spin.`);
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // WebSocket sync for Tuned Listener Room
  useEffect(() => {
    if (!tunedRoomId || typeof window === "undefined") return;
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(resolveWebSocketUrl("/ws/room"));
    } catch {
      return;
    }
    roomWsRef.current = ws;

    ws.onopen = () => {
      ws?.send(
        JSON.stringify({
          type: "room:join",
          roomId: tunedRoomId,
          role: "listener",
        }),
      );
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data || "{}"));
        if (msg.type === "room:listeners" && typeof msg.listenerCount === "number") {
          setLiveListenerCount(msg.listenerCount);
        } else if (msg.type === "room:state" && msg.state) {
          const st = msg.state as LiveRoomState;
          if (Array.isArray(st.tracks) && st.tracks.length > 0) {
            setTracks(st.tracks);
            tracksRef.current = st.tracks;
          }
          if (typeof st.currentIndex === "number") {
            setCurrentIndex(st.currentIndex);
            indexRef.current = st.currentIndex;
          }
          setShowName(st.showName);
          setBanterMode(st.banterMode);
          setHosts(st.hosts);
          hostsRef.current = st.hosts;
          setStudioSettings(st.settings);
          studioSettingsRef.current = st.settings;
          if (st.selectedPressings) {
            setSelectedPressings(st.selectedPressings);
          }
          setTurns(st.turns ?? []);
          setLiveListenerCount(st.listenerCount ?? 1);
        }
      } catch {
        // Ignore malformed WS message
      }
    };

    return () => {
      try {
        ws?.close();
      } catch {
        // Ignore
      }
      if (roomWsRef.current === ws) {
        roomWsRef.current = null;
      }
    };
  }, [tunedRoomId]);

  // WebSocket broadcaster sync for Live Hosted Room
  useEffect(() => {
    if (!liveRoomSession || typeof window === "undefined") return;
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(resolveWebSocketUrl("/ws/room"));
    } catch {
      return;
    }
    roomWsRef.current = ws;

    ws.onopen = () => {
      ws?.send(
        JSON.stringify({
          type: "room:join",
          roomId: liveRoomSession.roomId,
          role: "host",
          hostKey: liveRoomSession.hostKey,
        }),
      );
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data || "{}"));
        if (msg.type === "room:listeners" && typeof msg.listenerCount === "number") {
          setLiveListenerCount(msg.listenerCount);
        }
      } catch {
        // Ignore
      }
    };

    return () => {
      try {
        ws?.close();
      } catch {
        // Ignore
      }
      if (roomWsRef.current === ws) {
        roomWsRef.current = null;
      }
    };
  }, [liveRoomSession]);

  // Broadcast live room updates when host state advances
  useEffect(() => {
    if (!liveRoomSession) return;
    const ws = roomWsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    const timer = window.setTimeout(() => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const portable = sanitizePortableTracks(tracksRef.current);
      ws.send(
        JSON.stringify({
          type: "room:host-update",
          roomId: liveRoomSession.roomId,
          hostKey: liveRoomSession.hostKey,
          patch: {
            showName: effectiveShowName,
            banterMode,
            tracks: portable,
            currentIndex,
            phase,
            isPlaying,
            turns,
            activeTurnIndex,
            hosts,
            settings: studioSettings,
            selectedPressings,
            updatedAt: Date.now(),
          },
        }),
      );
    }, 180);

    return () => window.clearTimeout(timer);
  }, [
    liveRoomSession,
    effectiveShowName,
    banterMode,
    tracks,
    currentIndex,
    phase,
    isPlaying,
    turns,
    activeTurnIndex,
    hosts,
    studioSettings,
    selectedPressings,
  ]);

  const handleSelectPressing = useCallback(
    (trackId: string, variant: PressingVariant) => {
      setSelectedPressings((prev) => ({
        ...prev,
        [trackId]: variant,
      }));
      if (studioSettingsRef.current.vinylColorMode !== "auto") {
        const updated = {
          ...studioSettingsRef.current,
          vinylColorMode: "auto" as const,
        };
        studioSettingsRef.current = updated;
        setStudioSettings(updated);
        saveStudioSettings(updated);
      }
      setNotice(`Pressing selected: ${variant.label}`);
    },
    [],
  );

  const handleResetPressing = useCallback((trackId: string) => {
    setSelectedPressings((prev) => {
      if (!prev[trackId]) return prev;
      const next = { ...prev };
      delete next[trackId];
      return next;
    });
    setNotice("Reset vinyl pressing back to automatic match.");
  }, []);

  const handleQueueCallIn = useCallback(
    (note: CallInNote) => {
      vinylSfx.playSoftSwitch();
      setCallInQueue((prev) => {
        const next = [...prev, note];
        callInQueueRef.current = next;
        return next;
      });
      setNotice(
        `Call-in from ${note.callerName} queued for ${
          note.targetTrackId === "NEXT" ? "the next break" : "the chosen song"
        }.`,
      );
    },
    [],
  );

  const handleSaveCurrentStation = useCallback(
    (stationLabel: string) => {
      const entry = createSavedStationEntry({
        name: stationLabel,
        showName: effectiveShowName,
        banterMode,
        tracks: tracksRef.current,
        hosts: hostsRef.current,
        settings: studioSettingsRef.current,
      });
      if (!entry) return;
      setSavedStations((prev) => {
        const deduped = prev.filter(
          (item) => item.name.toLowerCase() !== entry.name.toLowerCase(),
        );
        const updated = [entry, ...deduped].slice(0, 24);
        persistSavedStations(updated);
        return updated;
      });
      setNotice(`Saved "${entry.name}" to your stations.`);
    },
    [banterMode, effectiveShowName],
  );

  const handleDeleteSavedStation = useCallback((id: string) => {
    setSavedStations((prev) => {
      const updated = prev.filter((item) => item.id !== id);
      persistSavedStations(updated);
      return updated;
    });
  }, []);

  const handleLoadSavedStation = useCallback(
    (station: SavedStation) => {
      intendedPlayingRef.current = false;
      clearPlaybackRecoveryTimers();
      cancelSkipFade();
      cancelCommentaryPause();
      cancelPrefetchTimer();
      cancelBrowserSpeech();
      ytMonitorRef.current?.stop();
      activeTrackEngineRef.current = "audio";
      setActiveTrackEngine("audio");
      setActiveYoutubeId(null);
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute("src");
      }
      revokeAllObjectUrls();
      clearRecordedMix();
      breakCacheRef.current.clear();
      breakRoundNonceRef.current += 1;
      broadcastSessionSeedRef.current = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      playedTrackHistoryRef.current = [];
      sessionIdRef.current += 1;

      originalTracksRef.current = station.tracks;
      setTracks(station.tracks);
      tracksRef.current = station.tracks;
      setShowName(station.showName);
      setBanterMode(station.banterMode);
      setHosts(station.hosts);
      hostsRef.current = station.hosts;
      setStudioSettings(station.settings);
      studioSettingsRef.current = station.settings;
      saveStudioSettings(station.settings);
      try {
        window.localStorage.setItem(
          HOSTS_STORAGE_KEY,
          JSON.stringify(station.hosts),
        );
      } catch {
        // Ignore
      }
      setCurrentIndex(0);
      indexRef.current = 0;
      setPhase("idle");
      phaseRef.current = "idle";
      setIsPlaying(false);
      isPlayingRef.current = false;
      setCurrentTime(0);
      setDuration(0);
      setTurns([]);
      setShowCompleted(false);
      setCrateNote(null);
      setStudioView("arrange");
      setNotice(`Loaded station "${station.name}".`);
    },
    [
      cancelBrowserSpeech,
      cancelCommentaryPause,
      cancelPrefetchTimer,
      cancelSkipFade,
      clearPlaybackRecoveryTimers,
      clearRecordedMix,
      revokeAllObjectUrls,
    ],
  );

  const handleCreateSnapshotLink = useCallback(async (): Promise<string> => {
    const portableTracks = sanitizePortableTracks(tracksRef.current);
    const created = await createStationSnapshotSmart({
      showName: effectiveShowName,
      banterMode,
      tracks: portableTracks,
      hosts: hostsRef.current,
      settings: studioSettingsRef.current,
      selectedPressings: selectedPressingsRef.current,
      jCardNote: jCardLinerNoteRef.current,
    });
    if (!created?.id) {
      throw new Error("Could not create snapshot link.");
    }
    const url = `${window.location.origin}${window.location.pathname}?snapshot=${encodeURIComponent(created.id)}`;
    setNotice("Snapshot link created.");
    return url;
  }, [banterMode, effectiveShowName]);

  const handleStartLiveRoom = useCallback(async (): Promise<string | null> => {
    setIsCreatingRoom(true);
    try {
      const portableTracks = sanitizePortableTracks(tracksRef.current);
      const created = await createLiveRoomSmart({
        showName: effectiveShowName,
        banterMode,
        tracks: portableTracks,
        currentIndex: indexRef.current,
        phase: phaseRef.current,
        isPlaying: isPlayingRef.current,
        currentTime: 0,
        duration: 0,
        turns: turnsRef.current,
        activeTurnIndex: 0,
        hosts: hostsRef.current,
        settings: studioSettingsRef.current,
        selectedPressings: selectedPressingsRef.current,
      });
      if (!created) {
        setNotice("Could not start Live Room.");
        return null;
      }
      setLiveRoomSession({ roomId: created.roomId, hostKey: created.hostKey });
      setLiveListenerCount(created.state?.listenerCount ?? 1);
      setNotice("Live Synced Room started.");
      return created.roomId;
    } catch {
      setNotice("Could not start Live Room.");
      return null;
    } finally {
      setIsCreatingRoom(false);
    }
  }, [banterMode, effectiveShowName]);

  const handleStopLiveRoom = useCallback(() => {
    try {
      roomWsRef.current?.close();
    } catch {
      // Ignore
    }
    roomWsRef.current = null;
    setLiveRoomSession(null);
    setLiveListenerCount(0);
    setNotice("Live Room ended.");
  }, []);

  const handleLeaveSyncedRoom = useCallback(() => {
    try {
      roomWsRef.current?.close();
    } catch {
      // Ignore
    }
    roomWsRef.current = null;
    setTunedRoomId(null);
    setLiveListenerCount(0);
    if (typeof window !== "undefined") {
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.hash,
      );
    }
    setNotice("Switched to local booth control.");
  }, []);

  const handleShareCurrentStation = useCallback(async () => {
    setIsShareModalOpen(true);
  }, []);

  const handleShareSavedStation = useCallback(
    async (station: SavedStation) => {
      try {
        const created = await createStationSnapshotSmart({
          showName: station.showName,
          banterMode: station.banterMode,
          tracks: sanitizePortableTracks(station.tracks),
          hosts: station.hosts,
          settings: station.settings,
        });
        if (!created?.id) {
          setNotice("Could not create station share link.");
          return;
        }
        const url = `${window.location.origin}${window.location.pathname}?snapshot=${encodeURIComponent(created.id)}`;
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(url);
        }
        setShareCopied(true);
        setNotice(`Snapshot link for "${station.name}" copied to clipboard.`);
        window.setTimeout(() => setShareCopied(false), 2400);
      } catch {
        setNotice("Could not create station share link.");
      }
    },
    [],
  );

  // Live song search for Pick Music quick input
  useEffect(() => {
    const q = quickSongInput.trim();
    if (studioView !== "input" || q.length < 2) {
      setSearchResults([]);
      setIsSearchingSongs(false);
      setSearchDropdownOpen(false);
      return;
    }

    let cancelled = false;
    setIsSearchingSongs(true);
    const timer = window.setTimeout(() => {
      void searchSongsSmart(q, 5)
        .then((found) => {
          if (cancelled) return;
          setSearchResults(found);
          setSearchDropdownOpen(found.length > 0);
        })
        .catch(() => {
          if (!cancelled) setSearchResults([]);
        })
        .finally(() => {
          if (!cancelled) setIsSearchingSongs(false);
        });
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [quickSongInput, studioView]);

  // Live song search inside Arrange crate
  useEffect(() => {
    const q = arrangeSearchQuery.trim();
    if (studioView !== "arrange" || q.length < 2) {
      setArrangeSearchResults([]);
      setIsSearchingArrange(false);
      return;
    }

    let cancelled = false;
    setIsSearchingArrange(true);
    const timer = window.setTimeout(() => {
      void searchSongsSmart(q, 5)
        .then((found) => {
          if (cancelled) return;
          setArrangeSearchResults(found);
        })
        .catch(() => {
          if (!cancelled) setArrangeSearchResults([]);
        })
        .finally(() => {
          if (!cancelled) setIsSearchingArrange(false);
        });
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [arrangeSearchQuery, studioView]);

  // Live song search inside Booth Request Drawer
  useEffect(() => {
    const q = requestQuery.trim();
    if (!isRequestOpen || studioView !== "booth" || q.length < 2) {
      setRequestResults([]);
      setIsSearchingRequests(false);
      return;
    }

    let cancelled = false;
    setIsSearchingRequests(true);
    const timer = window.setTimeout(() => {
      void searchSongsSmart(q, 5)
        .then((found) => {
          if (cancelled) return;
          setRequestResults(found);
        })
        .catch(() => {
          if (!cancelled) setRequestResults([]);
        })
        .finally(() => {
          if (!cancelled) setIsSearchingRequests(false);
        });
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isRequestOpen, requestQuery, studioView]);

  const handleAddSearchResultToText = useCallback((track: Track) => {
    vinylSfx.playSoftSwitch();
    const line = `${track.artist} - ${track.title}`;
    setSongText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${line}` : line));
    setQuickSongInput("");
    setSearchResults([]);
    setSearchDropdownOpen(false);
  }, []);

  const handleAddSearchTrackToArrange = useCallback(
    (track: Track) => {
      vinylSfx.playSoftSwitch();
      const added: Track = {
        ...track,
        id: `added-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      };
      setTracks((prev) => {
        const updated = [...prev, added];
        tracksRef.current = updated;
        return updated;
      });
      originalTracksRef.current = [...originalTracksRef.current, added];
      setArrangeSearchQuery("");
      setArrangeSearchResults([]);
      void resolveYoutubeForTrack(added);
      setNotice(`Added "${added.title}" by ${added.artist} to the crate.`);
    },
    [resolveYoutubeForTrack],
  );

  const handleQueueRequestTrack = useCallback(
    (track: Track) => {
      vinylSfx.playCrateShuffle();
      const cleanNote = requestNote.trim().slice(0, 140) || "Listener Request";
      const requestedTrack: Track = {
        ...track,
        id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        requestNote: cleanNote,
      };
      const insertAt = Math.min(tracksRef.current.length, indexRef.current + 1);
      const nextList = [...tracksRef.current];
      nextList.splice(insertAt, 0, requestedTrack);
      tracksRef.current = nextList;
      setTracks(nextList);

      void resolveYoutubeForTrack(requestedTrack);
      if (phaseRef.current === "playing-track") {
        schedulePrefetchUpcomingBreak(indexRef.current, sessionIdRef.current);
      }

      setIsRequestOpen(false);
      setRequestQuery("");
      setRequestNote("");
      setRequestResults([]);
      setNotice(
        `Queued request next: "${requestedTrack.title}" by ${requestedTrack.artist}.`,
      );
    },
    [requestNote, resolveYoutubeForTrack, schedulePrefetchUpcomingBreak],
  );

  // Sync MediaSession metadata and OS lock-screen / media-key controls
  const mediaHandlersRef = useRef({
    playPause: handleTogglePlayPause,
    next: handleSkip,
    prev: handlePreviousTrack,
    seekTo: (seconds: number) => {
      if (phaseRef.current !== "playing-track") return;
      if (activeTrackEngineRef.current === "youtube") {
        ytMonitorRef.current?.seekTo(seconds);
      } else if (audioRef.current) {
        audioRef.current.currentTime = seconds;
      }
      setCurrentTime(seconds);
    },
  });
  mediaHandlersRef.current = {
    playPause: handleTogglePlayPause,
    next: handleSkip,
    prev: handlePreviousTrack,
    seekTo: (seconds: number) => {
      if (phaseRef.current !== "playing-track") return;
      if (activeTrackEngineRef.current === "youtube") {
        ytMonitorRef.current?.seekTo(seconds);
      } else if (audioRef.current) {
        audioRef.current.currentTime = seconds;
      }
      setCurrentTime(seconds);
    },
  };

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    const ms = navigator.mediaSession;
    try {
      if (currentTrack) {
        const isBreak =
          phase === "loading-break" || phase === "playing-break";
        ms.metadata = new MediaMetadata({
          title: isBreak
            ? `${effectiveShowName} · Host Break`
            : currentTrack.title,
          artist: isBreak
            ? studioSettings.hostFormat === "solo"
              ? hostA.name
              : `${hostA.name} & ${hostB.name}`
            : currentTrack.artist,
          album: currentTrack.album || effectiveShowName,
          artwork: currentTrack.art
            ? [{ src: currentTrack.art, sizes: "512x512", type: "image/jpeg" }]
            : [],
        });
      } else {
        ms.metadata = null;
      }
      ms.playbackState = isPlaying
        ? "playing"
        : phase === "idle"
          ? "none"
          : "paused";
    } catch {
      // Ignore MediaMetadata errors in restricted contexts
    }
  }, [
    currentTrack,
    effectiveShowName,
    hostA.name,
    hostB.name,
    isPlaying,
    phase,
    studioSettings.hostFormat,
  ]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    const ms = navigator.mediaSession;
    const safeHandle = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null,
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported action handlers
      }
    };

    safeHandle("play", () => {
      if (!isPlayingRef.current) {
        void mediaHandlersRef.current.playPause();
      }
    });
    safeHandle("pause", () => {
      if (isPlayingRef.current) {
        void mediaHandlersRef.current.playPause();
      }
    });
    safeHandle("nexttrack", () => mediaHandlersRef.current.next());
    safeHandle("previoustrack", () => mediaHandlersRef.current.prev());
    safeHandle("seekto", (details) => {
      if (typeof details.seekTime === "number") {
        mediaHandlersRef.current.seekTo(details.seekTime);
      }
    });

    return () => {
      safeHandle("play", null);
      safeHandle("pause", null);
      safeHandle("nexttrack", null);
      safeHandle("previoustrack", null);
      safeHandle("seekto", null);
    };
  }, []);

  const requestMonitorFullscreen = useCallback(async () => {
    const desktopBridge =
      typeof window !== "undefined"
        ? (window as Window & { popStudioDesktop?: PopStudioDesktopBridge }).popStudioDesktop
        : undefined;

    if (desktopBridge?.setFullScreen) {
      try {
        const entered = await desktopBridge.setFullScreen(true);
        enteredDesktopFsRef.current = Boolean(entered);
        setIsNativeFullscreen(Boolean(entered));
        setFullscreenBlockedByFrame(false);
        return;
      } catch {
        enteredDesktopFsRef.current = false;
      }
    }

    if (typeof document !== "undefined" && !document.fullscreenElement) {
      const rootEl = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      try {
        if (typeof rootEl.requestFullscreen === "function") {
          await rootEl.requestFullscreen();
        } else if (typeof rootEl.webkitRequestFullscreen === "function") {
          await rootEl.webkitRequestFullscreen();
        }
      } catch {
        // Ignore permission rejections from embedded frames
      }
    }

    const active =
      typeof document !== "undefined" && Boolean(document.fullscreenElement);
    enteredNativeFsRef.current = active;
    setIsNativeFullscreen(active);
    const inIframe = typeof window !== "undefined" && window.self !== window.top;
    setFullscreenBlockedByFrame(!active && inIframe);
  }, []);

  const enterFullscreenShowcase = useCallback(async () => {
    setIsFullscreenShowcase(true);
    await requestMonitorFullscreen();
  }, [requestMonitorFullscreen]);

  const exitFullscreenShowcase = useCallback(async () => {
    setIsFullscreenShowcase(false);
    setIsNativeFullscreen(false);
    setFullscreenBlockedByFrame(false);
    enteredNativeFsRef.current = false;

    const desktopBridge =
      typeof window !== "undefined"
        ? (window as Window & { popStudioDesktop?: PopStudioDesktopBridge }).popStudioDesktop
        : undefined;
    if (desktopBridge?.setFullScreen && enteredDesktopFsRef.current) {
      enteredDesktopFsRef.current = false;
      try {
        await desktopBridge.setFullScreen(false);
      } catch {
        // Ignore desktop fullscreen exit errors
      }
    }

    if (typeof document !== "undefined" && document.fullscreenElement) {
      try {
        await document.exitFullscreen?.();
      } catch {
        // Ignore fullscreen exit errors
      }
    }
  }, []);

  const toggleFullscreenShowcase = useCallback(async () => {
    vinylSfx.playSoftSwitch();
    if (isFullscreenShowcase) {
      await exitFullscreenShowcase();
    } else {
      await enterFullscreenShowcase();
    }
  }, [enterFullscreenShowcase, exitFullscreenShowcase, isFullscreenShowcase]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsNativeFullscreen(active);
      if (active) {
        setFullscreenBlockedByFrame(false);
      } else if (enteredNativeFsRef.current) {
        enteredNativeFsRef.current = false;
        setIsFullscreenShowcase(false);
      }
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Global booth keyboard shortcuts (Space, Left/Right or J/K, M mute, L loop, F fullscreen)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (
        isHostModalOpen ||
        isCustomizerOpen ||
        isStationsModalOpen ||
        isPressingPickerOpen ||
        isJCardOpen ||
        isCallInOpen ||
        isShareModalOpen
      ) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const tag = target?.tagName ?? "";
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }

      if (event.code === "Escape" && isFullscreenShowcase) {
        event.preventDefault();
        void exitFullscreenShowcase();
        return;
      }

      if (studioView !== "booth" && studioView !== "arrange") return;

      if (event.code === "Space") {
        event.preventDefault();
        if (studioView === "booth") {
          void handleTogglePlayPause();
        } else if (studioView === "arrange" && tracksRef.current.length > 0) {
          void handleLaunchRadioFromCrate();
        }
        return;
      }

      if (studioView !== "booth") return;

      if (event.code === "ArrowRight" || event.code === "KeyJ") {
        event.preventDefault();
        handleSkip();
      } else if (event.code === "ArrowLeft" || event.code === "KeyK") {
        event.preventDefault();
        handlePreviousTrack();
      } else if (event.code === "KeyM") {
        event.preventDefault();
        toggleMute();
      } else if (event.code === "KeyL") {
        event.preventDefault();
        toggleLoop();
      } else if (event.code === "KeyF") {
        event.preventDefault();
        void toggleFullscreenShowcase();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    exitFullscreenShowcase,
    handleLaunchRadioFromCrate,
    handlePreviousTrack,
    handleSkip,
    handleTogglePlayPause,
    isCustomizerOpen,
    isFullscreenShowcase,
    isHostModalOpen,
    isStationsModalOpen,
    isPressingPickerOpen,
    isJCardOpen,
    isCallInOpen,
    isShareModalOpen,
    studioView,
    toggleFullscreenShowcase,
    toggleLoop,
    toggleMute,
  ]);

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
      if (breakKind === "station-id") {
        return `Station ID · Checking clock & conditions…`;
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
      if (activeCallIn) {
        return `Caller On Air · ${activeCallIn.callerName}`;
      }
      const label = isSolo ? `${hostA.name} on mic` : "Hosts talking";
      if (breakKind === "intro") return `${label} · Show Intro`;
      if (breakKind === "outro") return `${label} · Show Outro`;
      if (breakKind === "station-id") return `${label} · Station ID`;
      return label;
    }
    if (phase === "playing-track") {
      const base = currentTrack?.isLocalFile
        ? "Playing your file"
        : activeTrackEngine === "youtube"
          ? "Playing full song via YouTube"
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
    activeTrackEngine,
    fadeStage,
    hostA.name,
    hostB.name,
    studioSettings.hostFormat,
    effectiveShowName,
    activeCallIn,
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
    void lookupDiscArtSmart({
      artist: currentTrack.artist,
      title: currentTrack.title,
      album: currentTrack.album || "",
    })
      .then((info) => {
        if (!cancelled && info) {
          setDiscInfoByTrackId((prev) => ({
            ...prev,
            [currentTrack.id]: info as DiscArtInfo,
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
    const applyTokens = (rootEl: HTMLElement) => {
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
    };

    applyTokens(document.documentElement);
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      applyTokens(pipWindowRef.current.document.documentElement);
    }
  }, [effectivePalette]);

  const resolvedDiscInfoByTrackId = useMemo(() => {
    const out: Record<string, DiscArtInfo> = { ...discInfoByTrackId };
    for (const [trackId, variant] of Object.entries(selectedPressings)) {
      const base = discInfoByTrackId[trackId];
      out[trackId] = {
        discArtUrl: variant.artUrl ?? base?.discArtUrl ?? null,
        vinylColorHex: variant.primaryHex,
        vinylSecondaryHex: variant.secondaryHex,
        splatterColors: variant.splatterColors ?? null,
        splatterStyle: variant.splatterStyle ?? null,
        isTranslucent: variant.isTranslucent,
        vinylColorLabel: variant.label,
        pressingType: variant.pressingType,
        pressingFormat: variant.format,
        source: base?.source ?? "discogs",
        variants: base?.variants,
      };
    }
    return out;
  }, [discInfoByTrackId, selectedPressings]);

  const currentDiscInfo = currentTrack
    ? resolvedDiscInfoByTrackId[currentTrack.id] ?? null
    : null;

  const cassetteSplit = useMemo(() => computeCassetteSplit(tracks), [tracks]);
  const currentCassetteSide = getCassetteSideForIndex(currentIndex, tracks);

  const chapterByTrackIndex = useMemo(
    () => computeShowChapters(tracks),
    [tracks],
  );

  const pendingCallInByTrackId = useMemo(() => {
    const map = new Map<string, CallInNote>();
    for (const note of callInQueue) {
      if (!note.aired && note.targetTrackId !== "NEXT") {
        map.set(note.targetTrackId, note);
      }
    }
    return map;
  }, [callInQueue]);

  const nextQueuedCallIn = useMemo(
    () => callInQueue.find((n) => !n.aired && n.targetTrackId === "NEXT") ?? null,
    [callInQueue],
  );

  const miniPlayerState: MiniBroadcastState = useMemo(() => {
    const liveLine =
      phase === "playing-break" && activeTurnIndex >= 0
        ? turns[activeTurnIndex]?.text ?? null
        : null;
    const statusText = isFetchingAutoDj
      ? "Auto-DJ is picking the next wave of tracks…"
      : notice ?? statusLine;

    return {
      stationName: effectiveShowName,
      stationFrequency: studioSettings.stationFrequency || "98.4 FM",
      deckMode: studioSettings.deckMode,
      vinylColorMode: studioSettings.vinylColorMode,
      discArtUrl: currentDiscInfo?.discArtUrl ?? null,
      vinylColorHex: currentDiscInfo?.vinylColorHex ?? null,
      vinylSecondaryHex: currentDiscInfo?.vinylSecondaryHex ?? null,
      splatterColors: currentDiscInfo?.splatterColors ?? null,
      splatterStyle: currentDiscInfo?.splatterStyle ?? null,
      isTranslucent: currentDiscInfo?.isTranslucent,
      pressingType: currentDiscInfo?.pressingType ?? null,
      trackTitle: currentTrack?.title ?? effectiveShowName,
      trackArtist: currentTrack?.artist ?? "Ready on deck",
      trackAlbum: currentTrack?.album ?? "",
      trackYear: currentTrack?.year ?? "",
      trackArt: hasArt && currentTrack?.art ? currentTrack.art : null,
      trackIndex: currentIndex,
      totalTracks: tracks.length,
      phase,
      isPlaying,
      isRecordSpinning,
      currentTime,
      duration,
      activeHostSlot,
      activeHostName,
      liveLine,
      statusText,
      isOnAir: isOnAir || (phase === "playing-track" && isPlaying),
      palette: {
        canvas: effectivePalette.canvas,
        ink: effectivePalette.ink,
        muted: effectivePalette.muted,
        accent: effectivePalette.accent,
        accentInk: effectivePalette.accentInk,
        accent2: effectivePalette.accent2,
        border: effectivePalette.border,
        glow: effectivePalette.glow,
        progressFrom: effectivePalette.progressFrom,
        progressTo: effectivePalette.progressTo,
        isDarkAmbient: effectivePalette.isDarkAmbient,
      },
    };
  }, [
    effectiveShowName,
    studioSettings.stationFrequency,
    studioSettings.deckMode,
    studioSettings.vinylColorMode,
    currentDiscInfo?.discArtUrl,
    currentDiscInfo?.vinylColorHex,
    currentDiscInfo?.vinylSecondaryHex,
    currentDiscInfo?.splatterColors,
    currentDiscInfo?.splatterStyle,
    currentDiscInfo?.isTranslucent,
    currentDiscInfo?.pressingType,
    currentTrack,
    hasArt,
    currentIndex,
    tracks.length,
    phase,
    isPlaying,
    isRecordSpinning,
    currentTime,
    duration,
    activeHostSlot,
    activeHostName,
    activeTurnIndex,
    turns,
    isFetchingAutoDj,
    notice,
    statusLine,
    isOnAir,
    effectivePalette,
  ]);

  const closeDetachedPlayer = useCallback((focusMain = false) => {
    const pipWin = pipWindowRef.current;
    pipWindowRef.current = null;
    if (pipWin && !pipWin.closed) {
      try {
        pipWin.close();
      } catch {
        // Ignore close error
      }
    }
    setPipContainer(null);

    const bridge = (
      window as Window & { popStudioDesktop?: PopStudioDesktopBridge }
    ).popStudioDesktop?.miniPlayer;
    if (bridge) {
      void bridge.close(focusMain);
    } else if (focusMain) {
      try {
        window.focus();
      } catch {
        // Ignore
      }
    }
    setDetachMode("none");
  }, []);

  const handleMiniAction = useCallback(
    (action: MiniBroadcastAction) => {
      if (action === "toggle-play") {
        void handleTogglePlayPause();
        return;
      }
      if (action === "next") {
        handleSkip();
        return;
      }
      if (action === "prev") {
        handlePreviousTrack();
        return;
      }
      if (action === "cycle-deck") {
        const order: PlayerDeckMode[] = ["vinyl", "cassette", "cd"];
        const currentIdx = order.indexOf(studioSettingsRef.current.deckMode);
        const nextMode = order[(currentIdx + 1) % order.length];
        handleChangeDeckMode(nextMode);
        return;
      }
      if (action === "dock") {
        closeDetachedPlayer(true);
        return;
      }
      if (action === "close") {
        closeDetachedPlayer(false);
      }
    },
    [
      closeDetachedPlayer,
      handleChangeDeckMode,
      handlePreviousTrack,
      handleSkip,
      handleTogglePlayPause,
    ],
  );

  const miniActionHandlerRef = useRef(handleMiniAction);
  miniActionHandlerRef.current = handleMiniAction;

  const handleToggleDetach = useCallback(async () => {
    vinylSfx.playSoftSwitch();
    if (detachMode !== "none") {
      closeDetachedPlayer(true);
      return;
    }

    const desktopMini = (
      window as Window & { popStudioDesktop?: PopStudioDesktopBridge }
    ).popStudioDesktop?.miniPlayer;

    if (desktopMini) {
      desktopMini.sendState(miniPlayerState);
      const opened = await desktopMini.open();
      if (opened) {
        lastMiniIpcSentAtRef.current = Date.now();
        setDetachMode("desktop");
        return;
      }
    }

    const docPip = (
      window as unknown as {
        documentPictureInPicture?: {
          requestWindow?: (opts: {
            width: number;
            height: number;
          }) => Promise<Window>;
        };
      }
    ).documentPictureInPicture;

    if (docPip?.requestWindow) {
      try {
        const pipWin = await docPip.requestWindow({
          width: 420,
          height: 188,
        });
        pipWin.document.title = `${effectiveShowName} · POP Studio`;
        pipWin.document.body.style.margin = "0";
        pipWin.document.body.style.overflow = "hidden";

        // Copy stylesheets into the Picture-in-Picture document
        for (const styleSheet of Array.from(document.styleSheets)) {
          try {
            const cssText = Array.from(styleSheet.cssRules)
              .map((rule) => rule.cssText)
              .join("\n");
            const styleEl = pipWin.document.createElement("style");
            styleEl.textContent = cssText;
            pipWin.document.head.appendChild(styleEl);
          } catch {
            if (styleSheet.href) {
              const linkEl = pipWin.document.createElement("link");
              linkEl.rel = "stylesheet";
              linkEl.href = styleSheet.href;
              pipWin.document.head.appendChild(linkEl);
            }
          }
        }

        const pipRootEl = pipWin.document.documentElement;
        pipRootEl.dataset.ambient = effectivePalette.isDarkAmbient
          ? "dark"
          : "light";
        const rootStyle = pipRootEl.style;
        rootStyle.setProperty("--ps-canvas", effectivePalette.canvas);
        rootStyle.setProperty("--ps-ink", effectivePalette.ink);
        rootStyle.setProperty("--ps-muted", effectivePalette.muted);
        rootStyle.setProperty("--ps-accent", effectivePalette.accent);
        rootStyle.setProperty("--ps-accent-ink", effectivePalette.accentInk);
        rootStyle.setProperty("--ps-accent-2", effectivePalette.accent2);
        rootStyle.setProperty("--ps-border", effectivePalette.border);
        rootStyle.setProperty("--ps-glow", effectivePalette.glow);
        rootStyle.setProperty(
          "--ps-progress-from",
          effectivePalette.progressFrom,
        );
        rootStyle.setProperty("--ps-progress-to", effectivePalette.progressTo);

        pipWin.addEventListener("pagehide", () => {
          pipWindowRef.current = null;
          setPipContainer(null);
          setDetachMode("none");
        });

        pipWindowRef.current = pipWin;
        setPipContainer(pipWin.document.body);
        setDetachMode("pip");
        return;
      } catch {
        // Fall through to floating in-app mini deck if PiP is blocked (e.g. iframe)
      }
    }

    setDetachMode("floating");
    setNotice(
      "Opened draggable mini deck (your browser blocked an external pop-out window here).",
    );
  }, [
    closeDetachedPlayer,
    detachMode,
    effectivePalette,
    effectiveShowName,
    miniPlayerState,
  ]);

  // Listen to actions & close events coming back from the detached Electron mini window
  useEffect(() => {
    const desktopMini = (
      window as Window & { popStudioDesktop?: PopStudioDesktopBridge }
    ).popStudioDesktop?.miniPlayer;
    if (!desktopMini) return;

    const offAction = desktopMini.onAction((action) => {
      miniActionHandlerRef.current(action);
    });
    const offClosed = desktopMini.onClosed(() => {
      setDetachMode((prev) => (prev === "desktop" ? "none" : prev));
    });

    return () => {
      offAction();
      offClosed();
    };
  }, []);

  // Push live state snapshots to the detached Electron mini window (throttled for progress ticks)
  useEffect(() => {
    if (detachMode !== "desktop") return;
    const desktopMini = (
      window as Window & { popStudioDesktop?: PopStudioDesktopBridge }
    ).popStudioDesktop?.miniPlayer;
    if (!desktopMini) return;

    const signature = [
      miniPlayerState.deckMode,
      miniPlayerState.trackTitle,
      miniPlayerState.trackArtist,
      miniPlayerState.phase,
      miniPlayerState.isPlaying,
      miniPlayerState.isRecordSpinning,
      miniPlayerState.activeHostName ?? "",
      miniPlayerState.liveLine ?? "",
      miniPlayerState.statusText,
      miniPlayerState.palette.accent,
      miniPlayerState.vinylColorHex ?? "",
      miniPlayerState.vinylSecondaryHex ?? "",
      miniPlayerState.pressingType ?? "",
      (miniPlayerState.splatterColors ?? []).join(","),
      miniPlayerState.splatterStyle ?? "",
      miniPlayerState.isTranslucent ? "1" : "0",
      miniPlayerState.trackArt ?? "",
    ].join("|");

    const now = Date.now();
    const signatureChanged = signature !== lastMiniSignatureRef.current;
    const elapsed = now - lastMiniIpcSentAtRef.current;

    if (signatureChanged || elapsed >= 380) {
      lastMiniSignatureRef.current = signature;
      lastMiniIpcSentAtRef.current = now;
      desktopMini.sendState(miniPlayerState);
      return;
    }

    const timer = window.setTimeout(() => {
      lastMiniSignatureRef.current = signature;
      lastMiniIpcSentAtRef.current = Date.now();
      desktopMini.sendState(miniPlayerState);
    }, Math.max(40, 380 - elapsed));

    return () => window.clearTimeout(timer);
  }, [detachMode, miniPlayerState]);

  // Close detached window & fullscreen showcase cleanly if user leaves the Broadcast Booth or unmounts
  useEffect(() => {
    if (studioView !== "booth") {
      if (detachMode !== "none") {
        closeDetachedPlayer(false);
      }
      if (isFullscreenShowcase) {
        void exitFullscreenShowcase();
      }
    }
  }, [
    studioView,
    detachMode,
    closeDetachedPlayer,
    isFullscreenShowcase,
    exitFullscreenShowcase,
  ]);

  useEffect(() => {
    return () => {
      closeDetachedPlayer(false);
    };
  }, [closeDetachedPlayer]);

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

      {/* Background tab visibility watchdog: keeps audio/YouTube playing and syncs time when tab switches */}
      <audio
        ref={keepaliveAudioRef}
        loop
        playsInline
        preload="auto"
        aria-hidden="true"
        className="sr-only"
      />

      <audio
        ref={audioRef}
        crossOrigin="anonymous"
        preload="auto"
        playsInline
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
        onPause={() => {
          const audio = audioRef.current;
          if (
            !audio ||
            audio.ended ||
            !intendedPlayingRef.current ||
            isSkippingFadeRef.current
          ) {
            return;
          }
          const isActiveAudioPhase =
            (phaseRef.current === "playing-track" &&
              activeTrackEngineRef.current === "audio") ||
            (phaseRef.current === "playing-break" && speechTurnIndex === null);
          if (!isActiveAudioPhase) return;
          if (audioRecoveryTimerRef.current !== null) {
            window.clearTimeout(audioRecoveryTimerRef.current);
          }
          audioRecoveryTimerRef.current = window.setTimeout(() => {
            audioRecoveryTimerRef.current = null;
            const currentEl = audioRef.current;
            if (
              currentEl &&
              currentEl.paused &&
              !currentEl.ended &&
              intendedPlayingRef.current
            ) {
              void currentEl.play().catch(() => {});
            }
          }, 150);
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

      {/* Clean 3-Zone Pastel Toolbar Header */}
      <header className="sticky top-0 z-20 border-b liquid-glass-bar">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-3">
          {/* Left: Station Mark & Live Status */}
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (studioView === "booth") {
                  handleReturnToCrate();
                }
                vinylSfx.playSoftSwitch();
                setNotice(null);
                setStudioView("start");
              }}
              aria-label="Return to POP Studio start screen"
              className="flex items-center gap-2.5 min-w-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
            >
              <span className="font-display text-[17px] font-semibold tracking-tight text-[var(--ps-ink)] whitespace-nowrap max-w-[140px] sm:max-w-[200px] truncate">
                {studioSettings.stationName.trim() || "POP Studio"}
              </span>
            </button>
            <div
              role="status"
              aria-live="polite"
              className="hidden sm:inline-flex items-center gap-1.5 pl-2.5 border-l border-[var(--ps-border)] text-[11px] font-medium text-[var(--ps-muted)] whitespace-nowrap shrink-0"
            >
              {isOnAir && (
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full bg-[#FA2D48]"
                />
              )}
              <span className={isOnAir ? "text-[var(--ps-ink)] font-semibold" : ""}>
                {isOnAir ? "On Air" : "Standby"}
              </span>
            </div>
          </div>

          {/* Center: Signature Obsidian Capsule View Switcher */}
          <nav
            aria-label="Studio workspace views"
            className="hidden md:flex items-center gap-0.5 p-1 rounded-full obsidian-dock shrink-0"
          >
            <button
              type="button"
              onClick={() => {
                if (studioView === "booth") {
                  handleReturnToCrate();
                }
                vinylSfx.playSoftSwitch();
                setNotice(null);
                setStudioView("start");
              }}
              className={
                studioView === "start"
                  ? "inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white text-[#111318] text-xs font-semibold shadow-sm whitespace-nowrap shrink-0"
                  : "inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium text-white/75 hover:text-white transition-colors whitespace-nowrap shrink-0"
              }
            >
              <Home className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isDesktopApp ? "Start Menu" : "Home"}</span>
            </button>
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
                  ? "px-3.5 py-1.5 rounded-full bg-white text-[#111318] text-xs font-semibold shadow-sm whitespace-nowrap shrink-0"
                  : "px-3.5 py-1.5 rounded-full text-xs font-medium text-white/75 hover:text-white transition-colors whitespace-nowrap shrink-0"
              }
            >
              Pick Music
            </button>
            {tracks.length > 0 && (
              <>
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
                      ? "px-3.5 py-1.5 rounded-full bg-white text-[#111318] text-xs font-semibold shadow-sm whitespace-nowrap shrink-0"
                      : "px-3.5 py-1.5 rounded-full text-xs font-medium text-white/75 hover:text-white transition-colors whitespace-nowrap shrink-0"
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
                      ? "px-3.5 py-1.5 rounded-full bg-white text-[#111318] text-xs font-semibold shadow-sm whitespace-nowrap shrink-0"
                      : "px-3.5 py-1.5 rounded-full text-xs font-medium text-white/75 hover:text-white transition-colors whitespace-nowrap shrink-0"
                  }
                >
                  On Air
                </button>
              </>
            )}
          </nav>

          {/* Right: Crisp Capsule Toolbar Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                vinylSfx.playSoftSwitch();
                setIsStationsModalOpen(true);
              }}
              aria-label={`Saved stations and share links (${savedStations.length} saved)`}
              title="Saved Stations & Share Links"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--ps-ink)] liquid-glass-control rounded-full whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
            >
              <Bookmark className="w-3.5 h-3.5 text-[var(--ps-muted)] shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">
                {savedStations.length > 0
                  ? `Stations (${savedStations.length})`
                  : "Stations"}
              </span>
            </button>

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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--ps-ink)] liquid-glass-control rounded-full whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--ps-ink)] liquid-glass-control rounded-full whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--ps-ink)] liquid-glass-control rounded-full whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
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
          studioView === "start" || studioView === "input"
            ? "relative z-10 flex-1 max-w-[1160px] w-full mx-auto px-4 sm:px-8 py-6 sm:py-10"
            : "relative z-10 flex-1 max-w-[1160px] w-full mx-auto px-4 sm:px-8 py-6 sm:py-8 pb-24"
        }
      >
        {studioView === "booth" && (tunedRoomId !== null || liveRoomSession !== null) && (
          <div className="mb-4 px-4 py-2 rounded-2xl liquid-glass-surface flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0"
              />
              <span className="font-semibold text-[var(--ps-ink)] truncate">
                {tunedRoomId !== null ? "Live Synced Room" : "Broadcasting Live"}
              </span>
              <span className="text-[var(--ps-muted)] font-mono tabular-nums whitespace-nowrap">
                · {liveListenerCount} {liveListenerCount === 1 ? "listening" : "listening"}
              </span>
            </div>
            {tunedRoomId !== null ? (
              <button
                type="button"
                onClick={handleLeaveSyncedRoom}
                className="px-3 py-1 rounded-full liquid-glass-control text-[11px] font-semibold text-[var(--ps-ink)] whitespace-nowrap shrink-0"
              >
                Leave &amp; Keep
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  vinylSfx.playSoftSwitch();
                  setIsShareModalOpen(true);
                }}
                className="px-3 py-1 rounded-full liquid-glass-control text-[11px] font-semibold text-[var(--ps-ink)] whitespace-nowrap shrink-0"
              >
                Room Link
              </button>
            )}
          </div>
        )}

        <AnimatePresence mode="wait">
          {studioView === "start" ? (
            <StartExperience
              studioSettings={studioSettings}
              hosts={hosts}
              showName={showName}
              prefersReducedMotion={prefersReducedMotion}
              onEnterStudio={() => {
                vinylSfx.playSoftSwitch();
                setNotice(null);
                setStudioView("input");
              }}
            />
          ) : studioView === "input" ? (
            <motion.section
              key="setup-crate"
              aria-label="Broadcast crate prep"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-6"
            >
              {/* Studio Prep Header */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-[var(--ps-muted)]">
                    Studio Crate Prep · {studioSettings.stationFrequency || "98.4 FM"} ·{" "}
                    {studioSettings.hostFormat === "solo"
                      ? hostA.name
                      : `${hostA.name} & ${hostB.name}`}
                  </p>
                  <h1 className="mt-1.5 font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--ps-ink)] leading-[1.1] [text-wrap:balance]">
                    Build tonight&apos;s broadcast crate.
                  </h1>
                </div>

                {tracks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      vinylSfx.playSoftSwitch();
                      setStudioView("arrange");
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-full liquid-glass-control text-xs font-semibold text-[var(--ps-ink)] whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    <ListMusic className="w-3.5 h-3.5 text-[var(--ps-muted)]" aria-hidden="true" />
                    <span>Return to Crate ({tracks.length})</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                {/* Left: 7-col Studio Crate Builder */}
                <div className="lg:col-span-7 liquid-glass-surface rounded-[28px] p-5 sm:p-7 flex flex-col justify-between gap-5">
                  <div className="space-y-5">
                    <CrateOrbAssistant
                      stationName={studioSettings.stationName}
                      prefersReducedMotion={prefersReducedMotion}
                      rundownSeeds={
                        tracks.length > 0
                          ? tracks
                              .slice(0, 3)
                              .map((t) => `${t.artist} - ${t.title}`)
                          : songText
                              .split(/\r?\n/)
                              .map((line) => line.trim())
                              .filter(
                                (line) =>
                                  line.length > 0 && !/^https?:\/\//i.test(line),
                              )
                              .slice(0, 3)
                      }
                      onApplyTracks={handleApplyOrbTracks}
                      onAppendToRundown={handleAppendOrbLines}
                    />

                    {/* Source Mode Capsule Tabs */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div
                        role="tablist"
                        aria-label="Music input source"
                        className="inline-flex items-center gap-0.5 p-1 rounded-full obsidian-dock"
                      >
                        {(
                          [
                            { id: "tracklist", label: "Tracklist & Links" },
                            { id: "local", label: "Local Audio" },
                            { id: "curated", label: "Starter Crates" },
                          ] as const
                        ).map((tab) => {
                          const active = crateSourceTab === tab.id;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              role="tab"
                              aria-selected={active}
                              onClick={() => {
                                vinylSfx.playSoftSwitch();
                                setCrateSourceTab(tab.id);
                              }}
                              className={
                                active
                                  ? "px-3.5 py-1.5 rounded-full bg-white text-[#111318] text-xs font-semibold shadow-sm whitespace-nowrap shrink-0"
                                  : "px-3.5 py-1.5 rounded-full text-xs font-medium text-white/75 hover:text-white transition-colors whitespace-nowrap shrink-0"
                              }
                            >
                              {tab.label}
                            </button>
                          );
                        })}
                      </div>

                      <span className="text-xs font-mono tabular-nums text-[var(--ps-muted)]">
                        {Math.min(lineCount, 50)} / 50 queued
                      </span>
                    </div>

                    {crateSourceTab === "tracklist" ? (
                      <div className="space-y-4">
                        {/* Quick single-song crate entry with live catalog search */}
                        <div className="relative">
                          <div className="flex items-center gap-2">
                            <div className="relative flex-1 min-w-0">
                              <Search
                                className="w-3.5 h-3.5 text-[var(--ps-muted)]/70 pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
                                aria-hidden="true"
                              />
                              <input
                                type="text"
                                value={quickSongInput}
                                onChange={(e) => setQuickSongInput(e.target.value)}
                                onFocus={() => {
                                  if (searchResults.length > 0) {
                                    setSearchDropdownOpen(true);
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    setSearchDropdownOpen(false);
                                    handleAddQuickSong();
                                  } else if (e.key === "Escape") {
                                    setSearchDropdownOpen(false);
                                  }
                                }}
                                placeholder="Search or quick add (e.g. Smooth Operator Sade)"
                                aria-label="Search catalog or quick add a song and artist"
                                className="w-full rounded-2xl liquid-glass-subtle pl-9 pr-3.5 py-2.5 text-sm text-[var(--ps-ink)] placeholder:text-[var(--ps-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setSearchDropdownOpen(false);
                                handleAddQuickSong();
                              }}
                              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full liquid-glass-control text-xs font-semibold text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Add Track</span>
                            </button>
                          </div>

                          {searchDropdownOpen && (isSearchingSongs || searchResults.length > 0) && (
                            <div
                              role="listbox"
                              aria-label="Matching songs"
                              className="mt-2 rounded-2xl liquid-glass-surface shadow-xl overflow-hidden divide-y divide-[var(--ps-border)]"
                            >
                              {isSearchingSongs && searchResults.length === 0 ? (
                                <p className="px-3.5 py-2.5 text-xs text-[var(--ps-muted)]">
                                  Searching catalog…
                                </p>
                              ) : (
                                searchResults.map((result) => (
                                  <button
                                    key={result.id}
                                    type="button"
                                    onClick={() => handleAddSearchResultToText(result)}
                                    className="w-full px-3.5 py-2.5 flex items-center gap-3 text-left hover:bg-black/[0.03] transition-colors"
                                  >
                                    <div className="w-8 h-8 rounded-xl overflow-hidden liquid-glass-subtle shrink-0 flex items-center justify-center">
                                      {result.art ? (
                                        <img
                                          src={result.art}
                                          alt=""
                                          referrerPolicy="no-referrer"
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <Disc3 className="w-3.5 h-3.5 text-[var(--ps-muted)]" aria-hidden="true" />
                                      )}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <p className="text-xs font-medium text-[var(--ps-ink)] truncate">
                                        {result.title}
                                      </p>
                                      <p className="text-[11px] text-[var(--ps-muted)] truncate">
                                        {result.artist}
                                        {result.year ? ` · ${result.year}` : ""}
                                      </p>
                                    </div>
                                    <span className="text-[11px] font-semibold text-[var(--ps-ink)] shrink-0">
                                      + Add
                                    </span>
                                  </button>
                                ))
                              )}
                            </div>
                          )}
                        </div>

                        <div>
                          <div className="flex items-center justify-between gap-3 mb-1.5">
                            <label
                              htmlFor="playlist-textarea"
                              className="text-xs font-semibold text-[var(--ps-ink)]"
                            >
                              Show Rundown Sheet
                            </label>
                            {songText.trim() && (
                              <button
                                type="button"
                                onClick={() => setSongText("")}
                                className="text-[11px] font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] transition-colors"
                              >
                                Clear list
                              </button>
                            )}
                          </div>

                          <textarea
                            id="playlist-textarea"
                            rows={8}
                            value={songText}
                            onChange={(e) => setSongText(e.target.value)}
                            placeholder="Daft Punk - Get Lucky&#10;Get Lucky by Daft Punk&#10;Fleetwood Mac Dreams&#10;https://open.spotify.com/playlist/..."
                            className="w-full rounded-2xl liquid-glass-subtle px-4 py-3 text-sm leading-relaxed text-[var(--ps-ink)] placeholder:text-[var(--ps-muted)]/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)] studio-scroll resize-y"
                          />
                          <p className="mt-2 text-xs text-[var(--ps-muted)]">
                            Write any line with both song name and artist in any order, or paste public Spotify / Apple Music links.
                          </p>
                          {lineCount > 50 && (
                            <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400">
                              Only the first 50 lines will be queued for this broadcast.
                            </p>
                          )}
                        </div>
                      </div>
                    ) : crateSourceTab === "local" ? (
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setIsDraggingAudio(true);
                        }}
                        onDragLeave={() => setIsDraggingAudio(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setIsDraggingAudio(false);
                          const droppedFiles = Array.from(e.dataTransfer.files ?? []);
                          if (droppedFiles.length > 0) {
                            void processLocalAudioFiles(droppedFiles);
                          }
                        }}
                        className={
                          isDraggingAudio
                            ? "rounded-[24px] border-2 border-dashed border-[var(--ps-accent)] bento-lavender p-8 sm:p-10 text-center transition-colors"
                            : "rounded-[24px] border-2 border-dashed border-[var(--ps-border)] liquid-glass-subtle p-8 sm:p-10 text-center transition-colors"
                        }
                      >
                        <div className="w-12 h-12 mx-auto rounded-2xl liquid-glass-control flex items-center justify-center text-[var(--ps-ink)]">
                          <Upload className="w-5 h-5" aria-hidden="true" />
                        </div>
                        <h2 className="mt-4 font-display text-lg font-semibold text-[var(--ps-ink)]">
                          Drop your music folder or audio tracks here
                        </h2>
                        <p className="mt-1.5 text-xs sm:text-sm text-[var(--ps-muted)] max-w-md mx-auto">
                          Play full-length MP3, M4A, WAV, FLAC, or OGG files straight from your computer while your hosts pull album art and stories automatically.
                        </p>
                        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                          <button
                            type="button"
                            disabled={isBuildingPlaylist}
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] text-sm font-semibold transition-colors disabled:opacity-60"
                          >
                            <Upload className="w-4 h-4" aria-hidden="true" />
                            <span>
                              {isBuildingPlaylist
                                ? "Reading tracks…"
                                : "Choose Audio Files"}
                            </span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {STARTER_CRATES.map((crate, crateIdx) => {
                          const bentoVariants = [
                            "bento-lavender",
                            "bento-amber",
                            "bento-sky",
                            "bento-mint",
                          ] as const;
                          const bentoClass =
                            bentoVariants[crateIdx % bentoVariants.length];
                          return (
                            <button
                              key={crate.id}
                              type="button"
                              disabled={isBuildingPlaylist}
                              onClick={() => {
                                const text = crate.songs.join("\n");
                                setSongText(text);
                                void handleBuildPlaylist(text);
                              }}
                              className={`group text-left p-4 rounded-[24px] ${bentoClass} hover:scale-[1.01] transition-transform flex flex-col justify-between gap-3 disabled:opacity-60`}
                            >
                              <div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-display text-base font-semibold">
                                    {crate.title}
                                  </span>
                                  <span className="text-[11px] font-mono tabular-nums opacity-75 shrink-0">
                                    {crate.songs.length} tracks
                                  </span>
                                </div>
                                <p className="mt-1 text-xs opacity-80">
                                  {crate.subtitle}
                                </p>
                              </div>
                              <div className="text-[11px] opacity-75 truncate border-t border-black/10 pt-2">
                                {crate.songs.slice(0, 3).join(" · ")}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {notice && (
                      <div
                        role="alert"
                        className="rounded-2xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs sm:text-sm text-[var(--ps-ink)]"
                      >
                        {notice}
                      </div>
                    )}
                  </div>

                  {/* Primary Crate Actions */}
                  <div className="pt-4 border-t border-[var(--ps-border)] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <motion.button
                        type="button"
                        whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                        disabled={isBuildingPlaylist}
                        onClick={() => handleBuildPlaylist()}
                        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] font-semibold text-sm disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)] focus-visible:ring-offset-2"
                      >
                        <ListMusic className="w-4 h-4" aria-hidden="true" />
                        <span>
                          {isBuildingPlaylist ? "Loading tracks…" : "Build Broadcast"}
                        </span>
                      </motion.button>

                      <button
                        type="button"
                        disabled={isBuildingPlaylist}
                        onClick={() => {
                          setSongText(SAMPLE_SONGS);
                          void handleBuildPlaylist(SAMPLE_SONGS);
                        }}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full liquid-glass-control text-sm font-medium text-[var(--ps-ink)] disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[var(--ps-muted)]" aria-hidden="true" />
                        <span>Spin Sample Mix</span>
                      </button>
                    </div>

                    {crateSourceTab !== "local" && (
                      <button
                        type="button"
                        disabled={isBuildingPlaylist}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] transition-colors whitespace-nowrap shrink-0"
                      >
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Or upload MP3 / WAV files</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Right: 5-col Photo-Top + White Sheet Booth Rig Card */}
                <aside className="lg:col-span-5 liquid-glass-surface rounded-[28px] overflow-hidden flex flex-col">
                  {/* Top Photo Hero */}
                  <div className="relative aspect-[16/10] bg-black/15 shrink-0">
                    <img
                      src={
                        studioSettings.deckMode === "cassette"
                          ? showcaseCassetteDeckImg
                          : showcaseVinylBoothImg
                      }
                      alt={
                        studioSettings.deckMode === "cassette"
                          ? "Cassette deck hardware preview"
                          : "Vinyl turntable booth preview"
                      }
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent"
                    />
                    <div className="absolute bottom-8 left-5 right-5 flex items-end justify-between gap-2 text-white">
                      <div>
                        <div className="text-[11px] font-medium text-white/75">
                          Active Hardware
                        </div>
                        <div className="font-display text-lg font-semibold leading-tight">
                          {studioSettings.deckMode === "cassette"
                            ? "Cassette Tape Deck"
                            : studioSettings.deckMode === "cd"
                              ? "Top-Loading CD Player"
                              : "Vinyl Turntable"}
                        </div>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-white/85">
                        {studioSettings.stationFrequency || "98.4 FM"}
                      </span>
                    </div>
                  </div>

                  {/* Overlapping White Sheet */}
                  <div className="relative -mt-5 rounded-t-[26px] liquid-glass-surface border-0 shadow-none p-5 sm:p-6 flex-1 flex flex-col justify-between gap-5">
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium text-[var(--ps-muted)]">
                            Station Deck Rig
                          </div>
                          <div className="font-display text-lg font-semibold text-[var(--ps-ink)] truncate">
                            {effectiveShowName}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            vinylSfx.playSoftSwitch();
                            setIsCustomizerOpen(true);
                          }}
                          className="px-3.5 py-1.5 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                        >
                          Studio Setup
                        </button>
                      </div>

                      {/* 3 Pastel Stat Tiles */}
                      <div className="grid grid-cols-3 gap-2">
                        <div className="bento-mint rounded-2xl p-3">
                          <div className="text-[10px] font-medium opacity-75">
                            Deck
                          </div>
                          <div className="mt-1 font-display text-sm font-semibold truncate">
                            {studioSettings.deckMode === "cassette"
                              ? "Cassette"
                              : studioSettings.deckMode === "cd"
                                ? "CD Player"
                                : "Vinyl"}
                          </div>
                        </div>
                        <div className="bento-sky rounded-2xl p-3">
                          <div className="text-[10px] font-medium opacity-75">
                            Hosts
                          </div>
                          <div className="mt-1 font-display text-sm font-semibold truncate">
                            {studioSettings.hostFormat === "solo"
                              ? hostA.name
                              : `${hostA.name} & ${hostB.name}`}
                          </div>
                        </div>
                        <div className="bento-amber rounded-2xl p-3">
                          <div className="text-[10px] font-medium opacity-75">
                            Audio
                          </div>
                          <div className="mt-1 font-display text-sm font-semibold truncate">
                            {studioSettings.youtubeFullSongs ? "Full (YT)" : "30s"}
                          </div>
                        </div>
                      </div>

                      {/* Quick 3-Deck Picker */}
                      <div>
                        <div className="text-xs font-medium text-[var(--ps-muted)] mb-2">
                          Player Deck Look
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {(
                            [
                              { id: "vinyl", label: "Vinyl", icon: Disc3 },
                              { id: "cassette", label: "Cassette", icon: CassetteTape },
                              { id: "cd", label: "CD", icon: Disc },
                            ] as const
                          ).map((deck) => {
                            const Icon = deck.icon;
                            const active = studioSettings.deckMode === deck.id;
                            return (
                              <button
                                key={deck.id}
                                type="button"
                                onClick={() => handleChangeDeckMode(deck.id)}
                                className={
                                  active
                                    ? "flex flex-col items-center justify-center gap-1 py-2 px-2 rounded-2xl bg-[var(--ps-accent)] text-[var(--ps-accent-ink)] text-[11px] font-semibold shadow-sm"
                                    : "flex flex-col items-center justify-center gap-1 py-2 px-2 rounded-2xl liquid-glass-control text-[11px] font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)]"
                                }
                              >
                                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                                <span className="truncate max-w-full">{deck.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Co-Host & Pacing Summary */}
                    <div className="space-y-3 pt-4 border-t border-[var(--ps-border)]">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium text-[var(--ps-muted)]">
                            On-Air Lineup
                          </div>
                          <div className="text-sm font-semibold text-[var(--ps-ink)] truncate">
                            {studioSettings.hostFormat === "solo"
                              ? `${hostA.name} (Solo)`
                              : `${hostA.name} & ${hostB.name}`}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            vinylSfx.playSoftSwitch();
                            setIsHostModalOpen(true);
                          }}
                          className="px-3.5 py-1.5 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                        >
                          Change Hosts
                        </button>
                      </div>

                      <div>
                        <div className="text-xs font-medium text-[var(--ps-muted)] mb-1.5">
                          Song Source Mode
                        </div>
                        <div
                          role="radiogroup"
                          aria-label="Song playback length mode"
                          className="grid grid-cols-2 p-1 rounded-full obsidian-dock"
                        >
                          <button
                            type="button"
                            role="radio"
                            aria-checked={studioSettings.youtubeFullSongs}
                            onClick={() => handleToggleYoutubeFullSongs(true)}
                            className={
                              studioSettings.youtubeFullSongs
                                ? "inline-flex items-center justify-center gap-1.5 py-1.5 rounded-full bg-white text-[#111318] text-xs font-semibold shadow-sm"
                                : "inline-flex items-center justify-center gap-1.5 py-1.5 rounded-full text-xs font-medium text-white/75 hover:text-white"
                            }
                          >
                            <Youtube className="w-3.5 h-3.5 text-[#FF0000]" aria-hidden="true" />
                            <span>Full Songs (YT)</span>
                          </button>
                          <button
                            type="button"
                            role="radio"
                            aria-checked={!studioSettings.youtubeFullSongs}
                            onClick={() => handleToggleYoutubeFullSongs(false)}
                            className={
                              !studioSettings.youtubeFullSongs
                                ? "py-1.5 rounded-full bg-white text-[#111318] text-xs font-semibold shadow-sm"
                                : "py-1.5 rounded-full text-xs font-medium text-white/75 hover:text-white"
                            }
                          >
                            30s Previews
                          </button>
                        </div>
                      </div>

                      <div>
                        <div className="text-xs font-medium text-[var(--ps-muted)] mb-1.5">
                          Commentary Pacing
                        </div>
                        <div
                          role="radiogroup"
                          aria-label="Commentary frequency"
                          className="grid grid-cols-3 p-1 rounded-full obsidian-dock"
                        >
                          {(
                            [
                              { value: "every", label: "Every song" },
                              { value: "three", label: "Every 3" },
                              { value: "chill", label: "Chill" },
                            ] as const
                          ).map((opt) => {
                            const selected = banterMode === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                onClick={() => {
                                  vinylSfx.playSoftSwitch();
                                  setBanterMode(opt.value);
                                }}
                                className={
                                  selected
                                    ? "py-1.5 rounded-full bg-white text-[#111318] text-xs font-semibold shadow-sm"
                                    : "py-1.5 rounded-full text-xs font-medium text-white/75 hover:text-white"
                                }
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                </aside>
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
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-ink)] disabled:opacity-45 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                  >
                    <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Shuffle</span>
                  </button>

                  {tracks.some((t) => !t.isLocalFile) && (
                    <button
                      type="button"
                      onClick={() => matchFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Match MP3s</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleResetStagedOrder}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reset</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      vinylSfx.playSoftSwitch();
                      setIsStationsModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                  >
                    <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Save</span>
                  </button>

                  {portableTrackCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        vinylSfx.playSoftSwitch();
                        void handleShareCurrentStation();
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                    >
                      {shareCopied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                      ) : (
                        <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{shareCopied ? "Copied" : "Share"}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      vinylSfx.playSoftSwitch();
                      setNotice(null);
                      setStudioView("input");
                    }}
                    className="md:hidden px-3.5 py-2 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                  >
                    Edit songs
                  </button>

                  <motion.button
                    type="button"
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                    onClick={() => void handleLaunchRadioFromCrate()}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)] focus-visible:ring-offset-2"
                  >
                    <Radio className="w-4 h-4" aria-hidden="true" />
                    <span>Start Show</span>
                  </motion.button>
                </div>
              </div>

              {/* Compact Inline Catalog Search to Add Track Right to Crate */}
              <div className="mb-4">
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-[var(--ps-muted)]/70 pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={arrangeSearchQuery}
                    onChange={(e) => setArrangeSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        setArrangeSearchQuery("");
                        setArrangeSearchResults([]);
                      }
                    }}
                    placeholder="Search to add another song directly to this crate..."
                    aria-label="Search to add another song directly to this crate"
                    className="w-full rounded-2xl liquid-glass-surface pl-9 pr-3.5 py-2.5 text-xs sm:text-sm text-[var(--ps-ink)] placeholder:text-[var(--ps-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                  />
                </div>

                {(isSearchingArrange || arrangeSearchResults.length > 0) &&
                  arrangeSearchQuery.trim().length >= 2 && (
                    <div className="mt-2 rounded-2xl liquid-glass-surface overflow-hidden divide-y divide-[var(--ps-border)]">
                      {isSearchingArrange && arrangeSearchResults.length === 0 ? (
                        <p className="px-3.5 py-2 text-xs text-[var(--ps-muted)]">
                          Searching catalog…
                        </p>
                      ) : (
                        arrangeSearchResults.map((result) => (
                          <button
                            key={result.id}
                            type="button"
                            onClick={() => handleAddSearchTrackToArrange(result)}
                            className="w-full px-3.5 py-2.5 flex items-center gap-3 text-left hover:bg-black/[0.03] transition-colors"
                          >
                            <div className="w-8 h-8 rounded-xl overflow-hidden liquid-glass-subtle shrink-0 flex items-center justify-center">
                              {result.art ? (
                                <img
                                  src={result.art}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Disc3 className="w-3.5 h-3.5 text-[var(--ps-muted)]" aria-hidden="true" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium text-[var(--ps-ink)] truncate">
                                {result.title}
                              </p>
                              <p className="text-[11px] text-[var(--ps-muted)] truncate">
                                {result.artist}
                                {result.year ? ` · ${result.year}` : ""}
                              </p>
                            </div>
                            <span className="text-[11px] font-semibold text-[var(--ps-ink)] shrink-0">
                              + Add to Crate
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
              </div>

              {(crateNote || notice) && (
                <div className="mb-4 space-y-2">
                  {crateNote && (
                    <div className="rounded-2xl liquid-glass-surface px-4 py-2.5 text-xs text-[var(--ps-muted)]">
                      {crateNote}
                    </div>
                  )}
                  {notice && (
                    <div
                      role="status"
                      className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-2.5 text-xs text-[var(--ps-ink)]"
                    >
                      {notice}
                    </div>
                  )}
                </div>
              )}

              <div className="liquid-glass-surface rounded-[28px] overflow-hidden">
                <Reorder.Group
                  axis="y"
                  values={tracks}
                  onReorder={handleReorderStagedTracks}
                  className="divide-y divide-[var(--ps-border)]"
                >
                  {tracks.map((track, idx) => {
                    const playable = canPlayTrack(
                      track,
                      studioSettings.youtubeFullSongs,
                    );
                    const usesYoutube =
                      !track.isLocalFile &&
                      studioSettings.youtubeFullSongs &&
                      Boolean(track.youtubeId);
                    return (
                      <Reorder.Item
                        key={track.id}
                        value={track}
                        whileDrag={{
                          scale: 1.01,
                          boxShadow: "0 12px 28px rgba(0, 0, 0, 0.14)",
                        }}
                        className="group flex items-center gap-3 px-4 sm:px-5 py-3 hover:bg-black/[0.025] cursor-grab active:cursor-grabbing select-none transition-colors"
                      >
                        <GripVertical
                          className="w-4 h-4 text-[var(--ps-muted)]/60 shrink-0"
                          aria-hidden="true"
                        />

                        <span className="w-5 text-xs font-mono tabular-nums text-[var(--ps-muted)] shrink-0 text-right">
                          {idx + 1}
                        </span>

                        <div className="w-10 h-10 rounded-xl overflow-hidden liquid-glass-subtle shrink-0 flex items-center justify-center">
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
                                : usesYoutube
                                  ? " · Full song (YouTube)"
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
                            className="p-1.5 rounded-full text-[var(--ps-muted)] hover:text-[var(--ps-ink)] hover:bg-black/5 disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
                          >
                            <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            disabled={idx === tracks.length - 1}
                            onClick={() => handleMoveStagedTrack(idx, 1)}
                            aria-label={`Move ${track.title} down`}
                            className="p-1.5 rounded-full text-[var(--ps-muted)] hover:text-[var(--ps-ink)] hover:bg-black/5 disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
                          >
                            <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>

                          {tracks.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveStagedTrack(idx)}
                              aria-label={`Remove ${track.title}`}
                              className="p-1.5 rounded-full text-[var(--ps-muted)] hover:text-[#FA2D48] hover:bg-[#FA2D48]/10 transition-colors"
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
              {/* Left Stage: Now Playing Hardware Deck */}
              <section
                aria-label="Now playing"
                className="lg:col-span-7 liquid-glass-surface rounded-[28px] p-5 sm:p-8 flex flex-col items-center justify-evenly gap-3 text-center overflow-hidden"
              >
                {/* Deck Switcher & Interactive Deck Visual */}
                <div className="w-full flex flex-col items-center">
                  <PlayerDeckStage
                    deckMode={studioSettings.deckMode}
                    onChangeDeckMode={handleChangeDeckMode}
                    vinylColorMode={studioSettings.vinylColorMode}
                    discInfo={currentDiscInfo}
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
                    cassetteSide={currentCassetteSide}
                    isFlippingTape={isFlippingTape}
                    onOpenPressingPicker={() => {
                      vinylSfx.playSoftSwitch();
                      setIsPressingPickerOpen(true);
                    }}
                    onOpenJCard={() => {
                      vinylSfx.playSoftSwitch();
                      setIsJCardOpen(true);
                    }}
                    onTogglePlayPause={() => void handleTogglePlayPause()}
                    onSkip={handleSkip}
                    onJumpToTrack={handleJumpToTrack}
                    onSeek={handleSeek}
                    isDetached={detachMode !== "none"}
                    onToggleDetach={() => void handleToggleDetach()}
                    onEnterFullscreen={() => void toggleFullscreenShowcase()}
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
                      {activeHostSlot === "A" && (
                        <span
                          aria-hidden="true"
                          className="w-1.5 h-1.5 rounded-full bg-amber-500"
                        />
                      )}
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
                        {activeHostSlot === "B" && (
                          <span
                            aria-hidden="true"
                            className="w-1.5 h-1.5 rounded-full bg-teal-500"
                          />
                        )}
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

                  {/* Scrubber */}
                  <div className="mt-4 w-full">
                    <div className="group relative h-5 flex items-center">
                      <div className="w-full h-1.5 group-hover:h-2 transition-all rounded-full bg-[var(--ps-border)] overflow-hidden">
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
                          ? "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--ps-accent)] text-[var(--ps-accent-ink)] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                          : "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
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
                        aria-label="Previous track (Left Arrow or K)"
                        title="Previous track (← / K)"
                        className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--ps-ink)] hover:bg-black/[0.06] disabled:opacity-35 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                      >
                        <SkipBack className="w-5 h-5 fill-current" aria-hidden="true" />
                      </motion.button>

                      <motion.button
                        type="button"
                        whileTap={prefersReducedMotion ? undefined : { scale: 0.93 }}
                        disabled={tracks.length === 0 || phase === "loading-break"}
                        onClick={handleTogglePlayPause}
                        aria-label={
                          isPlaying
                            ? "Pause playback (Space)"
                            : "Play playback (Space)"
                        }
                        title={isPlaying ? "Pause (Space)" : "Play (Space)"}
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
                        aria-label="Skip forward (Right Arrow or J)"
                        title="Skip forward (→ / J)"
                        className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--ps-ink)] hover:bg-black/[0.06] disabled:opacity-35 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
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
                          ? "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--ps-accent)] text-[var(--ps-accent-ink)] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                          : "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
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
                        {isFetchingAutoDj
                          ? "Auto-DJ is picking the next wave of tracks…"
                          : notice ?? statusLine}
                      </motion.p>
                    </AnimatePresence>
                    {showCompleted && phase === "idle" && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleLaunchRadioFromCrate()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] text-xs font-semibold transition-colors"
                        >
                          <RotateCcw className="w-3 h-3" aria-hidden="true" />
                          <span>Replay</span>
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
                      externalVolume={
                        activeTrackEngine === "youtube" ? ytLiveVolume : null
                      }
                    />
                  </div>
                </div>
              </section>

              {/* Right Column: Clean White Sheet Sidebar (Liner Notes + Up Next) */}
              <aside
                aria-label="Liner notes and upcoming queue"
                className="lg:col-span-5 liquid-glass-surface rounded-[28px] flex flex-col overflow-hidden"
              >
                {/* Liner Notes & Host Transcript */}
                <section
                  aria-label="Host transcript"
                  className="p-5 sm:p-6 flex flex-col flex-1 min-h-[240px]"
                >
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--ps-border)]">
                    <div className="min-w-0">
                      <h2 className="font-display text-sm font-semibold text-[var(--ps-ink)]">
                        Liner Notes
                      </h2>
                      <p className="text-[11px] text-[var(--ps-muted)] truncate">
                        {breakKind === "intro" && turns.length > 0
                          ? `Show Intro · ${effectiveShowName}`
                          : breakKind === "outro" && turns.length > 0
                            ? `Show Outro · ${effectiveShowName}`
                            : breakKind === "station-id" && turns.length > 0
                              ? `Station ID · ${effectiveShowName}`
                              : isDeepDive
                                ? `Deep Dive · ${effectiveShowName}`
                                : effectiveShowName}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap justify-end shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          vinylSfx.playSoftSwitch();
                          setIsCallInOpen(true);
                        }}
                        title="Record or upload a live listener call-in"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full liquid-glass-control text-[11px] font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                      >
                        <Mic className="w-3 h-3 text-[var(--ps-muted)]" aria-hidden="true" />
                        <span>Call In</span>
                      </button>
                      {portableTrackCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            vinylSfx.playSoftSwitch();
                            setIsShareModalOpen(true);
                          }}
                          title="Share live room or snapshot link"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full liquid-glass-control text-[11px] font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                        >
                          <Share2 className="w-3 h-3 text-[var(--ps-muted)]" aria-hidden="true" />
                          <span>Share</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          vinylSfx.playSoftSwitch();
                          setIsHostModalOpen(true);
                        }}
                        className="px-2.5 py-1 rounded-full liquid-glass-control text-[11px] font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                      >
                        Hosts
                      </button>
                    </div>
                  </div>

                  <div className="mt-3.5 max-h-[250px] overflow-y-auto studio-scroll space-y-3 pr-1">
                    {activeCallIn && (
                      <div className="rounded-2xl bento-pink px-3.5 py-2.5 text-xs space-y-1">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <PhoneCall className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Caller On Air · {activeCallIn.callerName}</span>
                        </div>
                        {activeCallIn.transcript && (
                          <p className="opacity-85 leading-relaxed">
                            &ldquo;{activeCallIn.transcript}&rdquo;
                          </p>
                        )}
                      </div>
                    )}

                    {!activeCallIn && nextQueuedCallIn && (
                      <div className="rounded-2xl liquid-glass-subtle px-3 py-2 text-[11px] text-[var(--ps-muted)] flex items-center gap-1.5">
                        <PhoneCall className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">
                          Queued Call-In: {nextQueuedCallIn.callerName} · Airing next break
                        </span>
                      </div>
                    )}

                    {ttsNotice && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs rounded-2xl liquid-glass-subtle px-3 py-2 text-[var(--ps-muted)]">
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
                            className="px-2.5 py-1 rounded-full liquid-glass-control text-[11px] font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0"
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
                  className="border-t border-[var(--ps-border)] p-5 sm:p-6 liquid-glass-subtle"
                >
                  <div className="flex items-center justify-between gap-2 pb-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <h2 className="font-display text-sm font-semibold text-[var(--ps-ink)] whitespace-nowrap">
                        Up Next
                      </h2>
                      <span className="text-xs font-mono tabular-nums text-[var(--ps-muted)] whitespace-nowrap">
                        {currentIndex + 1} / {tracks.length}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <div
                        role="tablist"
                        aria-label="Up next display mode"
                        className="inline-flex items-center p-0.5 rounded-full obsidian-dock"
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={upNextView === "crate"}
                          onClick={() => {
                            vinylSfx.playSoftSwitch();
                            setUpNextView("crate");
                          }}
                          className={
                            upNextView === "crate"
                              ? "inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white text-[#111318] text-[11px] font-semibold shadow-sm whitespace-nowrap shrink-0"
                              : "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-white/75 hover:text-white text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors"
                          }
                        >
                          <Layers className="w-3 h-3" aria-hidden="true" />
                          <span>Crate</span>
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={upNextView === "list"}
                          onClick={() => {
                            vinylSfx.playSoftSwitch();
                            setBridgeAnchorTrackId(null);
                            setUpNextView("list");
                          }}
                          className={
                            upNextView === "list"
                              ? "inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white text-[#111318] text-[11px] font-semibold shadow-sm whitespace-nowrap shrink-0"
                              : "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-white/75 hover:text-white text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors"
                          }
                        >
                          <ListMusic className="w-3 h-3" aria-hidden="true" />
                          <span>List</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        aria-expanded={isRequestOpen}
                        onClick={() => {
                          vinylSfx.playSoftSwitch();
                          setIsRequestOpen((prev) => !prev);
                        }}
                        className={
                          isRequestOpen
                            ? "inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--ps-accent)] text-[var(--ps-accent-ink)] text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
                            : "inline-flex items-center gap-1 px-2.5 py-1 rounded-full liquid-glass-control text-[11px] font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                        }
                      >
                        {isRequestOpen ? (
                          <X className="w-3 h-3" aria-hidden="true" />
                        ) : (
                          <Plus className="w-3 h-3" aria-hidden="true" />
                        )}
                        <span>{isRequestOpen ? "Close" : "Request"}</span>
                      </button>
                    </div>
                  </div>

                  {isRequestOpen && (
                    <div className="mb-3 p-3 rounded-2xl liquid-glass-surface space-y-2">
                      <div className="relative">
                        <Search
                          className="w-3.5 h-3.5 text-[var(--ps-muted)]/70 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          value={requestQuery}
                          onChange={(e) => setRequestQuery(e.target.value)}
                          placeholder="Search song to request next…"
                          aria-label="Search song to request next"
                          className="w-full rounded-xl liquid-glass-subtle pl-8 pr-3 py-1.5 text-xs text-[var(--ps-ink)] placeholder:text-[var(--ps-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                        />
                      </div>

                      <input
                        type="text"
                        value={requestNote}
                        onChange={(e) => setRequestNote(e.target.value)}
                        maxLength={120}
                        placeholder="Optional dedication (e.g. For Alex on the night shift)"
                        aria-label="Optional listener dedication for the hosts"
                        className="w-full rounded-xl liquid-glass-subtle px-3 py-1.5 text-xs text-[var(--ps-ink)] placeholder:text-[var(--ps-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                      />

                      {(isSearchingRequests || requestResults.length > 0) &&
                        requestQuery.trim().length >= 2 && (
                          <div className="rounded-xl overflow-hidden border border-[var(--ps-border)] divide-y divide-[var(--ps-border)] max-h-40 overflow-y-auto studio-scroll">
                            {isSearchingRequests && requestResults.length === 0 ? (
                              <p className="px-3 py-2 text-[11px] text-[var(--ps-muted)]">
                                Searching songs…
                              </p>
                            ) : (
                              requestResults.map((result) => (
                                <button
                                  key={result.id}
                                  type="button"
                                  onClick={() => handleQueueRequestTrack(result)}
                                  className="w-full px-2.5 py-2 flex items-center gap-2.5 text-left hover:bg-black/[0.03] transition-colors"
                                >
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-medium text-[var(--ps-ink)] truncate">
                                      {result.title}
                                    </p>
                                    <p className="text-[11px] text-[var(--ps-muted)] truncate">
                                      {result.artist}
                                    </p>
                                  </div>
                                  <span className="text-[11px] font-semibold text-[var(--ps-ink)] shrink-0">
                                    Queue Next
                                  </span>
                                </button>
                              ))
                            )}
                          </div>
                        )}
                    </div>
                  )}

                  {upNextTracks.length === 0 ? (
                    <p className="py-5 text-center text-xs text-[var(--ps-muted)]">
                      {autoDjEnabled
                        ? "Auto-DJ will queue more tracks shortly."
                        : loopEnabled
                          ? "Crate will loop back to track 1 after this."
                          : "Final track of the show."}
                    </p>
                  ) : upNextView === "crate" ? (
                    <CrateFlipbook
                      upNextItems={upNextTracks}
                      currentTrack={currentTrack}
                      failedArtIds={failedArtIds}
                      onArtError={(trackId) =>
                        setFailedArtIds((prev) => ({
                          ...prev,
                          [trackId]: true,
                        }))
                      }
                      canPlayTrackFn={(track) =>
                        canPlayTrack(track, studioSettings.youtubeFullSongs)
                      }
                      isDarkAmbient={effectivePalette.isDarkAmbient}
                      bridgeAnchorTrackId={bridgeAnchorTrackId}
                      armedBridge={armedBridge}
                      onJumpToTrack={handleJumpToTrack}
                      onBridgeWithNowPlaying={handleBridgeWithNowPlaying}
                      onSelectForPair={handleSelectSleeveForPair}
                      onCancelPairing={handleCancelBridgePairing}
                      onClearArmedBridge={handleClearArmedBridge}
                      onPlayArmedBridgeNow={handlePlayArmedBridgeNow}
                    />
                  ) : (
                    <ul className="max-h-[250px] overflow-y-auto studio-scroll divide-y divide-[var(--ps-border)]">
                      {upNextTracks.map(({ track, idx }) => {
                        const playable = canPlayTrack(
                          track,
                          studioSettings.youtubeFullSongs,
                        );
                        const chapter = chapterByTrackIndex.get(idx);
                        const isSideBStart =
                          studioSettings.deckMode === "cassette" &&
                          cassetteSplit.sideB.length > 0 &&
                          idx === cassetteSplit.splitIndex;
                        const queuedCallIn = pendingCallInByTrackId.get(track.id);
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
                            {isSideBStart && (
                              <div className="pt-2 pb-1 px-1 flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ps-muted)] border-b border-[var(--ps-border)]">
                                <span>Side B</span>
                                <span>{cassetteSplit.sideB.length} tracks</span>
                              </div>
                            )}
                            {chapter && (
                              <div className="pt-2 pb-1 px-1 flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--ps-muted)] border-b border-[var(--ps-border)]">
                                <span>{chapter.label}</span>
                                <span>{chapter.timeLabel}</span>
                              </div>
                            )}
                            <button
                              type="button"
                              disabled={!playable}
                              onClick={() => handleJumpToTrack(idx)}
                              className="group w-full py-2.5 px-1.5 -mx-1.5 rounded-xl flex items-center gap-3 text-left hover:bg-black/[0.03] disabled:opacity-45 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                            >
                              <div className="w-10 h-10 rounded-xl overflow-hidden liquid-glass-control shrink-0 flex items-center justify-center">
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
                                  {track.requestNote
                                    ? ` · Req: ${track.requestNote}`
                                    : ""}
                                  {queuedCallIn
                                    ? ` · Call-In: ${queuedCallIn.callerName}`
                                    : ""}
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

                {studioSettings.youtubeFullSongs && (
                  <YouTubeMonitor
                    ref={ytMonitorRef}
                    active={
                      phase === "playing-track" &&
                      activeTrackEngine === "youtube"
                    }
                    videoId={
                      activeYoutubeId ?? currentTrack?.youtubeId ?? null
                    }
                    trackTitle={currentTrack?.title}
                    trackArtist={currentTrack?.artist}
                    onPlaying={handleYoutubePlaying}
                    onPaused={handleYoutubePaused}
                    onEnded={handleYoutubeEnded}
                    onError={handleYoutubeError}
                  />
                )}
              </aside>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Lightweight Bottom Studio Bar (Banter Frequency, Recording, Mix Export) */}
      {(studioView === "arrange" || studioView === "booth") && tracks.length > 0 && (
        <footer className="fixed bottom-0 inset-x-0 z-30 border-t liquid-glass-bar">
          <div className="max-w-[1160px] mx-auto px-4 sm:px-8 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="hidden md:inline text-xs font-medium text-[var(--ps-muted)] shrink-0">
                Banter
              </span>
              <div
                role="radiogroup"
                aria-label="Host banter frequency"
                className="flex items-center p-0.5 rounded-full obsidian-dock overflow-x-auto"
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
                          ? "px-3 py-1 rounded-full bg-white text-[#111318] text-xs font-semibold shadow-sm whitespace-nowrap shrink-0"
                          : "px-3 py-1 rounded-full text-white/75 hover:text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                      }
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {studioView === "booth" && (
                <>
                  <button
                    type="button"
                    aria-pressed={autoDjEnabled}
                    aria-label={
                      autoDjEnabled
                        ? "Endless Auto-DJ enabled"
                        : "Enable Endless Auto-DJ"
                    }
                    title="Endless Auto-DJ (queues similar songs automatically)"
                    onClick={toggleAutoDj}
                    className={
                      autoDjEnabled
                        ? "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[var(--ps-accent)] text-[var(--ps-accent-ink)] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                        : "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] whitespace-nowrap shrink-0 transition-colors"
                    }
                  >
                    <InfinityIcon
                      className={
                        isFetchingAutoDj
                          ? "w-3.5 h-3.5 animate-pulse shrink-0"
                          : "w-3.5 h-3.5 shrink-0"
                      }
                      aria-hidden="true"
                    />
                    <span className="hidden lg:inline">Auto-DJ</span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={loopEnabled}
                    aria-label={
                      loopEnabled
                        ? "Loop crate enabled (L)"
                        : "Enable loop crate (L)"
                    }
                    title="Loop crate (L)"
                    onClick={toggleLoop}
                    className={
                      loopEnabled
                        ? "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[var(--ps-accent)] text-[var(--ps-accent-ink)] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                        : "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] whitespace-nowrap shrink-0 transition-colors"
                    }
                  >
                    <Repeat className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="hidden lg:inline">Loop</span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={sleepMinutes > 0}
                    aria-label={
                      sleepMinutes > 0
                        ? `Sleep timer active: ${Math.floor(sleepRemainingSec / 60)} minutes remaining. Click to cycle.`
                        : "Set sleep timer (15, 30, or 60 minutes)"
                    }
                    title="Sleep Timer (Off · 15m · 30m · 60m)"
                    onClick={cycleSleepTimer}
                    className={
                      sleepMinutes > 0
                        ? "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[var(--ps-accent)] text-[var(--ps-accent-ink)] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                        : "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] whitespace-nowrap shrink-0 transition-colors"
                    }
                  >
                    <Moon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {sleepMinutes > 0 ? (
                      <span className="font-mono tabular-nums">
                        {Math.floor(sleepRemainingSec / 60)}:
                        {String(sleepRemainingSec % 60).padStart(2, "0")}
                      </span>
                    ) : (
                      <span className="hidden lg:inline">Sleep</span>
                    )}
                  </button>

                  <button
                    type="button"
                    aria-pressed={isMuted}
                    aria-label={
                      isMuted ? "Unmute audio (M)" : "Mute audio (M)"
                    }
                    title={isMuted ? "Unmute (M)" : "Mute (M)"}
                    onClick={toggleMute}
                    className={
                      isMuted
                        ? "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-red-500/15 text-xs font-semibold text-red-500 whitespace-nowrap shrink-0 transition-colors"
                        : "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] whitespace-nowrap shrink-0 transition-colors"
                    }
                  >
                    {isMuted ? (
                      <VolumeX className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span className="hidden xl:inline">
                      {isMuted ? "Muted" : "Mute"}
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={isFullscreenShowcase}
                    aria-label="Enter Full Screen mode (F)"
                    title="Full Screen Showcase Mode (F)"
                    onClick={() => void toggleFullscreenShowcase()}
                    className={
                      isFullscreenShowcase
                        ? "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[var(--ps-accent)] text-[var(--ps-accent-ink)] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                        : "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] whitespace-nowrap shrink-0 transition-colors"
                    }
                  >
                    <Maximize2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline">Full Screen</span>
                  </button>
                </>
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

      <SavedStationsModal
        open={isStationsModalOpen}
        stations={savedStations}
        currentShowName={effectiveShowName}
        currentTrackCount={tracks.length}
        portableTrackCount={portableTrackCount}
        onClose={() => setIsStationsModalOpen(false)}
        onSaveCurrent={handleSaveCurrentStation}
        onLoadStation={handleLoadSavedStation}
        onShareStation={handleShareSavedStation}
        onShareCurrent={handleShareCurrentStation}
        onDeleteStation={handleDeleteSavedStation}
      />

      <PressingPickerModal
        open={isPressingPickerOpen}
        track={currentTrack}
        discInfo={currentDiscInfo as DiscArtMetadata | null}
        selectedVariant={currentTrack ? selectedPressings[currentTrack.id] ?? null : null}
        onClose={() => setIsPressingPickerOpen(false)}
        onSelectVariant={(variant) => {
          if (currentTrack) handleSelectPressing(currentTrack.id, variant);
        }}
        onResetAuto={() => {
          if (currentTrack) handleResetPressing(currentTrack.id);
        }}
      />

      <CassetteJCardModal
        open={isJCardOpen}
        stationName={effectiveShowName}
        stationFrequency={studioSettings.stationFrequency || "98.4 FM"}
        linerNote={jCardLinerNote}
        hostNames={
          studioSettings.hostFormat === "solo"
            ? hostA.name
            : `${hostA.name} & ${hostB.name}`
        }
        tracks={tracks}
        palette={effectivePalette}
        coverArtUrl={hasArt && currentTrack?.art ? currentTrack.art : null}
        onChangeLinerNote={setJCardLinerNote}
        onClose={() => setIsJCardOpen(false)}
      />

      <CallInModal
        open={isCallInOpen}
        upcomingTracks={upNextTracks}
        onClose={() => setIsCallInOpen(false)}
        onQueueCallIn={handleQueueCallIn}
      />

      <ShareRoomModal
        open={isShareModalOpen}
        showName={effectiveShowName}
        portableTrackCount={portableTrackCount}
        liveRoomId={liveRoomSession?.roomId ?? null}
        liveListenerCount={liveListenerCount}
        isCreatingRoom={isCreatingRoom}
        onStartLiveRoom={handleStartLiveRoom}
        onStopLiveRoom={handleStopLiveRoom}
        onCreateSnapshotLink={handleCreateSnapshotLink}
        onClose={() => setIsShareModalOpen(false)}
      />

      {detachMode === "pip" &&
        pipContainer &&
        createPortal(
          <MiniBroadcastPlayer
            state={miniPlayerState}
            onAction={handleMiniAction}
            variant="window"
          />,
          pipContainer,
        )}

      {detachMode === "floating" && (
        <MiniBroadcastPlayer
          state={miniPlayerState}
          onAction={handleMiniAction}
          variant="floating"
        />
      )}

      <FullscreenShowcaseModal
        open={studioView === "booth" && isFullscreenShowcase}
        onExit={() => void exitFullscreenShowcase()}
        isNativeFullscreen={isNativeFullscreen}
        fullscreenBlockedByFrame={fullscreenBlockedByFrame}
        onRequestMonitorFullscreen={() => void requestMonitorFullscreen()}
        deckMode={studioSettings.deckMode}
        onChangeDeckMode={handleChangeDeckMode}
        vinylColorMode={studioSettings.vinylColorMode}
        discInfo={currentDiscInfo}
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
        banterMode={banterMode}
        autoDjEnabled={autoDjEnabled}
        loopEnabled={loopEnabled}
        activeHostSlot={activeHostSlot}
        activeHostName={activeHostName}
        turns={turns}
        activeTurnIndex={activeTurnIndex}
        currentTime={currentTime}
        duration={duration}
        progressPercent={progressPercent}
        subtitleParts={subtitleParts}
        statusLine={isFetchingAutoDj ? "Auto-DJ is picking the next wave of tracks…" : notice ?? statusLine}
        isMuted={isMuted}
        prefersReducedMotion={Boolean(prefersReducedMotion)}
        cassetteSide={currentCassetteSide}
        isFlippingTape={isFlippingTape}
        onOpenPressingPicker={() => {
          vinylSfx.playSoftSwitch();
          setIsPressingPickerOpen(true);
        }}
        onOpenJCard={() => {
          vinylSfx.playSoftSwitch();
          setIsJCardOpen(true);
        }}
        onTogglePlayPause={() => void handleTogglePlayPause()}
        onPreviousTrack={handlePreviousTrack}
        onSkip={handleSkip}
        onJumpToTrack={handleJumpToTrack}
        onSeek={handleSeek}
        onToggleMute={toggleMute}
      />
    </div>
  );
}
