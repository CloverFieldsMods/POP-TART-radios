import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

export type PressingType = "liquid" | "splatter" | "color";

export type SplatterStyle = "starburst" | "streaks" | "speckled" | "multicolor";

export interface PressingVariant {
  id: string;
  label: string;
  pressingType: PressingType | null;
  primaryHex: string;
  secondaryHex: string | null;
  splatterColors?: string[] | null;
  splatterStyle?: SplatterStyle | null;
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
  splatterStyle?: SplatterStyle | null;
  isTranslucent?: boolean;
  vinylColorLabel: string | null;
  pressingType: PressingType | null;
  pressingFormat: string | null;
  source: "discogs" | "musicbrainz" | "web-search" | null;
  variants?: PressingVariant[];
}

const PRESSING_TIER_PRIORITY: Record<PressingType, number> = {
  liquid: 3,
  splatter: 2,
  color: 1,
};

const COLOR_KEYWORDS: Array<{
  pattern: RegExp;
  hex: string;
  label: string;
  isFinishModifier?: boolean;
}> = [
  {
    pattern:
      /\b(light blue|sky blue|sea blue|ice blue|baby blue|powder blue|aqua|turquoise|cyan|sky)\b/i,
    hex: "#38BDF8",
    label: "Sky Blue",
  },
  {
    pattern:
      /\b(deep blue|cobalt|sapphire|navy|royal blue|electric blue|ocean blue|blue)\b/i,
    hex: "#1D4ED8",
    label: "Cobalt Blue",
  },
  {
    pattern:
      /\b(blood|ruby|crimson|cherry|burgundy|maroon|scarlet|oxblood|wine|red)\b/i,
    hex: "#B91C1C",
    label: "Ruby Red",
  },
  {
    pattern: /\b(coke bottle|seafoam|mint)\b/i,
    hex: "#34D399",
    label: "Mint Green",
  },
  {
    pattern: /\b(neon green|brat green|lime green|slime green|acid green|electric green|lime)\b/i,
    hex: "#24F03B",
    label: "Neon Green",
  },
  {
    pattern:
      /\b(emerald|forest|sage|olive|teal|green)\b/i,
    hex: "#16A34A",
    label: "Emerald Green",
  },
  {
    pattern: /\b(canary|lemon|neon yellow|yellow)\b/i,
    hex: "#EAB308",
    label: "Canary Yellow",
  },
  {
    pattern: /\b(gold|amber|honey|ochre|mustard|sunburst|champagne)\b/i,
    hex: "#D97706",
    label: "Gold Amber",
  },
  {
    pattern: /\b(orange|tangerine|peach|coral|flame|terracotta)\b/i,
    hex: "#EA580C",
    label: "Flame Orange",
  },
  {
    pattern: /\b(hot pink|neon pink|magenta|fuchsia|pink|rose|blush|flamingo)\b/i,
    hex: "#EC4899",
    label: "Hot Pink",
  },
  {
    pattern: /\b(lilac|lavender)\b/i,
    hex: "#A78BFA",
    label: "Lavender",
  },
  {
    pattern: /\b(purple|violet|plum|grape|amethyst)\b/i,
    hex: "#7C3AED",
    label: "Violet",
  },
  {
    pattern: /\b(espresso|coffee|chocolate|chestnut|mahogany|brown)\b/i,
    hex: "#78350F",
    label: "Espresso Brown",
  },
  {
    pattern: /\b(white|bone|cream|ivory|milky|off-white|alabaster)\b/i,
    hex: "#F1ECE1",
    label: "Bone Cream",
    isFinishModifier: true,
  },
  {
    pattern: /\b(silver|grey|gray|smoke|smoky|platinum|pewter|glitter)\b/i,
    hex: "#94A3B8",
    label: "Smoky Silver",
    isFinishModifier: true,
  },
  {
    pattern:
      /\b(clear|transparent|translucent|crystal|frosted|ultra clear)\b/i,
    hex: "#CFE2F4",
    label: "Crystal Clear",
    isFinishModifier: true,
  },
];

const BLACK_PRESSING_PATTERN =
  /\b(black vinyl|180g black|standard black|black|blk)\b/i;
const GENERIC_COLORED_PATTERN =
  /\b(colou?red|marbled?|swirl|bi-?colo?r|tri-?colo?r|split-?colou?r|rainbow|neon|pinwheel|galaxy)\b/i;
const TRANSLUCENT_FINISH_PATTERN =
  /\b(clear|transparent|translucent|crystal|frosted|coke bottle|milky(?:\s+clear)?|see[- ]?through|smoky|smoke|ice)\b/i;
