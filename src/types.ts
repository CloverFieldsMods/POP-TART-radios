export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  year: string;
  genre: string;
  art: string | null;
  preview: string | null;
  youtubeId?: string | null;
  youtubeCandidates?: string[];
  isLocalFile?: boolean;
  matched?: boolean;
  requestNote?: string;
}

export interface PlaylistResponse {
  name: string;
  tracks: Track[];
  sourceNote?: string;
}

export type HostVoiceName =
  | "Charon"
  | "Zephyr"
  | "Puck"
  | "Kore"
  | "Fenrir"
  | "Aria"
  | "Jenny"
  | "Steffan"
  | "Sonia"
  | "Ryan"
  | "Natasha"
  | "William";

export interface HostPersona {
  name: string;
  persona: string;
  voice: HostVoiceName;
  speed?: number;
  pitch?: number;
}

export type HostDuo = [HostPersona, HostPersona];

export interface BanterTurn {
  host: string;
  slot?: "A" | "B";
  text: string;
  speechText?: string;
}

export interface BreakSource {
  title: string;
  url: string;
}

export type BreakKind = "intro" | "break" | "outro" | "station-id";

export interface BreakResponse {
  turns: BanterTurn[];
  audio: string | null;
  mimeType: string | null;
  kind?: BreakKind;
  deepDive?: boolean;
  sources?: BreakSource[];
  ttsError?: string;
  ttsQuotaExceeded?: boolean;
}

export type BanterMode = "every" | "three" | "chill";

export type PlaybackPhase =
  | "idle"
  | "loading-break"
  | "playing-break"
  | "playing-track";

export type PlayerDeckMode = "vinyl" | "cassette" | "cd";

export type StudioThemePreset =
  | "auto"
  | "pastel-glass"
  | "midnight-booth"
  | "warm-analog"
  | "mint-studio";

export type EqualizerStyle = "bars" | "mirrored" | "minimal";

export type HostFormat = "duo" | "solo";

export type BanterLength = "short" | "balanced" | "deep";

export type VinylPressingType = "liquid" | "splatter" | "color";

export type VinylSplatterStyle = "starburst" | "streaks" | "speckled" | "multicolor";

export interface PressingVariant {
  id: string;
  label: string;
  pressingType: VinylPressingType | null;
  primaryHex: string;
  secondaryHex: string | null;
  splatterColors?: string[] | null;
  splatterStyle?: VinylSplatterStyle | null;
  isTranslucent?: boolean;
  format: string;
  vaultTag: string | null;
  artUrl: string | null;
  source: string;
}

export interface DiscArtMetadata {
  discArtUrl: string | null;
  vinylColorHex: string | null;
  vinylSecondaryHex?: string | null;
  splatterColors?: string[] | null;
  splatterStyle?: VinylSplatterStyle | null;
  isTranslucent?: boolean;
  vinylColorLabel: string | null;
  pressingType?: VinylPressingType | null;
  pressingFormat: string | null;
  source: "discogs" | "musicbrainz" | "web-search" | null;
  variants?: PressingVariant[];
}

export interface CallInNote {
  id: string;
  callerName: string;
  audioDataUrl: string;
  mimeType: string;
  durationSec: number;
  transcript: string;
  targetTrackId: "NEXT" | string;
  createdAt: number;
  aired?: boolean;
}

export interface ClockWeatherContext {
  timeLabel: string;
  daypart: "late night" | "early morning" | "morning" | "afternoon" | "evening";
  weatherSummary?: string;
  temperatureLabel?: string;
}

export type VinylColorMode =
  | "auto"
  | "black"
  | "album"
  | "liquid"
  | "splatter"
  | "ruby"
  | "cobalt"
  | "mint"
  | "amber"
  | "cream"
  | "clear";

export interface StudioSettings {
  stationName: string;
  stationFrequency: string;
  stationTagline: string;
  deckMode: PlayerDeckMode;
  vinylColorMode: VinylColorMode;
  themePreset: StudioThemePreset;
  customAccent: string | null;
  eqStyle: EqualizerStyle;
  hostFormat: HostFormat;
  banterLength: BanterLength;
  customVibePrompt: string;
  fadeSeconds: number;
  musicVolume: number;
  voiceVolume: number;
  sfxIntroEnabled: boolean;
  sfxChimeEnabled: boolean;
  sfxNeedleEnabled: boolean;
  youtubeFullSongs: boolean;
  localWeatherInBreaks: boolean;
}

