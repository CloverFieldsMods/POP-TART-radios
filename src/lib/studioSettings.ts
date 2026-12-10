import { DEFAULT_AMBIENT_PALETTE, type AlbumPalette } from "./albumPalette";
import type {
  BanterLength,
  EqualizerStyle,
  HostFormat,
  PlayerDeckMode,
  StudioSettings,
  StudioThemePreset,
  VinylColorMode,
} from "../types";

export const STUDIO_SETTINGS_STORAGE_KEY = "pop-studio-settings-v1";

export const DEFAULT_STUDIO_SETTINGS: StudioSettings = {
  stationName: "",
  stationFrequency: "98.4 FM",
  stationTagline: "Late Night Vinyl & Stories",
  deckMode: "vinyl",
  vinylColorMode: "auto",
  themePreset: "auto",
  customAccent: null,
  eqStyle: "bars",
  hostFormat: "duo",
  banterLength: "balanced",
  customVibePrompt: "",
  fadeSeconds: 2.8,
  musicVolume: 1.0,
  voiceVolume: 1.0,
  sfxIntroEnabled: true,
  sfxChimeEnabled: true,
  sfxNeedleEnabled: true,
  youtubeFullSongs: true,
};

export const VINYL_COLOR_OPTIONS: Array<{
  id: VinylColorMode;
  label: string;
  swatch: string;
}> = [
  { id: "auto", label: "Auto (Colored Pressing First)", swatch: "linear-gradient(135deg,#1A1625 45%,#F59E0B 55%)" },
  { id: "album", label: "Album-Matched", swatch: "linear-gradient(135deg,#FFC59E,#C4B5FD,#7CDAC0)" },
  { id: "black", label: "Classic Black", swatch: "#17131F" },
  { id: "ruby", label: "Ruby Red", swatch: "#9F1239" },
  { id: "cobalt", label: "Cobalt Blue", swatch: "#1D4ED8" },
  { id: "mint", label: "Emerald Mint", swatch: "#0F766E" },
  { id: "amber", label: "Gold Amber", swatch: "#B45309" },
  { id: "cream", label: "Bone Cream", swatch: "#EDE2CE" },
  { id: "clear", label: "Crystal Clear", swatch: "#DCE9F7" },
];

export interface StudioThemeOption {
  id: StudioThemePreset;
  label: string;
  description: string;
  swatches: [string, string, string];
  palette: AlbumPalette | null;
}

export const STUDIO_THEME_OPTIONS: StudioThemeOption[] = [
  {
    id: "auto",
    label: "Auto (Album-Synced)",
    description: "Subtly adapts canvas wash from the current cover art",
    swatches: ["#FA2D48", "#E5E5EA", "#64D2FF"],
    palette: null,
  },
  {
    id: "pastel-glass",
    label: "Apple Daylight",
    description: "Crisp neutral studio light with Apple Music red accents",
    swatches: ["#FA2D48", "#F5F5F7", "#E5E5EA"],
    palette: DEFAULT_AMBIENT_PALETTE,
  },
  {
    id: "midnight-booth",
    label: "Midnight Studio",
    description: "Deep OLED graphite dark mode with crisp contrast",
    swatches: ["#FA2D48", "#64D2FF", "#1C1C20"],
    palette: {
      isDarkAmbient: true,
      canvas: "#0E0E11",
      cloud1: "rgba(250, 45, 72, 0.14)",
      cloud2: "rgba(100, 210, 255, 0.12)",
      cloud3: "rgba(175, 82, 222, 0.12)",
      ink: "#F5F5F7",
      muted: "#98989F",
      accent: "#FA2D48",
      accentHover: "#FF3B56",
      accentBorder: "rgba(255, 255, 255, 0.16)",
      accentInk: "#FFFFFF",
      accent2: "#2C2C32",
      accent2Border: "rgba(255, 255, 255, 0.12)",
      accent2Ink: "#F5F5F7",
      border: "rgba(255, 255, 255, 0.12)",
      glow: "rgba(250, 45, 72, 0.34)",
      shadow: "rgba(0, 0, 0, 0.52)",
      eqLow: "#FA2D48",
      eqMid: "#FF6482",
      eqHigh: "#64D2FF",
      eqPeak: "#FFFFFF",
      progressFrom: "#FA2D48",
      progressVia: "#FA2D48",
      progressTo: "#FF6482",
      swatches: ["#FA2D48", "#64D2FF", "#1C1C20"],
    },
  },
  {
    id: "warm-analog",
    label: "Warm Paper",
    description: "Soft warm stone studio with amber analog tone",
    swatches: ["#EA580C", "#F5F0EA", "#FBBF24"],
    palette: {
      isDarkAmbient: false,
      canvas: "#F7F4EF",
      cloud1: "rgba(234, 88, 12, 0.08)",
      cloud2: "rgba(245, 158, 11, 0.09)",
      cloud3: "rgba(217, 119, 6, 0.07)",
      ink: "#1F1B18",
      muted: "#6E655E",
      accent: "#D97706",
      accentHover: "#B45309",
      accentBorder: "rgba(0, 0, 0, 0.08)",
      accentInk: "#FFFFFF",
      accent2: "rgba(120, 110, 100, 0.12)",
      accent2Border: "rgba(0, 0, 0, 0.08)",
      accent2Ink: "#1F1B18",
      border: "rgba(0, 0, 0, 0.08)",
      glow: "rgba(217, 119, 6, 0.25)",
      shadow: "rgba(40, 30, 20, 0.09)",
      eqLow: "#F59E0B",
      eqMid: "#FB923C",
      eqHigh: "#FCD34D",
      eqPeak: "#FFFFFF",
      progressFrom: "#D97706",
      progressVia: "#D97706",
      progressTo: "#F59E0B",
      swatches: ["#EA580C", "#F5F0EA", "#FBBF24"],
    },
  },
  {
    id: "mint-studio",
    label: "Cool Slate",
    description: "Crisp silver-blue daylight desk with iOS blue accents",
    swatches: ["#007AFF", "#F2F5F9", "#5AC8FA"],
    palette: {
      isDarkAmbient: false,
      canvas: "#F2F5F9",
      cloud1: "rgba(0, 122, 255, 0.08)",
      cloud2: "rgba(90, 200, 250, 0.1)",
      cloud3: "rgba(88, 86, 214, 0.07)",
      ink: "#1C1F26",
      muted: "#636B78",
      accent: "#007AFF",
      accentHover: "#0062CC",
      accentBorder: "rgba(0, 0, 0, 0.08)",
      accentInk: "#FFFFFF",
      accent2: "rgba(100, 115, 135, 0.12)",
      accent2Border: "rgba(0, 0, 0, 0.08)",
      accent2Ink: "#1C1F26",
      border: "rgba(0, 0, 0, 0.08)",
      glow: "rgba(0, 122, 255, 0.26)",
      shadow: "rgba(15, 25, 45, 0.09)",
      eqLow: "#007AFF",
      eqMid: "#5AC8FA",
      eqHigh: "#34C759",
      eqPeak: "#FFFFFF",
      progressFrom: "#007AFF",
      progressVia: "#007AFF",
      progressTo: "#5AC8FA",
      swatches: ["#007AFF", "#F2F5F9", "#5AC8FA"],
    },
  },
];