const LIQUID_PATTERN =
  /\b((?:liquid|water|blood|oil|fluid|aqua|gel|tears|honey|milk(?:shake)?|wine|whisky|whiskey|champagne|soda|espresso|coffee|slime|marmalade)[\s-]?fill(?:ed)?|filled\s+(?:with|w\/)\s+(?:[a-z0-9'’"\s-]{0,30}\s+)?(?:liquid|water|blood|oil|slime|milk(?:shake)?|juice|wine|whisky|whiskey|champagne|soda|espresso|coffee|honey|gel|tears)|liquid[\s-]+(?:vinyl|lp|disc|edition)|(?:quad|red|blue|black|pink|green|orange|purple|clear|yellow|silver|magenta|pond\s+water)[\s-]+liquid\b|['’"]?strawberry\s+milkshake['’"]?\s*filled\s+(?:vinyl|lp|disc)|['’"]?bath\s+water['’"]?\s*filled\s+(?:vinyl|lp|disc)|['’"]?pink\s+champagne['’"]?\s+(?:edition\s+)?liquid\b)/i;
const PICTURE_EXCLUDED_PATTERN =
  /\b(picture\s*disc|pic\s*disc|pic\.?\s*disc|shaped\s*pic(?:ture)?|zoetrope(?:\s*(?:vinyl|picture|disc))?|pd\s*vinyl)\b/i;
const SPLATTER_PATTERN =
  /\b(splatter(?:ed)?|paint[\s-]?splatter|rainbow[\s-]?splatter|multi-?colou?r[\s-]?splatter)\b/i;
const STORE_EXCLUSIVE_PATTERN =
  /\b(exclusive|amazon|target|urban outfitters|rough trade|indie|spotify fans first|webstore|store exclusive|d2c|bad world|blood records|walmart|barnes|hmv|newbury|vinyl me please|vmp|record store day|rsd)\b/i;
const LIMITED_EDITION_PATTERN =
  /\b(limited|ltd|numbered|deluxe|special edition|collector'?s)\b/i;

export interface ParsedPressing {
  pressingType: PressingType;
  primaryHex: string;
  secondaryHex: string | null;
  splatterColors?: string[] | null;
  splatterStyle?: SplatterStyle | null;
  isTranslucent?: boolean;
  label: string;
  isSpecific: boolean;
}

function detectNamedColor(
  text: string,
  allowBlack = false,
): { hex: string; label: string; isSpecific: boolean } | null {
  if (!text) return null;

  // Prefer explicit vibrant hues over finish modifiers, and specific compound hues (e.g. "Baby Blue") over generic ("Blue")
  let bestHue: { index: number; isCompound: boolean; hex: string; label: string } | null = null;
  let earliestModifier: { index: number; hex: string; label: string } | null = null;

  for (const entry of COLOR_KEYWORDS) {
    const match = entry.pattern.exec(text);
    if (!match) continue;
    if (entry.isFinishModifier) {
      if (earliestModifier === null || match.index < earliestModifier.index) {
        earliestModifier = {
          index: match.index,
          hex: entry.hex,
          label: entry.label,
        };
      }
    } else {
      const isCompound = match[0].includes(" ");
      if (
        bestHue === null ||
        (isCompound && !bestHue.isCompound) ||
        (isCompound === bestHue.isCompound && match.index < bestHue.index)
      ) {
        bestHue = {
          index: match.index,
          isCompound,
          hex: entry.hex,
          label: entry.label,
        };
      }
    }
  }

  const picked = bestHue ?? earliestModifier;
  if (picked) {
    return {
      hex: picked.hex,
      label: picked.label,
      isSpecific: true,
    };
  }

  if (allowBlack && /\b(black|blk)\b/i.test(text)) {
    return { hex: "#181422", label: "Black", isSpecific: true };
  }

  return null;
}

function extractAllNamedColors(
  text: string,
  allowBlack = true,
  excludeHex?: string | null,
): Array<{ index: number; hex: string; label: string; isSpecific: boolean }> {
  if (!text) return [];
  let workingText = text;
  const matches: Array<{ index: number; hex: string; label: string; isSpecific: boolean }> = [];
  const seenHex = new Set<string>();
  if (excludeHex) seenHex.add(excludeHex.toUpperCase());

  for (const entry of COLOR_KEYWORDS) {
    // Skip generic clear modifier inside splatter ink list unless nothing else matches
    if (entry.hex === "#CFE2F4") continue;
    const match = entry.pattern.exec(workingText);
    if (!match) continue;
    const upper = entry.hex.toUpperCase();
    workingText =
      workingText.slice(0, match.index) +
      " ".repeat(match[0].length) +
      workingText.slice(match.index + match[0].length);
    if (!seenHex.has(upper)) {
      seenHex.add(upper);
      matches.push({
        index: match.index,
        hex: entry.hex,
        label: entry.label,
        isSpecific: true,
      });
    }
  }

  if (allowBlack) {
    const blkMatch = /\b(black|blk)\b/i.exec(workingText);
    if (blkMatch && !seenHex.has("#181422")) {
      seenHex.add("#181422");
      matches.push({
        index: blkMatch.index,
        hex: "#181422",
        label: "Black",
        isSpecific: true,
      });
    }
  }

  return matches.sort((a, b) => a.index - b.index).slice(0, 5);
}

function parseLiquidPressing(text: string): ParsedPressing | null {
  if (!LIQUID_PATTERN.test(text)) return null;

  let fluidHex = "#38BDF8";
  let fluidLabel = "Liquid-Filled Vinyl";

  if (/\bblood[\s-]?fill(?:ed)?\b/i.test(text)) {
    fluidHex = "#B91C1C";
    fluidLabel = "Blood-Filled Liquid Vinyl";
  } else if (/\bstrawberry\s+milkshake\b/i.test(text)) {
    fluidHex = "#F472B6";
    fluidLabel = "Strawberry Milkshake Liquid Vinyl";
  } else if (/\b(espresso|coffee)[\s-]?fill(?:ed)?\b/i.test(text)) {
    fluidHex = "#78350F";
    fluidLabel = "Espresso Liquid Vinyl";
  } else if (/\b(pink\s+champagne|champagne)[\s-]?(?:edition\s+)?liquid\b/i.test(text)) {
    fluidHex = "#F472B6";
    fluidLabel = "Pink Champagne Liquid Vinyl";
  } else if (/\b(water|tears|aqua)[\s-]?fill(?:ed)?\b/i.test(text)) {
    fluidHex = "#38BDF8";
    fluidLabel = "Water-Filled Liquid Vinyl";
  } else if (/\b(honey|gold|amber|whisky|whiskey|marmalade)[\s-]?fill(?:ed)?\b/i.test(text)) {
    fluidHex = "#F59E0B";
    fluidLabel = "Amber Liquid-Filled Vinyl";
  } else if (/\bslime[\s-]?fill(?:ed)?\b/i.test(text)) {
    fluidHex = "#24F03B";
    fluidLabel = "Slime Green Liquid Vinyl";
  } else if (/\bwine[\s-]?fill(?:ed)?\b/i.test(text)) {
    fluidHex = "#9F1239";
    fluidLabel = "Wine Liquid Vinyl";
  } else if (/\boil[\s-]?fill(?:ed)?\b/i.test(text)) {
    fluidHex = "#6366F1";
    fluidLabel = "Oil-Slick Liquid Vinyl";
  } else {
    const named = detectNamedColor(
      text.replace(/\b(clear|transparent|translucent|crystal)\b/gi, " "),
      true,
    );
    if (named) {
      fluidHex = named.hex;
      fluidLabel = `${named.label} Liquid Vinyl`;
    }
  }

  return {
    pressingType: "liquid",
    primaryHex: "#CFE2F4",
    secondaryHex: fluidHex,
    splatterColors: null,
    splatterStyle: null,
    isTranslucent: true,
    label: fluidLabel,
    isSpecific: true,
  };
}

function isPictureDiscText(
  text: string,
  includeDiscogsPicToken = false,
): boolean {
  return (
    PICTURE_EXCLUDED_PATTERN.test(text) ||
    (includeDiscogsPicToken && /(?:^|[\s,|/])pic(?:$|[\s,|/])/i.test(text))
  );
}

function parseSplatterPressing(text: string): ParsedPressing | null {
  if (!SPLATTER_PATTERN.test(text)) return null;

  const isRainbow = /\b(rainbow|multi-?colou?r)\b/i.test(text);
  const splitMatch = text.match(
    /([^;()]{2,56}?)\s+(?:with|w\/|on)\s+([^;()]{2,80}?)\s+splatter/i,
  );

  const baseSegment = splitMatch ? splitMatch[1] : "";
  const splatterSegment = splitMatch
    ? splitMatch[2]
    : text.match(/([a-z0-9\s,&+\/-]{2,54})\s+splatter/i)?.[1] ?? text;

  let baseColor = baseSegment ? detectNamedColor(baseSegment, true) : null;
  let splatterHits = extractAllNamedColors(
    splatterSegment,
    true,
    baseColor?.hex ?? null,
  );

  if (splatterHits.length === 0 && !splitMatch) {
    splatterHits = extractAllNamedColors(text, true, baseColor?.hex ?? null);
  }

  const primarySplatter = isRainbow
    ? { hex: "rainbow", label: "Rainbow", isSpecific: true }
    : splatterHits[0] ?? detectNamedColor(text, true);

  if (!baseColor) {
    const remainingText = splatterSegment
      ? text.replace(splatterSegment, " ")
      : primarySplatter
        ? text.replace(new RegExp(primarySplatter.label, "gi"), " ")
        : text;
    baseColor = detectNamedColor(remainingText, false) ?? {
      hex: "#CFE2F4",
      label: "Crystal Clear",
      isSpecific: false,
    };
  }

  const isTranslucent =
    baseColor.hex === "#CFE2F4" ||
    TRANSLUCENT_FINISH_PATTERN.test(baseSegment || text);

  const splatterColors: string[] = isRainbow
    ? ["#EC4899", "#38BDF8", "#FBBF24", "#34D399", "#8B5CF6"]
    : splatterHits.length > 0
      ? splatterHits.map((c) => c.hex)
      : [primarySplatter?.hex ?? "#EC4899"];

  let splatterStyle: SplatterStyle = "streaks";
  if (/\b(starburst|pinwheel|sunburst|burst|corona)\b/i.test(text)) {
    splatterStyle = "starburst";
  } else if (isRainbow || splatterColors.length >= 3) {
    splatterStyle = "multicolor";
  } else if (
    /\b(speckle|speckled|confetti|dot|spatter)\b/i.test(text) ||
    (isTranslucent &&
      baseColor.hex !== "#CFE2F4" &&
      baseColor.hex !== "#F1ECE1" &&
      baseColor.hex !== "#94A3B8")
  ) {
    splatterStyle = "speckled";
  } else if (
    splatterColors.includes("#181422") ||
    baseColor.hex === "#24F03B" ||
    baseColor.hex === "#94A3B8"
  ) {
    splatterStyle = "starburst";
  }

  const secondaryHex = isRainbow ? "rainbow" : splatterColors[0] ?? "#EC4899";
  const splatterSummaryLabel = isRainbow
    ? "Rainbow"
    : splatterHits.length > 1
      ? splatterHits.map((c) => c.label).slice(0, 3).join(" & ")
      : primarySplatter?.label ?? "";

  const basePrefix =
    isTranslucent &&
    baseColor.label !== "Crystal Clear" &&
    baseColor.label !== "Smoky Silver" &&
    !/translucent|clear/i.test(baseColor.label)
      ? `Translucent ${baseColor.label}`
      : baseColor.label;

  const label =
    splatterSummaryLabel && baseColor.isSpecific
      ? `${basePrefix} w/ ${splatterSummaryLabel} Splatter`
      : splatterSummaryLabel
        ? `${splatterSummaryLabel} Splatter Vinyl`
        : "Splatter Vinyl";

  return {
    pressingType: "splatter",
    primaryHex: baseColor.hex,
    secondaryHex,
    splatterColors,
    splatterStyle,
    isTranslucent,
    label,
    isSpecific: Boolean(primarySplatter?.isSpecific),
  };
}

export function detectSpecialPressing(
  text: string,
  options?: { includeDiscogsPicToken?: boolean },
): ParsedPressing | null {
  if (!text) return null;

  // Priority order: liquid > splatter > color (picture discs intentionally excluded)
  const liquid = parseLiquidPressing(text);
  if (liquid) return liquid;

  const splatter = parseSplatterPressing(text);
  if (splatter) return splatter;

  if (isPictureDiscText(text, Boolean(options?.includeDiscogsPicToken))) {
    return null;
  }

  const isTranslucent = TRANSLUCENT_FINISH_PATTERN.test(text);
  const color = detectNamedColor(text, false);
  if (color) {
    const labelPrefix =
      isTranslucent &&
      color.label !== "Crystal Clear" &&
      color.label !== "Smoky Silver" &&
      !/translucent|clear/i.test(color.label)
        ? `Translucent ${color.label}`
        : color.label;
    return {
      pressingType: "color",
      primaryHex: color.hex,
      secondaryHex: null,
      splatterColors: null,
      splatterStyle: null,
      isTranslucent: isTranslucent || color.hex === "#CFE2F4",
      label: `${labelPrefix} Vinyl`,
      isSpecific: true,
    };
  }

  if (GENERIC_COLORED_PATTERN.test(text)) {
    return {
      pressingType: "color",
      primaryHex: "#7C3AED",
      secondaryHex: null,
      splatterColors: null,
      splatterStyle: null,
      isTranslucent,
      label: isTranslucent ? "Translucent Colored Vinyl" : "Colored Edition Vinyl",
      isSpecific: false,
    };
  }

  return null;
}

function isBlackOnlyPressing(text: string): boolean {
  if (!text) return false;
  return BLACK_PRESSING_PATTERN.test(text) && !detectSpecialPressing(text);
}

function scorePressingCandidate(
  pressing: ParsedPressing | null,
  rawText: string,
  hasArt: boolean,
  preferAlbumFormat = false,
): number {
  let score = 0;
  if (pressing) {
    // Strictly enforce tier priority: liquid > splatter > color
    score += PRESSING_TIER_PRIORITY[pressing.pressingType] * 10000;
    if (pressing.isSpecific) score += 120;
    if (
      pressing.pressingType === "color" &&
      (pressing.label === "Crystal Clear Vinyl" || pressing.label === "Bone Cream Vinyl")
    ) {
      // Slightly prefer vibrant colored pressings over generic clear/milky when exclusivity ties
      score -= 25;
    }
  } else if (isPictureDiscText(rawText, true)) {
    score -= 250;
  } else if (isBlackOnlyPressing(rawText)) {
    score -= 200;
  }

  if (/\bunofficial\b/i.test(rawText)) score -= 400;
  if (preferAlbumFormat && /\b(lp|album)\b/i.test(rawText)) score += 45;
  if (preferAlbumFormat && /\b(7"|single)\b/i.test(rawText)) score -= 30;
  // User preference: store-exclusive or limited editions rank first within equal pressing tiers
  if (STORE_EXCLUSIVE_PATTERN.test(rawText)) {
    score += 320;
  }
  if (LIMITED_EDITION_PATTERN.test(rawText)) {
    score += 150;
  }
  if (/\bvinyl\b|\blp\b/i.test(rawText)) score += 15;
  if (hasArt) score += 16;
  return score;
}

function pressingTierOf(type: PressingType | null | undefined): number {
  if (!type) return 0;
  return PRESSING_TIER_PRIORITY[type] ?? 0;
}

function extractVaultTag(rawText: string): string | null {
  if (!rawText) return null;
  if (/\bbad\s+world\b/i.test(rawText)) return "Bad World";
  if (/\bblood\s+records\b/i.test(rawText)) return "Blood Records";
  if (/\brough\s+trade\b/i.test(rawText)) return "Rough Trade";
  if (/\burban\s+outfitters\b/i.test(rawText)) return "Urban Outfitters";
  if (/\btarget\b/i.test(rawText)) return "Target Exclusive";
  if (/\bamazon\b/i.test(rawText)) return "Amazon Exclusive";
  if (/\bvinyl\s+me,?\s*please\b|\bvmp\b/i.test(rawText)) return "Vinyl Me, Please";
  if (/\brecord\s+store\s+day\b|\brsd\b/i.test(rawText)) return "Record Store Day";
  if (/\bspotify\s+fans\s+first\b/i.test(rawText)) return "Spotify Fans First";
  if (/\bindie\s*(?:exclusive|record\s*store)?\b/i.test(rawText)) return "Indie Exclusive";
  if (/\b(webstore|artist\s*store|d2c)\b/i.test(rawText)) return "Webstore Exclusive";
  if (STORE_EXCLUSIVE_PATTERN.test(rawText)) return "Exclusive Edition";
  if (LIMITED_EDITION_PATTERN.test(rawText)) return "Limited Edition";
  return null;
}

function buildVariantKey(v: Pick<PressingVariant, "label" | "pressingType" | "primaryHex" | "vaultTag">): string {
  return [
    v.label.toLowerCase().trim(),
    v.pressingType ?? "std",
    v.primaryHex.toLowerCase(),
    (v.vaultTag ?? "").toLowerCase(),
  ].join("|");
}

function mergePressingVariants(
  ...lists: Array<PressingVariant[] | undefined>
): PressingVariant[] {
  const map = new Map<string, PressingVariant>();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const v of list) {
      if (!v || !v.label) continue;
      const key = buildVariantKey(v);
      const existing = map.get(key);
      if (!existing) {
        map.set(key, v);
      } else if (!existing.artUrl && v.artUrl) {
        map.set(key, { ...existing, artUrl: v.artUrl });
      }
    }
  }
  const tierRank = (t: PressingType | null) => (t ? PRESSING_TIER_PRIORITY[t] ?? 0 : 0);
  return Array.from(map.values())
    .sort((a, b) => {
      const td = tierRank(b.pressingType) - tierRank(a.pressingType);
      if (td !== 0) return td;
      const va = a.vaultTag ? 1 : 0;
      const vb = b.vaultTag ? 1 : 0;
      if (vb !== va) return vb - va;
      return (b.artUrl ? 1 : 0) - (a.artUrl ? 1 : 0);
    })
    .slice(0, 18);
}

function makeVariantId(label: string, source: string, idx: number): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 28);
  return `${source}-${slug || "pressing"}-${idx}`;
}

function pickHigherPriorityResult(
  a: DiscArtMetadata | null,
  b: DiscArtMetadata | null,
): DiscArtMetadata | null {
  if (!a) return b;
  if (!b) return a;
  const mergedVariants = mergePressingVariants(a.variants, b.variants);
  const tierA = pressingTierOf(a.pressingType);
  const tierB = pressingTierOf(b.pressingType);
  if (tierB > tierA) {
    // Preserve disc art from A if B doesn't have one
    return {
      ...b,
      discArtUrl: b.discArtUrl ?? a.discArtUrl,
      variants: mergedVariants,
    };
  }
  if (tierA > tierB) {
    return {
      ...a,
      discArtUrl: a.discArtUrl ?? b.discArtUrl,
      variants: mergedVariants,
    };
  }
  // Equal tier: prefer whichever has color/art
  if (!a.discArtUrl && b.discArtUrl) {
    return { ...a, discArtUrl: b.discArtUrl, variants: mergedVariants };
  }
  return { ...a, variants: mergedVariants };
}

function toHttpsUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("http://")) {
    return `https://${trimmed.slice("http://".length)}`;
  }
  if (trimmed.startsWith("https://")) {
    return trimmed;
  }
  return null;
}