export interface ShareSnapshotPayload {
  id?: string;
  createdAt?: number;
  showName: string;
  banterMode: BanterMode;
  tracks: Track[];
  hosts: HostDuo;
  settings: StudioSettings;
  selectedPressings?: Record<string, PressingVariant>;
  jCardNote?: string;
}

export interface LiveRoomState {
  roomId: string;
  showName: string;
  banterMode: BanterMode;
  tracks: Track[];
  currentIndex: number;
  phase: PlaybackPhase;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  turns: BanterTurn[];
  activeTurnIndex: number;
  hosts: HostDuo;
  settings: StudioSettings;
  selectedPressings?: Record<string, PressingVariant>;
  statusLine?: string;
  listenerCount: number;
  updatedAt: number;
}

export interface RecordedMixSegment {
  id: string;
  kind: "sfx-intro" | "sfx-chime" | "sfx-outro" | "break" | "track";
  label: string;
  audioUrl?: string;
  playedDurationSec?: number;
  playbackRate?: number;
  fadeIn?: boolean;
  fadeOut?: boolean;
  includeNeedleDrop?: boolean;
  includeTonearmLift?: boolean;
  recordedAt: number;
}

export interface TransitionBridgeContext {
  mode: "now-playing" | "paired";
  fromTrackId: string;
  toTrackId: string;
  fromTitle: string;
  fromArtist: string;
  toTitle: string;
  toArtist: string;
}

export interface SavedStation {
  id: string;
  name: string;
  savedAt: number;
  showName: string;
  banterMode: BanterMode;
  tracks: Track[];
  hosts: HostDuo;
  settings: StudioSettings;
}

export type MiniBroadcastAction =
  | "toggle-play"
  | "next"
  | "prev"
  | "cycle-deck"
  | "dock"
  | "close";

export interface MiniBroadcastPalette {
  canvas: string;
  ink: string;
  muted: string;
  accent: string;
  accentInk: string;
  accent2: string;
  border: string;
  glow: string;
  progressFrom: string;
  progressTo: string;
  isDarkAmbient: boolean;
}

export interface MiniBroadcastState {
  stationName: string;
  stationFrequency: string;
  deckMode: PlayerDeckMode;
  vinylColorMode: VinylColorMode;
  discArtUrl: string | null;
  vinylColorHex: string | null;
  vinylSecondaryHex?: string | null;
  splatterColors?: string[] | null;
  splatterStyle?: VinylSplatterStyle | null;
  isTranslucent?: boolean;
  pressingType?: VinylPressingType | null;
  trackTitle: string;
  trackArtist: string;
  trackAlbum: string;
  trackYear: string;
  trackArt: string | null;
  trackIndex: number;
  totalTracks: number;
  phase: PlaybackPhase;
  isPlaying: boolean;
  isRecordSpinning: boolean;
  currentTime: number;
  duration: number;
  activeHostSlot: "A" | "B" | null;
  activeHostName: string | null;
  liveLine: string | null;
  statusText: string;
  isOnAir: boolean;
  palette: MiniBroadcastPalette;
}

export interface PopStudioDesktopBridge {
  isDesktop: boolean;
  platform: string;
  openConfigFolder?: () => Promise<string>;
  setFullScreen?: (enabled: boolean) => Promise<boolean>;
  watchPlayer?: {
    loadAndPlay: (videoId: string, volume: number) => Promise<boolean>;
    play: () => Promise<void>;
    pause: () => Promise<void>;
    stop: () => Promise<void>;
    seekTo: (seconds: number) => Promise<void>;
    setVolume: (volume: number) => Promise<void>;
    onEvent: (
      listener: (event: {
        videoId: string;
        state: "playing" | "paused" | "ended" | "error";
        currentTime: number;
        duration: number;
      }) => void,
    ) => () => void;
  };
  miniPlayer?: {
    open: () => Promise<boolean>;
    close: (focusMain?: boolean) => Promise<void>;
    sendState: (state: MiniBroadcastState) => void;
    onState: (listener: (state: MiniBroadcastState) => void) => () => void;
    sendAction: (action: MiniBroadcastAction) => void;
    onAction: (listener: (action: MiniBroadcastAction) => void) => () => void;
    onClosed: (listener: () => void) => () => void;
  };
}

