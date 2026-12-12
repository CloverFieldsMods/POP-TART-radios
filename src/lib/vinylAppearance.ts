import type { AlbumPalette } from "./albumPalette";
import type {
  DiscArtMetadata,
  VinylColorMode,
  VinylSplatterStyle,
} from "../types";

export type ResolvedVinylKind =
  | "liquid"
  | "splatter"
  | "color"
  | "cover"
  | "black";

export interface ResolvedVinylAppearance {
  pressingKind: ResolvedVinylKind;
  baseColor: string;
  secondaryColor: string | null;
  splatterColors: string[];
  splatterStyle: VinylSplatterStyle;
  label: string;
  isLight: boolean;
  isTranslucent: boolean;
  translucentAlpha: number;
  seedKey: number;
}

export const RAINBOW_SPLATTER_HEXES = [
  "#EC4899",
  "#38BDF8",
  "#FBBF24",
  "#34D399",
  "#8B5CF6",
  "#FB7185",
];

export function isLightHexColor(hex: string): boolean {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return false;
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance >= 165;
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (![r, g, b].some(Number.isNaN)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (![r, g, b].some(Number.isNaN)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  return `rgba(218, 236, 252, ${alpha})`;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: number): () => number {
  let s = seed || 1337;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function looksTranslucentHexOrLabel(
  hex: string | null | undefined,
  label: string | null | undefined,
  explicit?: boolean,
): boolean {
  if (explicit === true) return true;
  const upper = (hex || "").toUpperCase();
  if (
    upper === "#CFE2F4" ||
    upper === "#C9DDF2" ||
    upper === "#DCE9F7" ||
    upper === "#E5ECF6" ||
    upper === "#9CE2CB"
  ) {
    return true;
  }
  if (
    label &&
    /\b(clear|transparent|translucent|crystal|frosted|coke bottle|milky|see[- ]?through|smoky|smoke|ice|liquid)\b/i.test(
      label,
    )
  ) {
    return true;
  }
  return false;
}

function resolveSplatterPalette(
  secondaryHex: string | null | undefined,
  splatterColors: string[] | null | undefined,
  fallbackHex: string,
): string[] {
  if (Array.isArray(splatterColors) && splatterColors.length > 0) {
    return splatterColors.slice(0, 6);
  }
  if (secondaryHex === "rainbow") {
    return RAINBOW_SPLATTER_HEXES;
  }
  if (secondaryHex) {
    return [secondaryHex];
  }
  return [fallbackHex];
}

export function resolveVinylAppearance(
  mode: VinylColorMode,
  discInfo: Partial<DiscArtMetadata> | null | undefined,
  palette: Pick<AlbumPalette, "eqMid" | "progressFrom" | "accent">,
): ResolvedVinylAppearance {
  const coverMatchHex =
    palette.eqMid || palette.progressFrom || palette.accent || "#8B5CF6";
  const makeSeed = (label: string, base: string, sec: string | null) =>
    hashSeed(`${label}|${base}|${sec ?? ""}`);

  if (mode === "black") {
    return {
      pressingKind: "black",
      baseColor: "#16121F",
      secondaryColor: null,
      splatterColors: [],
      splatterStyle: "streaks",
      label: "Classic Black 180g",
      isLight: false,
      isTranslucent: false,
      translucentAlpha: 1,
      seedKey: 101,
    };
  }

  if (mode === "liquid") {
    const sec = discInfo?.vinylSecondaryHex || coverMatchHex || "#38BDF8";
    const label =
      discInfo?.pressingType === "liquid" && discInfo.vinylColorLabel
        ? discInfo.vinylColorLabel
        : "Liquid-Filled Vinyl";
    return {
      pressingKind: "liquid",
      baseColor: "#CFE2F4",
      secondaryColor: sec,
      splatterColors: [],
      splatterStyle: "streaks",
      label,
      isLight: true,
      isTranslucent: true,
      translucentAlpha: 0.44,
      seedKey: makeSeed(label, "#CFE2F4", sec),
    };
  }

  if (mode === "splatter") {
    const manualHasDiscogsSplatter = discInfo?.pressingType === "splatter";
    const base = manualHasDiscogsSplatter
      ? (discInfo?.vinylColorHex || "#E5ECF6").toUpperCase()
      : "#E8EFF8";
    const sec =
      manualHasDiscogsSplatter && discInfo?.vinylSecondaryHex
        ? discInfo.vinylSecondaryHex
        : isLightHexColor(coverMatchHex)
          ? "#EC4899"
          : coverMatchHex;
    const colors = manualHasDiscogsSplatter
      ? resolveSplatterPalette(sec, discInfo?.splatterColors, sec)
      : [sec, palette.accent || "#38BDF8"];
    const label =
      manualHasDiscogsSplatter && discInfo?.vinylColorLabel
        ? discInfo.vinylColorLabel
        : "Splatter Vinyl";
    const isTranslucent = manualHasDiscogsSplatter
      ? looksTranslucentHexOrLabel(base, label, discInfo?.isTranslucent)
      : true;
    const style: VinylSplatterStyle =
      (manualHasDiscogsSplatter && discInfo?.splatterStyle) ||
      (colors.length >= 3 ? "multicolor" : "streaks");
    return {
      pressingKind: "splatter",
      baseColor: base,
      secondaryColor: sec,
      splatterColors: colors,
      splatterStyle: style,
      label,
      isLight: isTranslucent || isLightHexColor(base),
      isTranslucent,
      translucentAlpha: base === "#CFE2F4" || base === "#E8EFF8" ? 0.54 : 0.68,
      seedKey: makeSeed(label, base, sec),
    };
  }

  if (mode === "album") {
    return {
      pressingKind: "cover",
      baseColor: coverMatchHex,
      secondaryColor: null,
      splatterColors: [],
      splatterStyle: "streaks",
      label: "Cover-Matched Vinyl",
      isLight: isLightHexColor(coverMatchHex),
      isTranslucent: false,
      translucentAlpha: 1,
      seedKey: 202,
    };
  }
  if (mode === "ruby") {
    return {
      pressingKind: "color",
      baseColor: "#9F1239",
      secondaryColor: null,
      splatterColors: [],
      splatterStyle: "streaks",
      label: "Ruby Red Vinyl",
      isLight: false,
      isTranslucent: false,
      translucentAlpha: 1,
      seedKey: 203,
    };
  }
  if (mode === "cobalt") {
    return {
      pressingKind: "color",
      baseColor: "#1D4ED8",
      secondaryColor: null,
      splatterColors: [],
      splatterStyle: "streaks",
      label: "Cobalt Blue Vinyl",
      isLight: false,
      isTranslucent: false,
      translucentAlpha: 1,
      seedKey: 204,
    };
  }
  if (mode === "mint") {
    return {
      pressingKind: "color",
      baseColor: "#0F766E",
      secondaryColor: null,
      splatterColors: [],
      splatterStyle: "streaks",
      label: "Emerald Mint Vinyl",
      isLight: false,
      isTranslucent: false,
      translucentAlpha: 1,
      seedKey: 205,
    };
  }
  if (mode === "amber") {
    return {
      pressingKind: "color",
      baseColor: "#B45309",
      secondaryColor: null,
      splatterColors: [],
      splatterStyle: "streaks",
      label: "Gold Amber Vinyl",
      isLight: false,
      isTranslucent: false,
      translucentAlpha: 1,
      seedKey: 206,
    };
  }
  if (mode === "cream") {
    return {
      pressingKind: "color",
      baseColor: "#EAE0CC",
      secondaryColor: null,
      splatterColors: [],
      splatterStyle: "streaks",
      label: "Bone Cream Vinyl",
      isLight: true,
      isTranslucent: false,
      translucentAlpha: 1,
      seedKey: 207,
    };
  }
  if (mode === "clear") {
    return {
      pressingKind: "color",
      baseColor: "#CFE2F4",
      secondaryColor: null,
      splatterColors: [],
      splatterStyle: "streaks",
      label: "Crystal Clear Vinyl",
      isLight: true,
      isTranslucent: true,
      translucentAlpha: 0.42,
      seedKey: 208,
    };
  }

  // "auto" priority: liquid > splatter > color > cover-matched
  if (discInfo?.pressingType === "liquid") {
    const shell = discInfo.vinylColorHex || "#CFE2F4";
    const sec = discInfo.vinylSecondaryHex || coverMatchHex || "#38BDF8";
    const label = discInfo.vinylColorLabel || "Liquid-Filled Vinyl";
    return {
      pressingKind: "liquid",
      baseColor: shell,
      secondaryColor: sec,
      splatterColors: [],
      splatterStyle: "streaks",
      label,
      isLight: true,
      isTranslucent: true,
      translucentAlpha: 0.44,
      seedKey: makeSeed(label, shell, sec),
    };
  }

  if (discInfo?.pressingType === "splatter") {
    const base = (discInfo.vinylColorHex || "#DCE9F7").toUpperCase();
    const label = discInfo.vinylColorLabel || "Splatter Vinyl";
    const sec = discInfo.vinylSecondaryHex || coverMatchHex || "#EC4899";
    const isTranslucent = looksTranslucentHexOrLabel(
      base,
      label,
      discInfo.isTranslucent,
    );
    const colors = resolveSplatterPalette(sec, discInfo.splatterColors, sec);
    const style: VinylSplatterStyle =
      discInfo.splatterStyle ??
      (sec === "rainbow" || colors.length >= 3
        ? "multicolor"
        : isTranslucent && base !== "#CFE2F4" && base !== "#F1ECE1"
          ? "speckled"
          : colors.includes("#181422") || base === "#24F03B"
            ? "starburst"
            : "streaks");

    return {
      pressingKind: "splatter",
      baseColor: base,
      secondaryColor: sec,
      splatterColors: colors,
      splatterStyle: style,
      label,
      isLight: isTranslucent || isLightHexColor(base),
      isTranslucent,
      translucentAlpha:
        base === "#CFE2F4" || base === "#C9DDF2" || base === "#DCE9F7"
          ? 0.52
          : isTranslucent
            ? 0.66
            : 1,
      seedKey: makeSeed(label, base, sec),
    };
  }

  if (discInfo?.vinylColorHex) {
    const hex = discInfo.vinylColorHex.toUpperCase();
    const label = discInfo.vinylColorLabel || "Colored Pressing";
    const isTranslucent = looksTranslucentHexOrLabel(
      hex,
      label,
      discInfo.isTranslucent,
    );
    const isLight = isTranslucent || isLightHexColor(hex);
    return {
      pressingKind: "color",
      baseColor: hex,
      secondaryColor: null,
      splatterColors: [],
      splatterStyle: "streaks",
      label,
      isLight,
      isTranslucent,
      translucentAlpha: hex === "#CFE2F4" || hex === "#C9DDF2" ? 0.44 : isTranslucent ? 0.64 : 1,
      seedKey: makeSeed(label, hex, null),
    };
  }

  return {
    pressingKind: "cover",
    baseColor: coverMatchHex,
    secondaryColor: null,
    splatterColors: [],
    splatterStyle: "streaks",
    label: "Cover-Matched Vinyl",
    isLight: isLightHexColor(coverMatchHex),
    isTranslucent: false,
    translucentAlpha: 1,
    seedKey: 300,
  };
}

export interface SplatterFilament {
  id: string;
  d: string;
  color: string;
  opacity: number;
}

export interface SplatterBlob {
  id: string;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rotate: number;
  color: string;
  opacity: number;
}

export interface SplatterVisualSet {
  filaments: SplatterFilament[];
  blobs: SplatterBlob[];
  hasCenterStarburstHalo: boolean;
  starburstHaloColor: string;
}

export function buildSplatterVisuals(
  colors: string[],
  style: VinylSplatterStyle,
  seedKey: number,
  compact = false,
): SplatterVisualSet {
  const palette = colors.length > 0 ? colors : ["#EC4899"];
  const rng = createRng(seedKey ^ 0x9e3779b9);
  const filaments: SplatterFilament[] = [];
  const blobs: SplatterBlob[] = [];

  const streakCount = compact
    ? style === "starburst"
      ? 22
      : 16
    : style === "starburst"
      ? 48
      : style === "multicolor"
        ? 40
        : style === "speckled"
          ? 24
          : 34;

  for (let i = 0; i < streakCount; i++) {
    const baseAngle = (360 / streakCount) * i;
    const jitter = (rng() - 0.5) * (360 / streakCount) * 0.92;
    const angle = baseAngle + jitter;
    const rad = (angle * Math.PI) / 180;

    const color = palette[i % palette.length];
    const isDenseBurst = style === "starburst";
    const isSpeckled = style === "speckled";

    const startR = isDenseBurst
      ? 24 + rng() * 14
      : isSpeckled
        ? 34 + rng() * 24
        : 27 + rng() * 18;
    const lengthFactor = isDenseBurst
      ? 0.42 + rng() * 0.56
      : isSpeckled
        ? 0.18 + rng() * 0.46
        : 0.34 + rng() * 0.62;
    const endR = Math.min(98, startR + (96 - startR) * lengthFactor);

    const halfWidthDeg = isDenseBurst
      ? 2.2 + rng() * 5.8
      : isSpeckled
        ? 1.4 + rng() * 3.2
        : 1.8 + rng() * 4.6;
    const curveTwist = (rng() - 0.5) * 4.5;

    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const a1 = toRad(angle - halfWidthDeg);
    const a2 = toRad(angle + halfWidthDeg);
    const mid1R = startR + (endR - startR) * (0.34 + rng() * 0.16);
    const mid2R = startR + (endR - startR) * (0.68 + rng() * 0.14);
    const am1 = toRad(angle - halfWidthDeg * (0.28 + rng() * 0.25) + curveTwist * 0.5);
    const am2 = toRad(angle + halfWidthDeg * (0.28 + rng() * 0.25) + curveTwist * 0.5);
    const atip = toRad(angle + curveTwist);

    const p1x = (100 + Math.cos(a1) * startR).toFixed(2);
    const p1y = (100 + Math.sin(a1) * startR).toFixed(2);
    const m1x = (100 + Math.cos(am1) * mid1R).toFixed(2);
    const m1y = (100 + Math.sin(am1) * mid1R).toFixed(2);
    const tipX = (100 + Math.cos(atip) * endR).toFixed(2);
    const tipY = (100 + Math.sin(atip) * endR).toFixed(2);
    const m2x = (100 + Math.cos(am2) * mid2R).toFixed(2);
    const m2y = (100 + Math.sin(am2) * mid2R).toFixed(2);
    const p2x = (100 + Math.cos(a2) * startR).toFixed(2);
    const p2y = (100 + Math.sin(a2) * startR).toFixed(2);

    const d = `M ${p1x} ${p1y} Q ${m1x} ${m1y} ${tipX} ${tipY} Q ${m2x} ${m2y} ${p2x} ${p2y} Z`;
    const opacity = isSpeckled
      ? 0.48 + rng() * 0.34
      : isDenseBurst
        ? 0.68 + rng() * 0.28
        : 0.62 + rng() * 0.32;

    filaments.push({
      id: `f-${i}`,
      d,
      color,
      opacity,
    });

    // Add paired trailing droplet / paint burst outside streak tip
    if (rng() > 0.22 || isSpeckled) {
      const dropRDist = Math.min(96, endR * (0.86 + rng() * 0.16) + 2);
      const dropAng = rad + (rng() - 0.5) * 0.14;
      const rx = (isSpeckled ? 2.4 : 1.6) + rng() * (isSpeckled ? 4.4 : 3.2);
      const ry = rx * (0.62 + rng() * 0.72);
      blobs.push({
        id: `b-${i}`,
        cx: Number((100 + Math.cos(dropAng) * dropRDist).toFixed(2)),
        cy: Number((100 + Math.sin(dropAng) * dropRDist).toFixed(2)),
        rx: Number(rx.toFixed(2)),
        ry: Number(ry.toFixed(2)),
        rotate: Math.round(angle),
        color,
        opacity: isSpeckled ? 0.72 + rng() * 0.24 : 0.78 + rng() * 0.2,
      });
    }
  }

  // Extra organic speckle pockets & soft bloom droplets (signature look of speckled / translucent blue+neon pressings)
  const extraSpecks = compact
    ? style === "speckled"
      ? 18
      : 10
    : style === "speckled"
      ? 54
      : 26;

  for (let j = 0; j < extraSpecks; j++) {
    const angDeg = rng() * 360;
    const rad = (angDeg * Math.PI) / 180;
    const dist = style === "speckled" ? 42 + rng() * 53 : 52 + rng() * 44;
    const color = palette[j % palette.length];
    const rx = style === "speckled" ? 1.8 + rng() * 5.2 : 1.2 + rng() * 2.8;
    const ry = rx * (0.55 + rng() * 0.65);
    blobs.push({
      id: `sp-${j}`,
      cx: Number((100 + Math.cos(rad) * dist).toFixed(2)),
      cy: Number((100 + Math.sin(rad) * dist).toFixed(2)),
      rx: Number(rx.toFixed(2)),
      ry: Number(ry.toFixed(2)),
      rotate: Math.round(angDeg),
      color,
      opacity: style === "speckled" ? 0.45 + rng() * 0.48 : 0.68 + rng() * 0.28,
    });
  }

  return {
    filaments,
    blobs,
    hasCenterStarburstHalo: style === "starburst",
    starburstHaloColor: palette[0],
  };
}