async function fetchJsonWithTimeout(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 5500,
): Promise<{ status: number; data: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      headers,
      signal: controller.signal,
    });
    if (!response.ok) {
      return { status: response.status, data: null };
    }
    const data = await response.json();
    return { status: response.status, data };
  } catch {
    return { status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

// Strict 1 req/sec queue for MusicBrainz so burst requests don't trigger 503 busy responses
let mbQueueTail: Promise<void> = Promise.resolve();
let lastMbRequestAt = 0;

function enqueueMusicBrainz<T>(fn: () => Promise<T>): Promise<T> {
  const run = mbQueueTail.then(async () => {
    const elapsed = Date.now() - lastMbRequestAt;
    if (elapsed < 1050) {
      await new Promise((resolve) => setTimeout(resolve, 1050 - elapsed));
    }
    try {
      return await fn();
    } finally {
      lastMbRequestAt = Date.now();
    }
  });
  mbQueueTail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function cleanReleaseTarget(raw: string): string {
  return raw
    .replace(/[\u2018\u2019\u201A\u201B\u2032\u2035]/g, "'")
    .replace(
      /\s*[\[(](?:deluxe|expanded|complete|anniversary|remaster(?:ed)?|explicit|clean|bonus\s*tracks?|edition|version|single|ep|amazon|target|indie|exclusive|vinyl)[^\])]*[\])]/gi,
      "",
    )
    .replace(/\s*-\s*(?:single|ep|deluxe edition|remastered|explicit|clean)\s*$/i, "")
    .trim();
}

function primaryArtist(raw: string): string {
  return raw.split(/,|&|\bfeat\.?\b|\bft\.?\b/i)[0].trim();
}

const CENSOR_QUERY_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bf\*+ck/gi, "fuck"],
  [/\bf\*+k/gi, "fuck"],
  [/\bs\*+t/gi, "shit"],
  [/\bb\*+ch/gi, "bitch"],
  [/\ba\*+s?\b/gi, "ass"],
];

function expandReleaseSearchVariants(raw: string): string[] {
  const cleaned = cleanReleaseTarget(raw);
  if (!cleaned) return [];
  const variants = new Set<string>([cleaned]);

  let uncensored = cleaned;
  for (const [pattern, replacement] of CENSOR_QUERY_REPLACEMENTS) {
    uncensored = uncensored.replace(pattern, replacement);
  }
  if (uncensored !== cleaned) {
    variants.add(uncensored);
  }
  // Also try single-star variant if double-star is used, and vice versa
  if (/\*{2,}/.test(cleaned)) {
    variants.add(cleaned.replace(/\*{2,}/g, "*"));
  }
  if (/\bfuck/i.test(cleaned)) {
    variants.add(cleaned.replace(/\bfuck/gi, "f*ck"));
    variants.add(cleaned.replace(/\bfuck/gi, "f**k"));
  }
  return Array.from(variants);
}

