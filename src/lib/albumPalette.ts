export interface AlbumPalette {
  isDarkAmbient: boolean;
  canvas: string;
  cloud1: string;
  cloud2: string;
  cloud3: string;
  ink: string;
  muted: string;
  accent: string;
  accentHover: string;
  accentBorder: string;
  accentInk: string;
  accent2: string;
  accent2Border: string;
  accent2Ink: string;
  border: string;
  glow: string;
  shadow: string;
  eqLow: string;
  eqMid: string;
  eqHigh: string;
  eqPeak: string;
  progressFrom: string;
  progressVia: string;
  progressTo: string;
  swatches: [string, string, string];
}

export const DEFAULT_AMBIENT_PALETTE: AlbumPalette = {
  isDarkAmbient: false,
  canvas: "#F5F5F7",
  cloud1: "rgba(250, 45, 72, 0.10)",
  cloud2: "rgba(120, 165, 255, 0.12)",
  cloud3: "rgba(190, 180, 225, 0.14)",
  ink: "#1D1D1F",
  muted: "#6E6E73",
  accent: "#FA2D48",
  accentHover: "#E0203B",
  accentBorder: "rgba(0, 0, 0, 0.06)",
  accentInk: "#FFFFFF",
  accent2: "rgba(118, 118, 128, 0.12)",
  accent2Border: "rgba(0, 0, 0, 0.07)",
  accent2Ink: "#1D1D1F",
  border: "rgba(0, 0, 0, 0.08)",
  glow: "rgba(250, 45, 72, 0.28)",
  shadow: "rgba(0, 0, 0, 0.09)",
  eqLow: "#FA2D48",
  eqMid: "#FF6482",
  eqHigh: "#64D2FF",
  eqPeak: "#FFFFFF",
  progressFrom: "#FA2D48",
  progressVia: "#FA2D48",
  progressTo: "#FF6482",
  swatches: ["#FA2D48", "#E5E5EA", "#64D2FF"],
};

interface HSL {
  h: number; // 0..360
  s: number; // 0..100
  l: number; // 0..100
}

