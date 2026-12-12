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
  localWeatherInBreaks: true,
};

export const VINYL_COLOR_OPTIONS: Array<{
  id: VinylColorMode;
  label: string;
  swatch: string;
}> = [
  { id: "auto", label: "Auto (Special > Color > Cover)", swatch: "linear-gradient(135deg,#38BDF8 0%,#EC4899 48%,#F59E0B 100%)" },
  { id: "liquid", label: "Liquid-Filled", swatch: "radial-gradient(circle at 35% 35%,#E0F2FE 0%,#38BDF8 55%,#0284C7 100%)" },
  { id: "splatter", label: "Splatter Vinyl", swatch: "radial-gradient(circle,#DB2777 18%,#E2E8F0 20%,#E2E8F0 60%,#38BDF8 100%)" },
  { id: "album", label: "Cover-Matched", swatch: "linear-gradient(135deg,#FFC59E,#C4B5FD,#7CDAC0)" },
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
    description: "Lavender pastel base that adapts to the current cover art",
    swatches: ["#B7A8FA", "#FFC96E", "#111318"],
    palette: null,
  },
  {
    id: "pastel-glass",
    label: "Lavender Pastel",
    description: "Soft periwinkle canvas, crisp white cards & obsidian controls",
    swatches: ["#ECE8FC", "#B7A8FA", "#111318"],
    palette: DEFAULT_AMBIENT_PALETTE,
  },
  {
    id: "midnight-booth",
    label: "Midnight Studio",
    description: "Deep OLED graphite dark mode with crisp contrast",
    swatches: ["#A998FA", "#64D2FF", "#1C1C20"],
    palette: {
      isDarkAmbient: true,
      canvas: "#0E0E11",
      cloud1: "rgba(169, 152, 250, 0.16)",
      cloud2: "rgba(100, 210, 255, 0.12)",
      cloud3: "rgba(248, 168, 245, 0.12)",
      ink: "#F5F5F7",
      muted: "#98989F",
      accent: "#A998FA",
      accentHover: "#BEB0FC",
      accentBorder: "rgba(255, 255, 255, 0.16)",
      accentInk: "#111318",
      accent2: "#2C2C32",
      accent2Border: "rgba(255, 255, 255, 0.12)",
      accent2Ink: "#F5F5F7",
      border: "rgba(255, 255, 255, 0.12)",
      glow: "rgba(169, 152, 250, 0.34)",
      shadow: "rgba(0, 0, 0, 0.52)",
      eqLow: "#A998FA",
      eqMid: "#78B7FA",
      eqHigh: "#F8A8F5",
      eqPeak: "#FFFFFF",
      progressFrom: "#A998FA",
      progressVia: "#78B7FA",
      progressTo: "#F8A8F5",
      swatches: ["#A998FA", "#64D2FF", "#1C1C20"],
    },
  },
  {
    id: "warm-analog",
    label: "Honey Daylight",
    description: "Warm cream studio with golden honey and obsidian controls",
    swatches: ["#FFC96E", "#FAF6EE", "#111318"],
    palette: {
      isDarkAmbient: false,
      canvas: "#F9F4EA",
      cloud1: "rgba(255, 201, 110, 0.24)",
      cloud2: "rgba(251, 194, 249, 0.14)",
      cloud3: "rgba(174, 212, 252, 0.14)",
      ink: "#161518",
      muted: "#6B655E",
      accent: "#161518",
      accentHover: "#2E2B32",
      accentBorder: "rgba(0, 0, 0, 0.08)",
      accentInk: "#FFFFFF",
      accent2: "#F6EBD8",
      accent2Border: "rgba(0, 0, 0, 0.08)",
      accent2Ink: "#161518",
      border: "rgba(0, 0, 0, 0.08)",
      glow: "rgba(255, 199, 106, 0.32)",
      shadow: "rgba(40, 30, 20, 0.09)",
      eqLow: "#F59E0B",
      eqMid: "#FB923C",
      eqHigh: "#FCD34D",
      eqPeak: "#FFFFFF",
      progressFrom: "#F59E0B",
      progressVia: "#FB923C",
      progressTo: "#FCD34D",
      swatches: ["#FFC96E", "#FAF6EE", "#111318"],
    },
  },
  {
    id: "mint-studio",
    label: "Sky & Mint",
    description: "Airy powder-blue canvas with mint highlights",
    swatches: ["#AED4FC", "#B2E9A7", "#111318"],
    palette: {
      isDarkAmbient: false,
      canvas: "#EDF4FD",
      cloud1: "rgba(174, 212, 252, 0.28)",
      cloud2: "rgba(178, 233, 167, 0.22)",
      cloud3: "rgba(183, 168, 250, 0.16)",
      ink: "#111318",
      muted: "#636B78",
      accent: "#111318",
      accentHover: "#242836",
      accentBorder: "rgba(0, 0, 0, 0.08)",
      accentInk: "#FFFFFF",
      accent2: "#E1EEFC",
      accent2Border: "rgba(0, 0, 0, 0.08)",
      accent2Ink: "#111318",
      border: "rgba(0, 0, 0, 0.08)",
      glow: "rgba(120, 183, 250, 0.28)",
      shadow: "rgba(15, 25, 45, 0.09)",
      eqLow: "#3B82F6",
      eqMid: "#60A5FA",
      eqHigh: "#34D399",
      eqPeak: "#FFFFFF",
      progressFrom: "#3B82F6",
      progressVia: "#60A5FA",
      progressTo: "#34D399",
      swatches: ["#AED4FC", "#B2E9A7", "#111318"],
    },
  },
];

export const CUSTOM_ACCENT_SWATCHES: Array<{
  label: string;
  hex: string;
  hover: string;
  ink: string;
}> = [
  { label: "Obsidian", hex: "#111318", hover: "#252936", ink: "#FFFFFF" },
  { label: "Periwinkle", hex: "#7C66F5", hover: "#6750E5", ink: "#FFFFFF" },
  { label: "Sky Blue", hex: "#2563EB", hover: "#1D4ED8", ink: "#FFFFFF" },
  { label: "Mint", hex: "#0D9488", hover: "#0F766E", ink: "#FFFFFF" },
  { label: "Amber", hex: "#D97706", hover: "#B45309", ink: "#FFFFFF" },
  { label: "Coral", hex: "#FA2D48", hover: "#E0203B", ink: "#FFFFFF" },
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
]);
const VALID_VINYL_COLORS = new Set<VinylColorMode>([
  "auto",
  "black",
  "album",
  "liquid",
  "splatter",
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
    localWeatherInBreaks: true,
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