function normalizeComparableText(raw: string): string {
  return cleanReleaseTarget(raw)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\(\d+\)\s*$/g, "")
    .replace(/[^a-z0-9*\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeTitleTokens(raw: string): string[] {
  return normalizeComparableText(raw)
    .split(" ")
    .map((t) => t.replace(/^\*+|\*+$/g, (m) => m))
    .filter((t) => t.replace(/\*/g, "").length > 0);
}

function censorTokensMatch(a: string, b: string): boolean {
  if (a === b) return true;
  const aHasStar = a.includes("*");
  const bHasStar = b.includes("*");
  if (!aHasStar && !bHasStar) return false;

  const matchesMask = (masked: string, candidate: string): boolean => {
    const cleanCand = candidate.replace(/\*/g, "");
    if (!cleanCand) return false;
    const escaped = masked
      .split(/\*+/)
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("[a-z0-9*]*");
    return new RegExp(`^${escaped}$`, "i").test(candidate);
  };

  return (aHasStar && matchesMask(a, b)) || (bHasStar && matchesMask(b, a));
}

function stripDiscogsDisambiguation(raw: string): string {
  return raw.replace(/\s*\(\d+\)\s*/g, " ").replace(/\s+/g, " ").trim();
}

function artistsRoughlyMatch(expectedArtist: string, actualArtist: string): boolean {
  const exp = normalizeComparableText(stripDiscogsDisambiguation(primaryArtist(expectedArtist))).replace(/\*/g, "");
  const act = normalizeComparableText(stripDiscogsDisambiguation(actualArtist)).replace(/\*/g, "");
  if (!exp) return true;
  if (!act) return false;
  if (exp === act || act.includes(exp) || exp.includes(act)) return true;

  const expTokens = exp.split(" ").filter((t) => t.length >= 2);
  if (expTokens.length === 0) return false;
  const actSet = new Set(act.split(" ").filter(Boolean));
  const matched = expTokens.filter((t) => actSet.has(t)).length;
  return matched / expTokens.length >= 0.8;
}

function strictTitleMatch(expected: string, actual: string): boolean {
  const normExp = normalizeComparableText(expected);
  const normAct = normalizeComparableText(actual);
  if (!normExp || !normAct) return false;
  if (normExp === normAct) return true;

  const expTokens = normalizeTitleTokens(expected);
  const actTokens = normalizeTitleTokens(actual);
  if (expTokens.length === 0 || actTokens.length === 0) return false;

  const expInAct = expTokens.filter((et) =>
    actTokens.some((at) => censorTokensMatch(et, at)),
  ).length;
  const actInExp = actTokens.filter((at) =>
    expTokens.some((et) => censorTokensMatch(at, et)),
  ).length;

  // Both directions must strongly align while bridging censored asterisk tokens (f**king <-> fucking)
  return expInAct / expTokens.length >= 0.85 && actInExp / actTokens.length >= 0.6;
}

function splitDiscogsSearchTitle(rawTitle: string): {
  artistPart: string;
  releasePart: string;
} {
  const idx = rawTitle.indexOf(" - ");
  if (idx === -1) {
    return { artistPart: "", releasePart: rawTitle };
  }
  return {
    artistPart: rawTitle.slice(0, idx),
    releasePart: rawTitle.slice(idx + 3),
  };
}

function discogsReleaseMatchesTarget(
  rawTitle: string | undefined,
  artistTarget: string,
  albumTarget: string,
  trackTarget: string,
  explicitArtists?: string[],
): { matched: boolean; isAlbumMatch: boolean } {
  if (!rawTitle && (!explicitArtists || explicitArtists.length === 0)) {
    return { matched: false, isAlbumMatch: false };
  }

  const { artistPart, releasePart } = splitDiscogsSearchTitle(rawTitle ?? "");
  const artistCandidate =
    explicitArtists && explicitArtists.length > 0
      ? explicitArtists.join(" ")
      : artistPart || rawTitle || "";
  const titleCandidate = explicitArtists ? rawTitle ?? "" : releasePart;

  if (artistTarget && !artistsRoughlyMatch(artistTarget, artistCandidate)) {
    return { matched: false, isAlbumMatch: false };
  }

  if (albumTarget && strictTitleMatch(albumTarget, titleCandidate)) {
    return { matched: true, isAlbumMatch: true };
  }
  if (trackTarget && strictTitleMatch(trackTarget, titleCandidate)) {
    return { matched: true, isAlbumMatch: false };
  }

  return { matched: false, isAlbumMatch: false };
}

interface DiscogsSearchItem {
  id?: number;
  type?: string;
  master_id?: number;
  cover_image?: string;
  thumb?: string;
  format?: string[];
  label?: string[];
  title?: string;
}

interface DiscogsReleaseDetails {
  title?: string;
  artists?: Array<{ name?: string }>;
  labels?: Array<{ name?: string }>;
  formats?: Array<{ name?: string; text?: string; descriptions?: string[] }>;
  images?: Array<{ type?: string; uri?: string; uri150?: string }>;
  notes?: string;
}

function sanitizeLabelTextForColor(labelText: string): string {
  // Keep Bad World / Rough Trade / indie store context while stripping "Blood Records" so "Blood" doesn't false-tint non-red discs red
  return labelText.replace(/\bblood\s+records\b/gi, "SpecialtyRecords");
}

async function inspectDiscogsRelease(
  releaseId: number,
  headers: Record<string, string>,
  stripPhrase = "",
  expectedMatch?: { artist: string; album: string; title: string },
): Promise<{
  pressing: ParsedPressing | null;
  art: string | null;
  formatLabel: string | null;
  score: number;
  matched: boolean;
}> {
  const rel = await fetchJsonWithTimeout(
    `https://api.discogs.com/releases/${releaseId}`,
    headers,
  );
  const relData = rel.data as DiscogsReleaseDetails | null;
  if (!relData) {
    return { pressing: null, art: null, formatLabel: null, score: -1000, matched: false };
  }

  if (expectedMatch) {
    const artistNames = (relData.artists ?? [])
      .map((a) => stripDiscogsDisambiguation(a.name ?? ""))
      .filter(Boolean);
    const ver = discogsReleaseMatchesTarget(
      relData.title,
      expectedMatch.artist,
      expectedMatch.album,
      expectedMatch.title,
      artistNames,
    );
    if (!ver.matched) {
      return { pressing: null, art: null, formatLabel: null, score: -1000, matched: false };
    }
  }

  const fmtParts = (relData.formats ?? []).map((f) =>
    [f.name, f.text, ...(f.descriptions ?? [])].filter(Boolean).join(" "),
  );
  const fmtDetails = fmtParts.join(" ");
  const isVinyl = /\b(vinyl|lp|12"|7"|10")\b/i.test(fmtDetails);
  const labelNames = (relData.labels ?? []).map((l) => l.name ?? "").filter(Boolean).join(" ");
  const notesSafe = stripPhrase
    ? (relData.notes ?? "").replace(new RegExp(stripPhrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), " ")
    : relData.notes ?? "";
  const colorSafeNotes = sanitizeLabelTextForColor(notesSafe);
  const colorInput = `${fmtDetails} ${colorSafeNotes}`.trim();
  const scoreInput = `${fmtDetails} ${labelNames} ${notesSafe}`.trim();

  const pressing = isVinyl
    ? detectSpecialPressing(colorInput, { includeDiscogsPicToken: true })
    : null;

  const primaryImg =
    relData.images?.find((img) => img.type === "primary") ?? relData.images?.[0];
  const imgUrl = toHttpsUrl(primaryImg?.uri) ?? toHttpsUrl(primaryImg?.uri150);
  const validArt = imgUrl && !imgUrl.includes("spacer.gif") ? imgUrl : null;
  const formatLabel = fmtParts[0]?.trim() || null;
  const score = scorePressingCandidate(
    pressing,
    scoreInput,
    Boolean(validArt),
    Boolean(expectedMatch?.album),
  );

  return { pressing, art: validArt, formatLabel, score, matched: true };
}

async function lookupViaDiscogsApi(
  artist: string,
  title: string,
  album: string,
): Promise<DiscArtMetadata | null> {
  const token = process.env.DISCOGS_TOKEN?.trim();
  if (!token) return null;

  const artistTarget = primaryArtist(artist);
  const cleanAlbum = cleanReleaseTarget(album);
  const cleanTitle = cleanReleaseTarget(title);
  const targetRelease = cleanAlbum || cleanTitle;
  const titleVariants = expandReleaseSearchVariants(targetRelease);
  const query = [artistTarget, titleVariants[0] ?? targetRelease].filter(Boolean).join(" ");
  if (!query) return null;

  const headers = {
    Authorization: `Discogs token=${token}`,
    "User-Agent": "POPStudio/1.0 (+https://github.com/CloverFieldsMods)",
  };

  // Query structured artist + release_title across primary & uncensored variants, plus master releases
  const primarySearchUrls: string[] = [];
  for (const variant of titleVariants.slice(0, 2)) {
    primarySearchUrls.push(
      artistTarget
        ? `https://api.discogs.com/database/search?artist=${encodeURIComponent(artistTarget)}&release_title=${encodeURIComponent(variant)}&type=release&format=Vinyl&per_page=50`
        : `https://api.discogs.com/database/search?release_title=${encodeURIComponent(variant)}&type=release&format=Vinyl&per_page=50`,
    );
  }
  const masterSearchUrl = artistTarget
    ? `https://api.discogs.com/database/search?artist=${encodeURIComponent(artistTarget)}&release_title=${encodeURIComponent(titleVariants[0] ?? targetRelease)}&type=master&per_page=15`
    : `https://api.discogs.com/database/search?release_title=${encodeURIComponent(titleVariants[0] ?? targetRelease)}&type=master&per_page=15`;

  const [primaryResponses, masterRes] = await Promise.all([
    Promise.all(primarySearchUrls.map((u) => fetchJsonWithTimeout(u, headers))),
    fetchJsonWithTimeout(masterSearchUrl, headers),
  ]);

  const seenReleaseIds = new Set<number>();
  const collectedReleases: DiscogsSearchItem[] = [];
  const pushItems = (items: DiscogsSearchItem[] | undefined) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (typeof item.id === "number") {
        if (seenReleaseIds.has(item.id)) continue;
        seenReleaseIds.add(item.id);
      }
      collectedReleases.push(item);
    }
  };

  for (const r of primaryResponses) {
    pushItems((r.data as { results?: DiscogsSearchItem[] } | null)?.results);
  }
  const masterItems =
    (masterRes.data as { results?: DiscogsSearchItem[] } | null)?.results ?? [];

  const filterVerified = (items: DiscogsSearchItem[]) =>
    items
      .map((item) => ({
        item,
        match: discogsReleaseMatchesTarget(
          item.title,
          artistTarget,
          cleanAlbum,
          cleanTitle,
        ),
      }))
      .filter((entry) => entry.match.matched);

  let verifiedReleases = filterVerified(collectedReleases);
  const hasTier4InInitial = verifiedReleases.some((entry) => {
    const fmt = [...(entry.item.format ?? [])].join(" ");
    return detectSpecialPressing(fmt, { includeDiscogsPicToken: true })?.pressingType === "liquid";
  });
  const hasSplatterInInitial = verifiedReleases.some((entry) => {
    const fmt = [...(entry.item.format ?? [])].join(" ");
    return detectSpecialPressing(fmt, { includeDiscogsPicToken: true })?.pressingType === "splatter";
  });

  // Pass 2: If no liquid or splatter pressing was found yet (or initial search missed censored/punctuation titles),
  // query Discogs artist vinyl catalog, liquid, and splatter endpoints while respecting Discogs rate limits
  const splatterCandidateItems: DiscogsSearchItem[] = [];
  if (verifiedReleases.length === 0 || !hasTier4InInitial || !hasSplatterInInitial) {
    const specialtyQueryTitle = titleVariants[titleVariants.length - 1] ?? targetRelease;
    const specialtyRequests: Array<{ url: string; isSplatterQuery?: boolean }> = [];
    if (artistTarget) {
      specialtyRequests.push({
        url: `https://api.discogs.com/database/search?artist=${encodeURIComponent(artistTarget)}&type=release&format=Vinyl&per_page=50`,
      });
    }
    if (verifiedReleases.length === 0) {
      specialtyRequests.push({
        url: `https://api.discogs.com/database/search?q=${encodeURIComponent(`${artistTarget} ${specialtyQueryTitle}`)}&type=release&format=Vinyl&per_page=50`,
      });
    } else {
      if (!hasTier4InInitial) {
        specialtyRequests.push({
          url: `https://api.discogs.com/database/search?q=${encodeURIComponent(`${artistTarget} ${specialtyQueryTitle} liquid`)}&type=release&format=Vinyl&per_page=25`,
        });
      }
      if (!hasSplatterInInitial) {
        specialtyRequests.push({
          url: `https://api.discogs.com/database/search?q=${encodeURIComponent(`${artistTarget} ${specialtyQueryTitle} splatter`)}&type=release&format=Vinyl&per_page=25`,
          isSplatterQuery: true,
        });
      }
    }

    const specialtyResponses = await Promise.all(
      specialtyRequests.map(async (req) => ({
        isSplatterQuery: Boolean(req.isSplatterQuery),
        res: await fetchJsonWithTimeout(req.url, headers),
      })),
    );
    for (const { isSplatterQuery, res: sr } of specialtyResponses) {
      const items = (sr.data as { results?: DiscogsSearchItem[] } | null)?.results;
      pushItems(items);
      if (isSplatterQuery && Array.isArray(items)) {
        for (const entry of filterVerified(items)) {
          splatterCandidateItems.push(entry.item);
        }
      }
    }
    verifiedReleases = filterVerified(collectedReleases);
  }

  const verifiedMasters = filterVerified(masterItems);
  if (verifiedReleases.length === 0 && verifiedMasters.length === 0) {
    return null;
  }

  const preferAlbum = Boolean(cleanAlbum);
  const stripSafe = `${artist} ${title} ${album}`.trim();

  const itemScoreText = (item: DiscogsSearchItem) =>
    [...(item.format ?? []), ...(item.label ?? [])].join(" ");

  const ranked = [...verifiedReleases]
    .sort((a, b) => {
      if (a.match.isAlbumMatch !== b.match.isAlbumMatch) {
        return a.match.isAlbumMatch ? -1 : 1;
      }
      const aFormatText = [...(a.item.format ?? [])].join(" ");
      const bFormatText = [...(b.item.format ?? [])].join(" ");
      const aArt = Boolean(
        (toHttpsUrl(a.item.cover_image) ?? toHttpsUrl(a.item.thumb))?.includes("spacer.gif") === false,
      );
      const bArt = Boolean(
        (toHttpsUrl(b.item.cover_image) ?? toHttpsUrl(b.item.thumb))?.includes("spacer.gif") === false,
      );
      const aPressing = detectSpecialPressing(aFormatText, { includeDiscogsPicToken: true });
      const bPressing = detectSpecialPressing(bFormatText, { includeDiscogsPicToken: true });
      return (
        scorePressingCandidate(bPressing, itemScoreText(b.item), bArt, preferAlbum) -
        scorePressingCandidate(aPressing, itemScoreText(a.item), aArt, preferAlbum)
      );
    })
    .map((entry) => entry.item);

  let bestPressing: ParsedPressing | null = null;
  let bestScore = -1;
  let bestArt: string | null = null;
  let bestFormat: string | null = null;
  let masterId: number | undefined;

  for (const m of verifiedMasters) {
    const candidateId =
      typeof m.item.master_id === "number" && m.item.master_id > 0
        ? m.item.master_id
        : typeof m.item.id === "number" && m.item.id > 0
          ? m.item.id
          : undefined;
    if (candidateId) {
      masterId = candidateId;
      break;
    }
  }

  const discogsVariants: PressingVariant[] = [];
  let varSeq = 0;

  for (const item of ranked) {
    if (!masterId && typeof item.master_id === "number" && item.master_id > 0) {
      masterId = item.master_id;
    }
    const formatText = [...(item.format ?? [])].join(" ");
    const detected = detectSpecialPressing(formatText, {
      includeDiscogsPicToken: true,
    });
    const cover = toHttpsUrl(item.cover_image) ?? toHttpsUrl(item.thumb);
    const validCover = cover && !cover.includes("spacer.gif") ? cover : null;

    if (!bestArt && validCover) {
      bestArt = validCover;
      bestFormat = Array.isArray(item.format) ? item.format.slice(0, 3).join(" · ") : null;
    }

    const scoreRaw = itemScoreText(item);
    const candidateScore = scorePressingCandidate(
      detected,
      scoreRaw,
      Boolean(validCover),
      preferAlbum,
    );

    if (detected) {
      discogsVariants.push({
        id: makeVariantId(detected.label, "discogs", varSeq++),
        label: detected.label,
        pressingType: detected.pressingType,
        primaryHex: detected.primaryHex,
        secondaryHex: detected.secondaryHex,
        ...(detected.splatterColors ? { splatterColors: detected.splatterColors } : {}),
        ...(detected.splatterStyle ? { splatterStyle: detected.splatterStyle } : {}),
        ...(typeof detected.isTranslucent === "boolean"
          ? { isTranslucent: detected.isTranslucent }
          : {}),
        format: Array.isArray(item.format) && item.format.length > 0
          ? item.format.slice(0, 3).join(" · ")
          : "Vinyl LP",
        vaultTag: extractVaultTag(scoreRaw),
        artUrl: validCover,
        source: "discogs",
      });
    }

    if (detected && candidateScore > bestScore) {
      bestPressing = detected;
      bestScore = candidateScore;
      if (validCover) bestArt = validCover;
      bestFormat = Array.isArray(item.format) ? item.format.slice(0, 3).join(" · ") : null;
    }
  }

  // Inspect verified Master Versions (up to 100) where special & store-exclusive pressings are listed
  if (masterId && (!bestPressing || bestPressing.pressingType !== "liquid")) {
    const versionsRes = await fetchJsonWithTimeout(
      `https://api.discogs.com/masters/${masterId}/versions?format=Vinyl&per_page=100`,
      headers,
    );
    const versions = (
      versionsRes.data as {
        versions?: Array<{
          id?: number;
          format?: string;
          label?: string;
          title?: string;
          thumb?: string;
        }>;
      } | null
    )?.versions;

    if (Array.isArray(versions) && versions.length > 0) {
      const scoredVersions = versions
        .filter(
          (v) =>
            !v.title ||
            strictTitleMatch(targetRelease, v.title) ||
            (cleanTitle && strictTitleMatch(cleanTitle, v.title)),
        )
        .map((v) => {
          const text = `${v.format ?? ""}`;
          const pressing = detectSpecialPressing(text, {
            includeDiscogsPicToken: true,
          });
          return {
            v,
            pressing,
            score: scorePressingCandidate(
              pressing,
              `${text} ${v.label ?? ""}`,
              Boolean(v.thumb),
              preferAlbum,
            ),
          };
        })
        .filter((entry) => entry.pressing !== null)
        .sort((a, b) => b.score - a.score);

      for (const mv of scoredVersions.slice(0, 14)) {
        if (!mv.pressing) continue;
        const thumbUrl = toHttpsUrl(mv.v.thumb);
        discogsVariants.push({
          id: makeVariantId(mv.pressing.label, "discogs-mv", varSeq++),
          label: mv.pressing.label,
          pressingType: mv.pressing.pressingType,
          primaryHex: mv.pressing.primaryHex,
          secondaryHex: mv.pressing.secondaryHex,
          ...(mv.pressing.splatterColors ? { splatterColors: mv.pressing.splatterColors } : {}),
          ...(mv.pressing.splatterStyle ? { splatterStyle: mv.pressing.splatterStyle } : {}),
          ...(typeof mv.pressing.isTranslucent === "boolean"
            ? { isTranslucent: mv.pressing.isTranslucent }
            : {}),
          format: mv.v.format?.trim() || "Vinyl LP",
          vaultTag: extractVaultTag(`${mv.v.format ?? ""} ${mv.v.label ?? ""}`),
          artUrl: thumbUrl && !thumbUrl.includes("spacer.gif") ? thumbUrl : null,
          source: "discogs",
        });
      }

      for (const candidate of scoredVersions.slice(0, 2)) {
        if (!candidate.v.id) continue;
        const details = await inspectDiscogsRelease(
          candidate.v.id,
          headers,
          stripSafe,
          { artist: artistTarget, album: cleanAlbum, title: cleanTitle },
        );
        if (!details.matched) continue;
        const resolvedPressing = details.pressing ?? candidate.pressing;
        const resolvedScore = Math.max(details.score, candidate.score);
        if (resolvedPressing) {
          discogsVariants.push({
            id: makeVariantId(resolvedPressing.label, "discogs-rel", varSeq++),
            label: resolvedPressing.label,
            pressingType: resolvedPressing.pressingType,
            primaryHex: resolvedPressing.primaryHex,
            secondaryHex: resolvedPressing.secondaryHex,
            ...(resolvedPressing.splatterColors
              ? { splatterColors: resolvedPressing.splatterColors }
              : {}),
            ...(resolvedPressing.splatterStyle
              ? { splatterStyle: resolvedPressing.splatterStyle }
              : {}),
            ...(typeof resolvedPressing.isTranslucent === "boolean"
              ? { isTranslucent: resolvedPressing.isTranslucent }
              : {}),
            format: details.formatLabel || candidate.v.format || "Vinyl LP",
            vaultTag: extractVaultTag(`${details.formatLabel ?? ""} ${candidate.v.label ?? ""}`),
            artUrl: details.art,
            source: "discogs",
          });
        }
        if (resolvedPressing && resolvedScore > bestScore) {
          bestPressing = resolvedPressing;
          bestScore = resolvedScore;
          if (details.art) bestArt = details.art;
          if (details.formatLabel) bestFormat = details.formatLabel;
          break;
        }
      }
    }
  }

  // Inspect top verified splatter-search or ranked releases for notes/labels like liquid-fill or splatter
  if (!bestPressing || (bestPressing.pressingType !== "liquid" && bestPressing.pressingType !== "splatter")) {
    const inspectCandidates: DiscogsSearchItem[] = [];
    const seenInspectIds = new Set<number>();
    for (const cand of [...splatterCandidateItems, ...ranked]) {
      if (!cand.id || seenInspectIds.has(cand.id)) continue;
      seenInspectIds.add(cand.id);
      inspectCandidates.push(cand);
      if (inspectCandidates.length >= 3) break;
    }

    for (const candidate of inspectCandidates) {
      if (!candidate.id) continue;
      const details = await inspectDiscogsRelease(
        candidate.id,
        headers,
        stripSafe,
        { artist: artistTarget, album: cleanAlbum, title: cleanTitle },
      );
      if (!details.matched) continue;
      if (details.art && !bestArt) bestArt = details.art;
      if (details.pressing) {
        discogsVariants.push({
          id: makeVariantId(details.pressing.label, "discogs-det", varSeq++),
          label: details.pressing.label,
          pressingType: details.pressing.pressingType,
          primaryHex: details.pressing.primaryHex,
          secondaryHex: details.pressing.secondaryHex,
          ...(details.pressing.splatterColors
            ? { splatterColors: details.pressing.splatterColors }
            : {}),
          ...(details.pressing.splatterStyle
            ? { splatterStyle: details.pressing.splatterStyle }
            : {}),
          ...(typeof details.pressing.isTranslucent === "boolean"
            ? { isTranslucent: details.pressing.isTranslucent }
            : {}),
          format: details.formatLabel || "Vinyl LP",
          vaultTag: extractVaultTag(`${details.formatLabel ?? ""} ${(candidate.label ?? []).join(" ")}`),
          artUrl: details.art,
          source: "discogs",
        });
      }
      if (details.pressing && details.score > bestScore) {
        bestPressing = details.pressing;
        bestScore = details.score;
        if (details.art) bestArt = details.art;
        if (details.formatLabel) bestFormat = details.formatLabel;
      }
    }
  }

  if (!bestArt && !bestPressing) return null;

  const variants = mergePressingVariants(discogsVariants);
  return {
    discArtUrl: bestArt,
    vinylColorHex: bestPressing?.primaryHex ?? null,
    vinylSecondaryHex: bestPressing?.secondaryHex ?? null,
    ...(bestPressing?.splatterColors ? { splatterColors: bestPressing.splatterColors } : {}),
    ...(bestPressing?.splatterStyle ? { splatterStyle: bestPressing.splatterStyle } : {}),
    ...(typeof bestPressing?.isTranslucent === "boolean"
      ? { isTranslucent: bestPressing.isTranslucent }
      : {}),
    vinylColorLabel: bestPressing?.label ?? null,
    pressingType: bestPressing?.pressingType ?? null,
    pressingFormat: bestFormat,
    source: "discogs",
    ...(variants.length > 0 ? { variants } : {}),
  };
}

const MB_USER_AGENT = "POPStudioRadio/1.2 (https://popstudio.app; contact@popstudio.app)";

interface MusicBrainzRelease {
  id?: string;
  disambiguation?: string;
  title?: string;
  "artist-credit"?: Array<{ name?: string; artist?: { name?: string } }>;
  media?: Array<{ format?: string }>;
  "label-info"?: Array<{ label?: { name?: string } }>;
}

async function queryMusicBrainzReleases(
  luceneQuery: string,
  limit = 100,
): Promise<MusicBrainzRelease[]> {
  const headers = {
    "User-Agent": MB_USER_AGENT,
    Accept: "application/json",
  };
  const mbUrl = `https://musicbrainz.org/ws/2/release/?query=${encodeURIComponent(
    luceneQuery,
  )}&fmt=json&limit=${limit}`;

  const retryDelays = [1350, 2400];
  for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
    const mbRes = await enqueueMusicBrainz(() =>
      fetchJsonWithTimeout(mbUrl, headers, 6500),
    );
    if (mbRes.status === 200) {
      const releases = (mbRes.data as { releases?: MusicBrainzRelease[] } | null)
        ?.releases;
      return Array.isArray(releases) ? releases : [];
    }
    if ((mbRes.status === 503 || mbRes.status === 429) && attempt < retryDelays.length) {
      await new Promise((resolve) => setTimeout(resolve, retryDelays[attempt]));
      continue;
    }
    return [];
  }
  return [];
}