interface RGB {
  r: number;
  g: number;
  b: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function rgbToHsl(r: number, g: number, b: number): HSL {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;

  if (d === 0) {
    return { h: 0, s: 0, l: l * 100 };
  }

  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  switch (max) {
    case rn:
      h = (gn - bn) / d + (gn < bn ? 6 : 0);
      break;
    case gn:
      h = (bn - rn) / d + 2;
      break;
    default:
      h = (rn - gn) / d + 4;
      break;
  }
  h /= 6;
  return { h: h * 360, s: s * 100, l: l * 100 };
}

function hslToRgb(h: number, s: number, l: number): RGB {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;

  if (sn === 0) {
    const v = Math.round(ln * 255);
    return { r: v, g: v, b: v };
  }

  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  return {
    r: Math.round(hue2rgb(hn + 1 / 3) * 255),
    g: Math.round(hue2rgb(hn) * 255),
    b: Math.round(hue2rgb(hn - 1 / 3) * 255),
  };
}

function hslHex(h: number, s: number, l: number): string {
  const { r, g, b } = hslToRgb(h, s, l);
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

function hslRgba(h: number, s: number, l: number, a: number): string {
  const { r, g, b } = hslToRgb(h, s, l);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function relativeLuminance(hex: string): number {
  const cleaned = hex.replace("#", "");
  const r = parseInt(cleaned.slice(0, 2), 16) / 255;
  const g = parseInt(cleaned.slice(2, 4), 16) / 255;
  const b = parseInt(cleaned.slice(4, 6), 16) / 255;
  const lin = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function pickContrastInk(bgHex: string): string {
  return relativeLuminance(bgHex) > 0.36 ? "#181224" : "#FAF8FF";
}

function hueDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

function buildAmbientPalette(
  primary: HSL,
  secondary: HSL,
  tertiary: HSL,
  avgLuma: number,
  isMonochrome: boolean,
): AlbumPalette {
  const pHue = primary.h;
  const sHue = secondary.h;
  const tHue = tertiary.h;

  // True cover saturation & luminance — only genuinely pale/white covers stay light ambient;
  // rich, saturated, moody, or dark covers render as deep immersive Apple-Music-style ambient color.
  const isDarkAmbient = avgLuma < 72;

  const pSat = isMonochrome ? 6 : clamp(primary.s, 36, 94);
  const sSat = isMonochrome ? 8 : clamp(secondary.s, 34, 92);
  const tSat = isMonochrome ? 6 : clamp(tertiary.s, 32, 90);

  const canvas = isDarkAmbient
    ? hslHex(
        pHue,
        isMonochrome ? 6 : clamp(pSat * 0.58, 16, 52),
        isMonochrome ? clamp(avgLuma * 0.28, 7, 13) : clamp(avgLuma * 0.3, 9, 17),
      )
    : hslHex(pHue, isMonochrome ? 5 : clamp(pSat * 0.28, 8, 28), clamp(avgLuma, 91, 97));

  const cloud1 = isDarkAmbient
    ? hslRgba(pHue, isMonochrome ? 10 : clamp(pSat, 42, 86), clamp(primary.l, 34, 52), 0.44)
    : hslRgba(pHue, isMonochrome ? 10 : clamp(pSat, 40, 76), clamp(primary.l, 66, 80), 0.32);

  const cloud2 = isDarkAmbient
    ? hslRgba(sHue, isMonochrome ? 10 : clamp(sSat, 40, 84), clamp(secondary.l, 36, 54), 0.38)
    : hslRgba(sHue, isMonochrome ? 10 : clamp(sSat, 38, 74), clamp(secondary.l, 66, 81), 0.28);

  const cloud3 = isDarkAmbient
    ? hslRgba(tHue, isMonochrome ? 8 : clamp(tSat, 36, 80), clamp(tertiary.l, 32, 50), 0.34)
    : hslRgba(tHue, isMonochrome ? 8 : clamp(tSat, 36, 72), clamp(tertiary.l, 68, 82), 0.26);

  // Clean high-contrast accent button colors
  const accentL = isDarkAmbient
    ? clamp(primary.l, 48, 62)
    : clamp(primary.l, 44, 58);
  const accent = isMonochrome
    ? isDarkAmbient
      ? "#F5F5F7"
      : "#1D1D1F"
    : hslHex(pHue, clamp(pSat, 52, 88), accentL);
  const accentHover = isMonochrome
    ? isDarkAmbient
      ? "#FFFFFF"
      : "#000000"
    : hslHex(pHue, clamp(pSat + 4, 56, 92), clamp(accentL + (isDarkAmbient ? 6 : -6), 24, 72));
  const accentBorder = isDarkAmbient
    ? "rgba(255, 255, 255, 0.24)"
    : "rgba(0, 0, 0, 0.08)";
  const accentInk = pickContrastInk(accent);

  const accent2L = isDarkAmbient
    ? clamp(secondary.l, 36, 52)
    : clamp(secondary.l, 78, 90);
  const accent2 = isMonochrome
    ? isDarkAmbient
      ? "#2C2C32"
      : "#E5E5EA"
    : hslHex(sHue, clamp(sSat * 0.6, 22, 62), accent2L);
  const accent2Border = isDarkAmbient
    ? "rgba(255, 255, 255, 0.18)"
    : "rgba(0, 0, 0, 0.08)";
  const accent2Ink = pickContrastInk(accent2);

  const ink = isDarkAmbient ? "#F5F5F7" : "#1D1D1F";
  const muted = isDarkAmbient ? "rgba(245, 245, 247, 0.68)" : "#6E6E73";
  const border = isDarkAmbient
    ? "rgba(255, 255, 255, 0.12)"
    : "rgba(0, 0, 0, 0.08)";
  const glow = hslRgba(
    pHue,
    isMonochrome ? 10 : clamp(pSat, 42, 86),
    isDarkAmbient ? clamp(primary.l, 44, 60) : clamp(primary.l, 54, 70),
    isDarkAmbient ? 0.45 : 0.34,
  );
  const shadow = isDarkAmbient
    ? "rgba(0, 0, 0, 0.44)"
    : "rgba(0, 0, 0, 0.1)";

  // VFD Equalizer LEDs matching actual cover tones (bright enough to glow cleanly inside smoked bezel)
  const eqLow = isMonochrome
    ? "#E2E8F0"
    : hslHex(pHue, clamp(pSat, 58, 95), clamp(primary.l, 60, 74));
  const eqMid = isMonochrome
    ? "#CBD5E1"
    : hslHex(sHue, clamp(sSat, 56, 94), clamp(secondary.l, 62, 76));
  const eqHigh = isMonochrome
    ? "#F8FAFC"
    : hslHex(tHue, clamp(tSat, 54, 92), clamp(tertiary.l, 64, 78));
  const eqPeak = isMonochrome
    ? "#FFFFFF"
    : hslHex(sHue, clamp(sSat + 8, 66, 98), 84);

  return {
    isDarkAmbient,
    canvas,
    cloud1,
    cloud2,
    cloud3,
    ink,
    muted,
    accent,
    accentHover,
    accentBorder,
    accentInk,
    accent2,
    accent2Border,
    accent2Ink,
    border,
    glow,
    shadow,
    eqLow,
    eqMid,
    eqHigh,
    eqPeak,
    progressFrom: eqLow,
    progressVia: eqMid,
    progressTo: eqHigh,
    swatches: [eqLow, eqMid, eqHigh],
  };
}

function samplePaletteFromImage(img: HTMLImageElement): AlbumPalette | null {
  const size = 36;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, size, size);
  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, size, size).data;
  } catch {
    return null;
  }

  const BUCKETS = 36; // 10-degree hue buckets
  const scores = new Float32Array(BUCKETS);
  const sumH = new Float32Array(BUCKETS);
  const sumS = new Float32Array(BUCKETS);
  const sumL = new Float32Array(BUCKETS);
  const counts = new Float32Array(BUCKETS);

  let colorfulPixels = 0;
  let totalLuma = 0;
  let totalPixels = 0;

  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    if (alpha < 128) continue;

    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const hsl = rgbToHsl(r, g, b);

    totalPixels += 1;
    totalLuma += hsl.l;

    // Only skip extreme crushed black or pure blown-out white noise
    if (hsl.l < 5 || hsl.l > 95 || hsl.s < 9) {
      continue;
    }

    colorfulPixels += 1;
    const bucket = Math.floor(hsl.h / 10) % BUCKETS;
    const weight = 0.4 + (hsl.s / 100) * 1.5;

    scores[bucket] += weight;
    sumH[bucket] += hsl.h * weight;
    sumS[bucket] += hsl.s * weight;
    sumL[bucket] += hsl.l * weight;
    counts[bucket] += weight;
  }

