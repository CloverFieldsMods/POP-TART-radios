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

export type BreakKind = "intro" | "break" | "outro";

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

export type VinylColorMode =
  | "auto"
  | "black"
  | "album"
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