async function lookupViaMusicBrainz(
  artist: string,
  title: string,
  album: string,
): Promise<DiscArtMetadata | null> {
  const cleanArtist = primaryArtist(artist);
  const cleanAlbum = cleanReleaseTarget(album);
  const cleanTitle = cleanReleaseTarget(title);
  const releaseTarget = cleanAlbum || cleanTitle;
  if (!releaseTarget) return null;

  const mbTitleQueries = expandReleaseSearchVariants(releaseTarget).map((v) =>
    `"${v.replace(/"/g, '\\"')}"`,
  );
  const queryParts: string[] = [];
  if (cleanArtist) queryParts.push(`artist:"${cleanArtist.replace(/"/g, '\\"')}"`);
  queryParts.push(
    mbTitleQueries.length > 1
      ? `release:(${mbTitleQueries.join(" OR ")})`
      : `release:${mbTitleQueries[0]}`,
  );

  const mbMatchesTarget = (rel: MusicBrainzRelease, target: string): boolean => {
    if (!rel.title || !strictTitleMatch(target, rel.title)) return false;
    const credits = (rel["artist-credit"] ?? [])
      .map((c) => c.name || c.artist?.name || "")
      .filter(Boolean)
      .join(" ");
    if (cleanArtist && credits && !artistsRoughlyMatch(cleanArtist, credits)) {
      return false;
    }
    return true;
  };

  const releases = (await queryMusicBrainzReleases(queryParts.join(" AND "), 100)).filter((r) =>
    mbMatchesTarget(r, releaseTarget),
  );

  const scoreRelease = (rel: MusicBrainzRelease) => {
    const formats = (rel.media ?? []).map((m) => m.format ?? "");
    const vinylFormats = formats.filter((f) => /vinyl|lp|12"|7"|10"/i.test(f));
    const formatText = vinylFormats.join(" ");
    const disamb = (rel.disambiguation ?? "").replace(/\bblu-?ray\b/gi, " ");
    const labels = (rel["label-info"] ?? [])
      .map((l) => l.label?.name ?? "")
      .filter(Boolean)
      .join(" ");
    const colorSafeInput = sanitizeLabelTextForColor(`${disamb} ${formatText} ${labels}`);
    const isVinyl =
      vinylFormats.length > 0 ||
      /\b(vinyl|splatter|liquid[\s-]?fill(?:ed)?)\b/i.test(disamb);
    const isMedium = formats.some((f) => /cd|vinyl/i.test(f));

    // Only inspect disambiguation + vinyl formatText + labels (never release title) so title words like "Liquid" don't false-trigger
    const pressing = isVinyl ? detectSpecialPressing(colorSafeInput) : null;
    const isBlack = isVinyl && !pressing && isBlackOnlyPressing(disamb);

    let priority = 0;
    if (pressing) {
      priority += scorePressingCandidate(pressing, `${disamb} ${formatText} ${labels}`, false, Boolean(cleanAlbum));
    } else if (isVinyl && !isBlack) {
      priority += 55;
    } else if (isBlack) {
      priority += 15;
    } else if (isMedium) {
      priority += 25;
    }

    return {
      rel,
      isVinyl,
      pressing,
      priority,
      primaryFormat: vinylFormats[0] ?? formats.find(Boolean) ?? null,
    };
  };

  let scoredReleases = releases.map(scoreRelease).sort((a, b) => b.priority - a.priority);
  const topTierAfterAlbum = scoredReleases[0]?.pressing?.pressingType ?? null;

  // If album had no special/colored pressing and track title differs, also check the single release
  if (
    !topTierAfterAlbum &&
    cleanTitle &&
    cleanTitle.toLowerCase() !== releaseTarget.toLowerCase()
  ) {
    const titleParts: string[] = [];
    if (cleanArtist) titleParts.push(`artist:"${cleanArtist}"`);
    titleParts.push(`release:"${cleanTitle}"`);
    const singleReleases = (
      await queryMusicBrainzReleases(titleParts.join(" AND "), 50)
    ).filter((r) => mbMatchesTarget(r, cleanTitle));
    if (singleReleases.length > 0) {
      const existingIds = new Set(releases.map((r) => r.id));
      for (const sr of singleReleases) {
        if (sr.id && !existingIds.has(sr.id)) {
          releases.push(sr);
        }
      }
      scoredReleases = releases.map(scoreRelease).sort((a, b) => b.priority - a.priority);
    }
  }

  const topTierBeforeSpecialQuery = scoredReleases[0]?.pressing?.pressingType ?? null;

  // Targeted special-pressing query in case the album has 100+ editions and special pressings sat past page 1
  if (
    cleanArtist &&
    topTierBeforeSpecialQuery !== "liquid" &&
    topTierBeforeSpecialQuery !== "splatter"
  ) {
    const specialQuery = `artist:"${cleanArtist}" AND comment:(liquid OR "liquid-filled" OR "blood-filled" OR "water-filled" OR splatter)`;
    const specialReleases = await queryMusicBrainzReleases(specialQuery, 50);
    const matchingSpecials = specialReleases.filter(
      (r) =>
        mbMatchesTarget(r, releaseTarget) ||
        (Boolean(cleanTitle) && mbMatchesTarget(r, cleanTitle)),
    );
    if (matchingSpecials.length > 0) {
      const existingIds = new Set(releases.map((r) => r.id));
      for (const sp of matchingSpecials) {
        if (sp.id && !existingIds.has(sp.id)) {
          releases.push(sp);
        }
      }
      scoredReleases = releases.map(scoreRelease).sort((a, b) => b.priority - a.priority);
    }
  }

  if (scoredReleases.length === 0) return null;

  const topSpecial = scoredReleases.find((item) => item.pressing !== null);
  const detectedPressing = topSpecial?.pressing ?? null;
  const pressingFormat =
    topSpecial?.primaryFormat ??
    scoredReleases.find((item) => item.primaryFormat)?.primaryFormat ??
    null;

  // Fetch Cover Art Archive for top candidates (preferring Medium scan for picture discs)
  const headers = {
    "User-Agent": MB_USER_AGENT,
  };
  let discArtUrl: string | null = null;
  for (const item of scoredReleases.slice(0, 3)) {
    const relId = item.rel.id;
    if (!relId) continue;
    const caaRes = await fetchJsonWithTimeout(
      `https://coverartarchive.org/release/${encodeURIComponent(relId)}`,
      headers,
      4500,
    );
    const images = (
      caaRes.data as {
        images?: Array<{
          types?: string[];
          image?: string;
          thumbnails?: {
            large?: string;
            small?: string;
            "500"?: string;
            "250"?: string;
          };
        }>;
      } | null
    )?.images;

    if (!Array.isArray(images) || images.length === 0) continue;

    const mediumImg = images.find((img) =>
      (img.types ?? []).some((t) => /medium/i.test(t)),
    );
    const frontImg =
      images.find((img) => (img.types ?? []).some((t) => /front/i.test(t))) ??
      images[0];
    const picked = mediumImg ?? frontImg;
    discArtUrl =
      toHttpsUrl(picked?.thumbnails?.["500"]) ??
      toHttpsUrl(picked?.thumbnails?.large) ??
      toHttpsUrl(picked?.image) ??
      toHttpsUrl(picked?.thumbnails?.small);
    if (discArtUrl) break;
  }

  if (!discArtUrl && !detectedPressing) return null;

  const mbVariants: PressingVariant[] = [];
  let mbIdx = 0;
  for (const sr of scoredReleases.slice(0, 14)) {
    if (!sr.pressing) continue;
    const rawContext = `${sr.rel.disambiguation ?? ""} ${(sr.rel["label-info"] ?? []).map((l) => l.label?.name ?? "").join(" ")}`;
    mbVariants.push({
      id: makeVariantId(sr.pressing.label, "mb", mbIdx++),
      label: sr.pressing.label,
      pressingType: sr.pressing.pressingType,
      primaryHex: sr.pressing.primaryHex,
      secondaryHex: sr.pressing.secondaryHex,
      ...(sr.pressing.splatterColors ? { splatterColors: sr.pressing.splatterColors } : {}),
      ...(sr.pressing.splatterStyle ? { splatterStyle: sr.pressing.splatterStyle } : {}),
      ...(typeof sr.pressing.isTranslucent === "boolean"
        ? { isTranslucent: sr.pressing.isTranslucent }
        : {}),
      format: sr.primaryFormat ?? "Vinyl LP",
      vaultTag: extractVaultTag(rawContext),
      artUrl: discArtUrl,
      source: "musicbrainz",
    });
  }
  const mergedMbVariants = mergePressingVariants(mbVariants);

  return {
    discArtUrl,
    vinylColorHex: detectedPressing?.primaryHex ?? null,
    vinylSecondaryHex: detectedPressing?.secondaryHex ?? null,
    ...(detectedPressing?.splatterColors ? { splatterColors: detectedPressing.splatterColors } : {}),
    ...(detectedPressing?.splatterStyle ? { splatterStyle: detectedPressing.splatterStyle } : {}),
    ...(typeof detectedPressing?.isTranslucent === "boolean"
      ? { isTranslucent: detectedPressing.isTranslucent }
      : {}),
    vinylColorLabel: detectedPressing?.label ?? null,
    pressingType: detectedPressing?.pressingType ?? null,
    pressingFormat,
    source: "musicbrainz",
    ...(mergedMbVariants.length > 0 ? { variants: mergedMbVariants } : {}),
  };
}

let cachedAi: GoogleGenAI | null = null;
let cachedAiKey: string | undefined;
let webSearchBlockedUntil = 0;

function getAi(): GoogleGenAI {
  const key = process.env.GEMINI_API_KEY;
  if (!cachedAi || cachedAiKey !== key) {
    cachedAiKey = key;
    cachedAi = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: { "User-Agent": "aistudio-build" },
      },
    });
  }
  return cachedAi;
}