export const CUSTOM_ACCENT_SWATCHES: Array<{
  label: string;
  hex: string;
  hover: string;
  ink: string;
}> = [
  { label: "Apple Red", hex: "#FA2D48", hover: "#E0203B", ink: "#FFFFFF" },
  { label: "System Blue", hex: "#007AFF", hover: "#0062CC", ink: "#FFFFFF" },
  { label: "Indigo", hex: "#5856D6", hover: "#4644B8", ink: "#FFFFFF" },
  { label: "Teal", hex: "#0D9488", hover: "#0F766E", ink: "#FFFFFF" },
  { label: "Amber", hex: "#D97706", hover: "#B45309", ink: "#FFFFFF" },
  { label: "Graphite", hex: "#1D1D1F", hover: "#000000", ink: "#FFFFFF" },
];

export function resolveStudioPalette(
  albumPalette: AlbumPalette,
  themePreset: StudioThemePreset,
  customAccent: string | null,
): AlbumPalette {
  const preset = STUDIO_THEME_OPTIONS.find((item) => item.id === themePreset);
  const base = preset?.palette ?? albumPalette;
  if (!customAccent) return base;

  const swatch = CUSTOM_ACCENT_SWATCHES.find(
    (s) => s.hex.toLowerCase() === customAccent.toLowerCase(),
  );

  return {
    ...base,
    accent: swatch?.hex ?? customAccent,
    accentHover: swatch?.hover ?? customAccent,
    accentInk: swatch?.ink ?? base.accentInk,
    progressFrom: swatch?.hex ?? customAccent,
    progressVia: swatch?.hex ?? customAccent,
    progressTo: swatch?.hover ?? customAccent,
  };
}