  if (totalPixels === 0) return null;

  const avgLuma = totalLuma / totalPixels;
  const colorfulRatio = colorfulPixels / totalPixels;

  if (colorfulRatio < 0.06) {
    return buildAmbientPalette(
      { h: 225, s: 8, l: avgLuma },
      { h: 245, s: 10, l: clamp(avgLuma + 10, 20, 88) },
      { h: 205, s: 8, l: clamp(avgLuma - 8, 15, 82) },
      avgLuma,
      true,
    );
  }

  const rankedBuckets = Array.from({ length: BUCKETS }, (_, idx) => ({
    idx,
    score: scores[idx],
    h: counts[idx] > 0 ? sumH[idx] / counts[idx] : idx * 10 + 5,
    s: counts[idx] > 0 ? sumS[idx] / counts[idx] : 60,
    l: counts[idx] > 0 ? sumL[idx] / counts[idx] : 50,
  }))
    .filter((b) => b.score > 0)
    .sort((a, b) => b.score - a.score);

  if (rankedBuckets.length === 0) {
    return null;
  }

  const primary = rankedBuckets[0];

  const secondaryCandidate = rankedBuckets.find(
    (b) => hueDistance(b.h, primary.h) >= 28 && b.score >= primary.score * 0.12,
  );
  const secondary: HSL = secondaryCandidate
    ? { h: secondaryCandidate.h, s: secondaryCandidate.s, l: secondaryCandidate.l }
    : {
        h: (primary.h + 34) % 360,
        s: clamp(primary.s * 0.92, 36, 88),
        l: clamp(primary.l + 10, 32, 68),
      };

  const tertiaryCandidate = rankedBuckets.find(
    (b) =>
      hueDistance(b.h, primary.h) >= 28 &&
      hueDistance(b.h, secondary.h) >= 28 &&
      b.score >= primary.score * 0.08,
  );
  const tertiary: HSL = tertiaryCandidate
    ? { h: tertiaryCandidate.h, s: tertiaryCandidate.s, l: tertiaryCandidate.l }
    : {
        h: (primary.h + 322) % 360,
        s: clamp(primary.s * 0.88, 34, 86),
        l: clamp(primary.l + 6, 30, 66),
      };

  return buildAmbientPalette(
    { h: primary.h, s: primary.s, l: primary.l },
    secondary,
    tertiary,
    avgLuma,
    false,
  );
}

const paletteCache = new Map<string, AlbumPalette>();

function toFastSamplingUrl(artUrl: string): string {
  return artUrl.includes("800x800")
    ? artUrl.replace("800x800", "100x100")
    : artUrl;
}

export async function extractAlbumPalette(
  artUrl: string | undefined,
): Promise<AlbumPalette> {
  if (!artUrl || typeof window === "undefined") {
    return DEFAULT_AMBIENT_PALETTE;
  }

  const cached = paletteCache.get(artUrl);
  if (cached) return cached;

  const sampleUrl = toFastSamplingUrl(artUrl);

  return new Promise<AlbumPalette>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.referrerPolicy = "no-referrer";

    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(DEFAULT_AMBIENT_PALETTE);
    }, 3500);

    img.onload = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      const extracted = samplePaletteFromImage(img) ?? DEFAULT_AMBIENT_PALETTE;
      paletteCache.set(artUrl, extracted);
      resolve(extracted);
    };

    img.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      resolve(DEFAULT_AMBIENT_PALETTE);
    };

    img.src = sampleUrl;
  });
}