async function lookupSpecialPressingViaWebSearch(
  artist: string,
  title: string,
  album: string,
): Promise<DiscArtMetadata | null> {
  if (!process.env.GEMINI_API_KEY || Date.now() < webSearchBlockedUntil) {
    return null;
  }

  const releaseTarget = cleanReleaseTarget(album) || cleanReleaseTarget(title);
  const trackTarget = cleanReleaseTarget(title);
  const artistTarget = primaryArtist(artist);
  if (!artistTarget || !releaseTarget) return null;

  const searchVariants = expandReleaseSearchVariants(releaseTarget);
  const searchLabelNames = searchVariants.map((v) => `"${v}"`).join(" OR ");

  try {
    const prompt = `Search for official special vinyl record pressings SPECIFICALLY for ${searchLabelNames} by ${artistTarget} (do NOT return pressings from any other album or release by ${artistTarget}, and do NOT return fan-made, Etsy, bootleg, or custom editions).
Explicitly check Blood Records (blood-records.co.uk), Bad World (bad-world.co.uk), Rough Trade, Newbury Comics, Indie Record Store exclusives, Urban Outfitters, Target, artist webstores, and Discogs (including censored, explicit, or deluxe title spellings, and specifically search whether any official "splatter" or "liquid" edition exists).
Return up to 4 verified official pressings you actually find for ${searchLabelNames} ONLY (do NOT return picture discs, zoetropes, flower/sand/ash-filled non-liquid pressings, or standard black vinyl), ordered by priority:
1. "liquid" (ONLY genuine liquid-filled pressings such as red liquid, blue liquid, blood-filled, water-filled, milkshake-filled)
2. "splatter" (splatter vinyl, e.g. Clear w/ Pink Splatter, Seafoam w/ Lavender Splatter, Rainbow Splatter, Rough Trade / Newbury / Indie / Webstore exclusive splatter)
3. "color" (colored vinyl, marbled, swirl, translucent, clear, bone, etc. — prioritize store-exclusive or limited editions)

Put the highest-priority pressing in the top-level fields AND list all verified editions found (especially any splatter or liquid edition) in "pressings". If no verified official liquid, splatter, or colored vinyl pressing for that specific release is found in search results, set found to false.`;

    const res = await Promise.race([
      getAi().models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              found: { type: Type.BOOLEAN },
              matchedArtist: { type: Type.STRING },
              matchedReleaseTitle: { type: Type.STRING },
              pressingType: {
                type: Type.STRING,
                enum: ["liquid", "splatter", "color"],
              },
              description: {
                type: Type.STRING,
                description:
                  "Concise pressing description e.g. 'Ruby Red Liquid-Filled Vinyl', 'Clear with Pink & Purple Splatter Vinyl', or 'Target Exclusive Magenta Vinyl'.",
              },
              pressings: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    pressingType: {
                      type: Type.STRING,
                      enum: ["liquid", "splatter", "color"],
                    },
                    description: { type: Type.STRING },
                  },
                  required: ["pressingType", "description"],
                },
              },
            },
            required: ["found"],
          },
        },
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Web pressing search timed out")), 8000),
      ),
    ]);

    const groundingChunks =
      res.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    if (groundingChunks.length === 0) return null;

    const parsed = JSON.parse((res.text ?? "{}").trim()) as {
      found?: boolean;
      matchedArtist?: string;
      matchedReleaseTitle?: string;
      pressingType?: string;
      description?: string;
      pressings?: Array<{ pressingType?: string; description?: string }>;
    };
    if (!parsed.found) return null;
    if (
      parsed.matchedArtist &&
      !artistsRoughlyMatch(artistTarget, parsed.matchedArtist)
    ) {
      return null;
    }
    if (
      parsed.matchedReleaseTitle &&
      !strictTitleMatch(releaseTarget, parsed.matchedReleaseTitle) &&
      !(trackTarget && strictTitleMatch(trackTarget, parsed.matchedReleaseTitle))
    ) {
      return null;
    }

    const rawDescriptions: string[] = [];
    if (Array.isArray(parsed.pressings)) {
      for (const p of parsed.pressings) {
        if (p?.description?.trim()) rawDescriptions.push(p.description.trim().slice(0, 90));
      }
    }
    if (parsed.description?.trim()) {
      rawDescriptions.unshift(parsed.description.trim().slice(0, 90));
    }
    if (rawDescriptions.length === 0) return null;

    const webVariants: PressingVariant[] = [];
    let bestDetected: ParsedPressing | null = null;
    let bestVaultTag: string | null = null;
    let webSeq = 0;

    for (const desc of rawDescriptions) {
      const detected = detectSpecialPressing(desc);
      if (!detected) continue;
      const vaultTag = extractVaultTag(desc);
      webVariants.push({
        id: makeVariantId(detected.label, "web", webSeq++),
        label: detected.label,
        pressingType: detected.pressingType,
        primaryHex: detected.primaryHex,
        secondaryHex: detected.secondaryHex,
        ...(detected.splatterColors ? { splatterColors: detected.splatterColors } : {}),
        ...(detected.splatterStyle ? { splatterStyle: detected.splatterStyle } : {}),
        ...(typeof detected.isTranslucent === "boolean"
          ? { isTranslucent: detected.isTranslucent }
          : {}),
        format: '12" Vinyl',
        vaultTag,
        artUrl: null,
        source: "web-search",
      });
      if (!bestDetected || pressingTierOf(detected.pressingType) > pressingTierOf(bestDetected.pressingType)) {
        bestDetected = detected;
        bestVaultTag = vaultTag;
      }
    }

    if (!bestDetected) return null;
    const mergedWebVariants = mergePressingVariants(webVariants);
    void bestVaultTag;

    return {
      discArtUrl: null,
      vinylColorHex: bestDetected.primaryHex,
      vinylSecondaryHex: bestDetected.secondaryHex,
      ...(bestDetected.splatterColors ? { splatterColors: bestDetected.splatterColors } : {}),
      ...(bestDetected.splatterStyle ? { splatterStyle: bestDetected.splatterStyle } : {}),
      ...(typeof bestDetected.isTranslucent === "boolean"
        ? { isTranslucent: bestDetected.isTranslucent }
        : {}),
      vinylColorLabel: bestDetected.label,
      pressingType: bestDetected.pressingType,
      pressingFormat: '12" Vinyl',
      source: "web-search",
      variants: mergedWebVariants,
    };
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status === 429) {
      webSearchBlockedUntil = Date.now() + 5 * 60_000;
    }
    return null;
  }
}