const VALID_DECK_MODES = new Set<PlayerDeckMode>([
  "vinyl",
  "cassette",
  "cd",
  "radio",
  "carplay",
]);
const VALID_VINYL_COLORS = new Set<VinylColorMode>([
  "auto",
  "black",
  "album",
  "ruby",
  "cobalt",
  "mint",
  "amber",
  "cream",
  "clear",
]);
const VALID_THEME_PRESETS = new Set<StudioThemePreset>([
  "auto",
  "pastel-glass",
  "midnight-booth",
  "warm-analog",
  "mint-studio",
]);
const VALID_EQ_STYLES = new Set<EqualizerStyle>(["bars", "mirrored", "minimal"]);
const VALID_HOST_FORMATS = new Set<HostFormat>(["duo", "solo"]);
const VALID_BANTER_LENGTHS = new Set<BanterLength>([
  "short",
  "balanced",
  "deep",
]);

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function sanitizeStudioSettings(raw: unknown): StudioSettings {
  const input = (raw && typeof raw === "object" ? raw : {}) as Partial<StudioSettings>;

  const stationName =
    typeof input.stationName === "string"
      ? input.stationName.replace(/[\r\n]/g, " ").trim().slice(0, 48)
      : DEFAULT_STUDIO_SETTINGS.stationName;

  const stationFrequency =
    typeof input.stationFrequency === "string"
      ? input.stationFrequency.replace(/[\r\n]/g, " ").trim().slice(0, 16)
      : DEFAULT_STUDIO_SETTINGS.stationFrequency;

  const stationTagline =
    typeof input.stationTagline === "string"
      ? input.stationTagline.replace(/[\r\n]/g, " ").trim().slice(0, 64)
      : DEFAULT_STUDIO_SETTINGS.stationTagline;

  const customVibePrompt =
    typeof input.customVibePrompt === "string"
      ? input.customVibePrompt.replace(/[\r\n]/g, " ").trim().slice(0, 160)
      : DEFAULT_STUDIO_SETTINGS.customVibePrompt;

  const customAccent =
    typeof input.customAccent === "string" && /^#[0-9a-fA-F]{6}$/.test(input.customAccent)
      ? input.customAccent
      : null;

  return {
    stationName,
    stationFrequency: stationFrequency || DEFAULT_STUDIO_SETTINGS.stationFrequency,
    stationTagline,
    deckMode: VALID_DECK_MODES.has(input.deckMode as PlayerDeckMode)
      ? (input.deckMode as PlayerDeckMode)
      : DEFAULT_STUDIO_SETTINGS.deckMode,
    vinylColorMode: VALID_VINYL_COLORS.has(input.vinylColorMode as VinylColorMode)
      ? (input.vinylColorMode as VinylColorMode)
      : DEFAULT_STUDIO_SETTINGS.vinylColorMode,
    themePreset: VALID_THEME_PRESETS.has(input.themePreset as StudioThemePreset)
      ? (input.themePreset as StudioThemePreset)
      : DEFAULT_STUDIO_SETTINGS.themePreset,
    customAccent,
    eqStyle: VALID_EQ_STYLES.has(input.eqStyle as EqualizerStyle)
      ? (input.eqStyle as EqualizerStyle)
      : DEFAULT_STUDIO_SETTINGS.eqStyle,
    hostFormat: VALID_HOST_FORMATS.has(input.hostFormat as HostFormat)
      ? (input.hostFormat as HostFormat)
      : DEFAULT_STUDIO_SETTINGS.hostFormat,
    banterLength: VALID_BANTER_LENGTHS.has(input.banterLength as BanterLength)
      ? (input.banterLength as BanterLength)
      : DEFAULT_STUDIO_SETTINGS.banterLength,
    customVibePrompt,
    fadeSeconds: Number(clampNum(input.fadeSeconds, 1, 6, DEFAULT_STUDIO_SETTINGS.fadeSeconds).toFixed(1)),
    musicVolume: Number(clampNum(input.musicVolume, 0.3, 1, DEFAULT_STUDIO_SETTINGS.musicVolume).toFixed(2)),
    voiceVolume: Number(clampNum(input.voiceVolume, 0.4, 1, DEFAULT_STUDIO_SETTINGS.voiceVolume).toFixed(2)),
    sfxIntroEnabled:
      typeof input.sfxIntroEnabled === "boolean"
        ? input.sfxIntroEnabled
        : DEFAULT_STUDIO_SETTINGS.sfxIntroEnabled,
    sfxChimeEnabled:
      typeof input.sfxChimeEnabled === "boolean"
        ? input.sfxChimeEnabled
        : DEFAULT_STUDIO_SETTINGS.sfxChimeEnabled,
    sfxNeedleEnabled:
      typeof input.sfxNeedleEnabled === "boolean"
        ? input.sfxNeedleEnabled
        : DEFAULT_STUDIO_SETTINGS.sfxNeedleEnabled,
    youtubeFullSongs:
      typeof input.youtubeFullSongs === "boolean"
        ? input.youtubeFullSongs
        : DEFAULT_STUDIO_SETTINGS.youtubeFullSongs,
  };
}

export function loadStudioSettings(): StudioSettings {
  if (typeof window === "undefined") return DEFAULT_STUDIO_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STUDIO_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_STUDIO_SETTINGS;
    return sanitizeStudioSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_STUDIO_SETTINGS;
  }
}

export function saveStudioSettings(settings: StudioSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      STUDIO_SETTINGS_STORAGE_KEY,
      JSON.stringify(settings),
    );
  } catch {
    // Ignore storage errors
  }
}