interface ShopifySuggestProduct {
  title?: string;
  body?: string;
  image?: string;
  vendor?: string;
  url?: string;
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function lookupViaSpecialtyVaults(
  artist: string,
  title: string,
  album: string,
): Promise<DiscArtMetadata | null> {
  const artistTarget = primaryArtist(artist);
  const cleanAlbum = cleanReleaseTarget(album);
  const cleanTitle = cleanReleaseTarget(title);
  const releaseTarget = cleanAlbum || cleanTitle;
  if (!artistTarget || !releaseTarget) return null;

  const variants = expandReleaseSearchVariants(releaseTarget);
  const searchQuery = [artistTarget, variants[variants.length - 1] ?? releaseTarget]
    .filter(Boolean)
    .join(" ");

  const vaultHosts = [
    { host: "bad-world.co.uk", vendorLabel: "Bad World" },
    { host: "blood-records.co.uk", vendorLabel: "Blood Records" },
  ];

  const responses = await Promise.all(
    vaultHosts.map(async (vault) => {
      const url = `https://${vault.host}/search/suggest.json?q=${encodeURIComponent(
        searchQuery,
      )}&resources[type]=product&resources[limit]=10`;
      const res = await fetchJsonWithTimeout(
        url,
        {
          "User-Agent": MB_USER_AGENT,
          Accept: "application/json",
        },
        4500,
      );
      const products = (
        res.data as {
          resources?: { results?: { products?: ShopifySuggestProduct[] } };
        } | null
      )?.resources?.results?.products;
      return {
        vault,
        products: Array.isArray(products) ? products : [],
      };
    }),
  );

  // Also query by artist only if combined artist+title search returned nothing (e.g. punctuation mismatch)
  const totalProducts = responses.reduce((sum, r) => sum + r.products.length, 0);
  if (totalProducts === 0 && artistTarget) {
    const artistResponses = await Promise.all(
      vaultHosts.map(async (vault) => {
        const url = `https://${vault.host}/search/suggest.json?q=${encodeURIComponent(
          artistTarget,
        )}&resources[type]=product&resources[limit]=10`;
        const res = await fetchJsonWithTimeout(
          url,
          {
            "User-Agent": MB_USER_AGENT,
            Accept: "application/json",
          },
          4500,
        );
        const products = (
          res.data as {
            resources?: { results?: { products?: ShopifySuggestProduct[] } };
          } | null
        )?.resources?.results?.products;
        return {
          vault,
          products: Array.isArray(products) ? products : [],
        };
      }),
    );
    responses.push(...artistResponses);
  }

  let bestPressing: ParsedPressing | null = null;
  let bestScore = -1;
  let bestArt: string | null = null;
  let bestFormat: string | null = null;
  const vaultVariants: PressingVariant[] = [];
  let vIdx = 0;

  const normExpectedArtist = normalizeComparableText(artistTarget).replace(/\*/g, "");

  for (const { vault, products } of responses) {
    for (const product of products) {
      const rawTitle = cleanReleaseTarget(product.title ?? "");
      if (!rawTitle) continue;

      const { artistPart, releasePart } = splitDiscogsSearchTitle(rawTitle);
      const bodyText = stripHtmlTags(product.body ?? "");
      const bodyLead = bodyText.slice(0, 260);
      const normBodyLead = normalizeComparableText(bodyLead).replace(/\*/g, "");

      // Verify artist matches either title prefix ("Artist - Album") or word-bounded opening description
      const escapedNormArtist = normExpectedArtist.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const artistMatched = artistPart
        ? artistsRoughlyMatch(artistTarget, artistPart)
        : Boolean(
            normExpectedArtist &&
              new RegExp(`(?:^|\\s)${escapedNormArtist}(?:\\s|$)`).test(normBodyLead),
          );
      if (!artistMatched) continue;

      // Verify release title matches (preferring album target when available)
      const releaseCandidate = artistPart ? releasePart : rawTitle;
      const titleMatched =
        (cleanAlbum && strictTitleMatch(cleanAlbum, releaseCandidate)) ||
        (!cleanAlbum && cleanTitle && strictTitleMatch(cleanTitle, releaseCandidate)) ||
        (cleanTitle && strictTitleMatch(cleanTitle, releaseCandidate));
      if (!titleMatched) continue;

      // Extract pressing spec from first two sentences while stripping artist/title/"Blood Records"
      const firstTwoSentences = bodyText.split(/(?<=[.!?])\s+/).slice(0, 2).join(" ");
      let pressingSpec = `${rawTitle} ${firstTwoSentences}`;
      for (const phrase of [artistTarget, cleanAlbum, cleanTitle, rawTitle]) {
        if (!phrase) continue;
        pressingSpec = pressingSpec.replace(
          new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"),
          " ",
        );
      }
      pressingSpec = sanitizeLabelTextForColor(pressingSpec);

      const pressing = detectSpecialPressing(pressingSpec, {
        includeDiscogsPicToken: true,
      });
      if (!pressing) continue;

      const artUrl = toHttpsUrl(product.image);
      const score = scorePressingCandidate(
        pressing,
        `${vault.vendorLabel} Exclusive ${pressingSpec}`,
        Boolean(artUrl),
        Boolean(cleanAlbum),
      );

      vaultVariants.push({
        id: makeVariantId(pressing.label, "vault", vIdx++),
        label: pressing.label,
        pressingType: pressing.pressingType,
        primaryHex: pressing.primaryHex,
        secondaryHex: pressing.secondaryHex,
        ...(pressing.splatterColors ? { splatterColors: pressing.splatterColors } : {}),
        ...(pressing.splatterStyle ? { splatterStyle: pressing.splatterStyle } : {}),
        ...(typeof pressing.isTranslucent === "boolean"
          ? { isTranslucent: pressing.isTranslucent }
          : {}),
        format: `${vault.vendorLabel} Exclusive · Vinyl LP`,
        vaultTag: vault.vendorLabel,
        artUrl,
        source: "web-search",
      });

      if (score > bestScore) {
        bestPressing = pressing;
        bestScore = score;
        bestArt = artUrl;
        bestFormat = `${vault.vendorLabel} Exclusive · Vinyl LP`;
      }
    }
  }

  if (!bestPressing) return null;

  const mergedVaultVariants = mergePressingVariants(vaultVariants);
  return {
    discArtUrl: bestArt,
    vinylColorHex: bestPressing.primaryHex,
    vinylSecondaryHex: bestPressing.secondaryHex,
    ...(bestPressing.splatterColors ? { splatterColors: bestPressing.splatterColors } : {}),
    ...(bestPressing.splatterStyle ? { splatterStyle: bestPressing.splatterStyle } : {}),
    ...(typeof bestPressing.isTranslucent === "boolean"
      ? { isTranslucent: bestPressing.isTranslucent }
      : {}),
    vinylColorLabel: bestPressing.label,
    pressingType: bestPressing.pressingType,
    pressingFormat: bestFormat,
    source: "web-search",
    ...(mergedVaultVariants.length > 0 ? { variants: mergedVaultVariants } : {}),
  };
}

export async function findSpecialPressing(params: {
  artist: string;
  title: string;
  album: string;
}): Promise<DiscArtMetadata> {
  const artist = params.artist.trim().slice(0, 120);
  const title = params.title.trim().slice(0, 120);
  const album = params.album.trim().slice(0, 120);

  const empty: DiscArtMetadata = {
    discArtUrl: null,
    vinylColorHex: null,
    vinylSecondaryHex: null,
    vinylColorLabel: null,
    pressingType: null,
    pressingFormat: null,
    source: null,
  };

  if (!artist && !title && !album) return empty;

  // Query Discogs and Blood Records / Bad World specialty vaults in parallel
  const [fromDiscogs, fromVaults] = await Promise.all([
    lookupViaDiscogsApi(artist, title, album),
    lookupViaSpecialtyVaults(artist, title, album),
  ]);

  let best = pickHigherPriorityResult(fromDiscogs, fromVaults);
  if (best?.pressingType === "liquid") {
    return best;
  }

  const fromMb = await lookupViaMusicBrainz(artist, title, album);
  best = pickHigherPriorityResult(best, fromMb);

  // If we haven't yet found a Tier 4 liquid pressing, run grounded web search when Gemini is available
  if (best?.pressingType !== "liquid") {
    const fromWeb = await lookupSpecialPressingViaWebSearch(artist, title, album);
    best = pickHigherPriorityResult(best, fromWeb);
  }

  return best ?? empty;
}

// Allow running directly as a standalone program: `npx tsx server/pressingFinder.ts "Artist" "Title" "Album"`
const isDirectCli =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1]?.endsWith("pressingFinder.ts");

if (isDirectCli) {
  const [, , artist = "", title = "", album = ""] = process.argv;
  if (!artist && !title && !album) {
    console.error('Usage: npx tsx server/pressingFinder.ts "<artist>" "<title>" "[album]"');
    process.exit(1);
  }
  findSpecialPressing({ artist, title, album })
    .then((result) => {
      console.log(JSON.stringify(result, null, 2));
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
