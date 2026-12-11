export interface DiscArtMetadata {
  discArtUrl: string | null;
  vinylColorHex: string | null;
  vinylColorLabel: string | null;
  pressingFormat: string | null;
  source: "discogs" | "musicbrainz" | null;
}

const discArtCache = new Map<string, DiscArtMetadata>();

const COLOR_KEYWORDS: Array<{
  pattern: RegExp;
  hex: string;
  label: string;
}> = [
  {
    pattern:
      /\b(light blue|sky blue|ice blue|baby blue|powder blue|aqua|turquoise|cyan)\b/i,
    hex: "#38BDF8",
    label: "Sky Blue Vinyl",
  },
  {
    pattern: /\b(cobalt|sapphire|navy|royal blue|electric blue|blue|blu)\b/i,
    hex: "#1D4ED8",
    label: "Cobalt Blue Vinyl",
  },
  {
    pattern: /\b(ruby|crimson|cherry|burgundy|maroon|scarlet|oxblood|wine|red)\b/i,
    hex: "#9F1239",
    label: "Ruby Red Vinyl",
  },
  {
    pattern: /\b(coke bottle|seafoam|mint)\b/i,
    hex: "#34D399",
    label: "Mint Green Vinyl",
  },
  {
    pattern: /\b(emerald|forest|sage|lime|olive|teal|neon green|green|gre)\b/i,
    hex: "#0F766E",
    label: "Emerald Vinyl",
  },
  {
    pattern: /\b(canary|lemon|neon yellow|yellow|yel)\b/i,
    hex: "#EAB308",
    label: "Canary Yellow Vinyl",
  },
  {
    pattern: /\b(gold|amber|honey|ochre|mustard|sunburst|gol)\b/i,
    hex: "#B45309",
    label: "Gold Amber Vinyl",
  },
  {
    pattern: /\b(orange|tangerine|peach|coral|flame|terracotta|ora)\b/i,
    hex: "#C2410C",
    label: "Flame Orange Vinyl",
  },
  {
    pattern: /\b(hot pink|magenta|fuchsia|pink|rose|blush|flamingo|pin)\b/i,
    hex: "#DB2777",
    label: "Rose Pink Vinyl",
  },
  {
    pattern: /\b(lilac|lavender)\b/i,
    hex: "#A78BFA",
    label: "Lavender Vinyl",
  },
  {
    pattern: /\b(purple|violet|plum|grape|amethyst|pur)\b/i,
    hex: "#6D28D9",
    label: "Violet Vinyl",
  },
  {
    pattern: /\b(white|bone|cream|ivory|milky|off-white|alabaster|whi)\b/i,
    hex: "#E7DFCF",
    label: "Bone Cream Vinyl",
  },
  {
    pattern: /\b(clear|transparent|translucent|crystal|frosted|ultra clear|cle)\b/i,
    hex: "#C9DDF2",
    label: "Crystal Clear Vinyl",
  },
  {
    pattern: /\b(silver|grey|gray|smoke|smoky|platinum|pewter|sil)\b/i,
    hex: "#64748B",
    label: "Smoky Silver Vinyl",
  },
];

const BLACK_PRESSING_PATTERN = /\b(black vinyl|180g black|standard black|black|blk)\b/i;
const GENERIC_COLORED_PATTERN =
  /\b(colou?red|splatter|marbled|swirl|bi-?colo?r|tri-?colo?r|picture disc|pic disc|rainbow|neon|marble)\b/i;

function detectVinylColor(
  text: string,
): { hex: string; label: string; isSpecific: boolean } | null {
  if (!text) return null;

  // Match the earliest specific color mentioned in the pressing text (e.g. "Pink-In-Yellow" -> Rose Pink)
  let earliestMatch: {
    index: number;
    hex: string;
    label: string;
  } | null = null;

  for (const entry of COLOR_KEYWORDS) {
    const match = entry.pattern.exec(text);
    if (match && (earliestMatch === null || match.index < earliestMatch.index)) {
      earliestMatch = {
        index: match.index,
        hex: entry.hex,
        label: entry.label,
      };
    }
  }

  if (earliestMatch) {
    return {
      hex: earliestMatch.hex,
      label: earliestMatch.label,
      isSpecific: true,
    };
  }

  if (GENERIC_COLORED_PATTERN.test(text)) {
    const isPicDisc = /\b(picture disc|pic disc)\b/i.test(text);
    return {
      hex: "#7C3AED",
      label: isPicDisc ? "Picture Disc Vinyl" : "Colored Edition Vinyl",
      isSpecific: false,
    };
  }
  return null;
}

function isBlackOnlyPressing(text: string): boolean {
  if (!text) return false;
  return BLACK_PRESSING_PATTERN.test(text) && !detectVinylColor(text);
}

function scoreVinylCandidate(
  text: string,
  hasArt: boolean,
  preferAlbumFormat = false,
): number {
  const color = detectVinylColor(text);
  let score = 0;
  if (color?.isSpecific) score += 220;
  else if (color) score += /\b(picture disc|pic disc)\b/i.test(text) ? 85 : 140;
  else if (isBlackOnlyPressing(text)) score -= 60;
  if (/\bunofficial\b/i.test(text)) score -= 85;
  if (preferAlbumFormat && /\b(lp|album)\b/i.test(text)) score += 45;
  if (preferAlbumFormat && /\b(7"|single)\b/i.test(text)) score -= 25;
  if (/\b(limited|ltd|exclusive|special|deluxe|indie)\b/i.test(text)) score += 15;
  if (/\bvinyl\b|\blp\b/i.test(text)) score += 12;
  if (hasArt) score += 20;
  return score;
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

interface DiscogsSearchItem {
  id?: number;
  master_id?: number;
  cover_image?: string;
  thumb?: string;
  format?: string[];
  title?: string;
}

interface DiscogsReleaseDetails {
  formats?: Array<{ name?: string; text?: string; descriptions?: string[] }>;
  images?: Array<{ type?: string; uri?: string; uri150?: string }>;
  notes?: string;
}

async function inspectDiscogsRelease(
  releaseId: number,
  headers: Record<string, string>,
): Promise<{
  color: { hex: string; label: string; isSpecific: boolean } | null;
  art: string | null;
  formatLabel: string | null;
  isBlack: boolean;
}> {
  const rel = await fetchJsonWithTimeout(
    `https://api.discogs.com/releases/${releaseId}`,
    headers,
  );
  const relData = rel.data as DiscogsReleaseDetails | null;
  if (!relData) {
    return { color: null, art: null, formatLabel: null, isBlack: false };
  }

  const fmtParts = (relData.formats ?? []).map((f) =>
    [f.name, f.text, ...(f.descriptions ?? [])].filter(Boolean).join(" "),
  );
  const fmtDetails = fmtParts.join(" ");
  const isVinyl = /\b(vinyl|lp|12"|7"|10")\b/i.test(fmtDetails);
  const notesVinylPhrase = (relData.notes ?? "").match(
    /(?:pressed on|on|in)\s+([a-z0-9\s,&/-]{2,28})\s+vinyl/i,
  )?.[1];
  const color = isVinyl
    ? detectVinylColor(fmtDetails) ??
      (notesVinylPhrase ? detectVinylColor(notesVinylPhrase) : null)
    : null;
  const isBlack =
    isVinyl && !color && isBlackOnlyPressing(fmtDetails);

  const primaryImg =
    relData.images?.find((img) => img.type === "primary") ?? relData.images?.[0];
  const imgUrl = toHttpsUrl(primaryImg?.uri) ?? toHttpsUrl(primaryImg?.uri150);
  const validArt = imgUrl && !imgUrl.includes("spacer.gif") ? imgUrl : null;
  const formatLabel = fmtParts[0]?.trim() || null;

  return { color, art: validArt, formatLabel, isBlack };
}

async function lookupViaDiscogsApi(
  artist: string,
  title: string,
  album: string,
): Promise<DiscArtMetadata | null> {
  const token = process.env.DISCOGS_TOKEN?.trim();
  if (!token) return null;

  const query = [artist, album || title].filter(Boolean).join(" ");
  if (!query) return null;

  const headers = {
    Authorization: `Discogs token=${token}`,
    "User-Agent": "POPStudio/1.0 (+https://github.com/CloverFieldsMods)",
  };

  // Search up to 25 vinyl pressings so colored/limited variants aren't hidden behind standard black pressings
  const vinylUrl = `https://api.discogs.com/database/search?q=${encodeURIComponent(query)}&type=release&format=Vinyl&per_page=25`;
  const anyUrl = `https://api.discogs.com/database/search?q=${encodeURIComponent(query)}&type=release&per_page=10`;

  const vinylRes = await fetchJsonWithTimeout(vinylUrl, headers);
  const vinylResults = (vinylRes.data as { results?: DiscogsSearchItem[] } | null)
    ?.results;
  const anyRes =
    vinylRes.status === 200 && Array.isArray(vinylResults) && vinylResults.length > 0
      ? vinylRes
      : await fetchJsonWithTimeout(anyUrl, headers);

  const results = (anyRes.data as { results?: DiscogsSearchItem[] } | null)?.results;
  if (!Array.isArray(results) || results.length === 0) return null;

  const preferAlbum = Boolean(album);
  const ranked = [...results].sort((a, b) => {
    const aText = [...(a.format ?? []), a.title ?? ""].join(" ");
    const bText = [...(b.format ?? []), b.title ?? ""].join(" ");
    const aArt = Boolean(
      (toHttpsUrl(a.cover_image) ?? toHttpsUrl(a.thumb))?.includes("spacer.gif") === false,
    );
    const bArt = Boolean(
      (toHttpsUrl(b.cover_image) ?? toHttpsUrl(b.thumb))?.includes("spacer.gif") === false,
    );
    return (
      scoreVinylCandidate(bText, bArt, preferAlbum) -
      scoreVinylCandidate(aText, aArt, preferAlbum)
    );
  });

  let bestColor: { hex: string; label: string; isSpecific: boolean } | null = null;
  let bestArt: string | null = null;
  let bestFormat: string | null = null;
  let masterId: number | undefined;

  for (const item of ranked) {
    if (!masterId && typeof item.master_id === "number" && item.master_id > 0) {
      masterId = item.master_id;
    }
    const formatText = [...(item.format ?? []), item.title ?? ""].join(" ");
    const detected = detectVinylColor(formatText);
    const cover = toHttpsUrl(item.cover_image) ?? toHttpsUrl(item.thumb);
    const validCover = cover && !cover.includes("spacer.gif") ? cover : null;

    if (!bestArt && validCover) {
      bestArt = validCover;
      bestFormat = Array.isArray(item.format) ? item.format.slice(0, 3).join(" · ") : null;
    }
    if (detected && (!bestColor || (detected.isSpecific && !bestColor.isSpecific))) {
      bestColor = detected;
      if (validCover) bestArt = validCover;
      bestFormat = Array.isArray(item.format) ? item.format.slice(0, 3).join(" · ") : null;
      if (detected.isSpecific) break;
    }
  }

  // If search results didn't explicitly include the color tag, check Master Versions (which expose exact color codes like "LP, Blu", "2xLP, Red", "Cle", etc.)
  if ((!bestColor || !bestColor.isSpecific) && masterId) {
    const versionsRes = await fetchJsonWithTimeout(
      `https://api.discogs.com/masters/${masterId}/versions?format=Vinyl&per_page=50`,
      headers,
    );
    const versions = (
      versionsRes.data as {
        versions?: Array<{
          id?: number;
          format?: string;
          title?: string;
          thumb?: string;
        }>;
      } | null
    )?.versions;

    if (Array.isArray(versions) && versions.length > 0) {
      const coloredVersions = [...versions]
        .map((v) => {
          const text = `${v.format ?? ""} ${v.title ?? ""}`;
          return {
            v,
            color: detectVinylColor(text),
            score: scoreVinylCandidate(text, Boolean(v.thumb), preferAlbum),
          };
        })
        .filter((entry) => entry.color !== null)
        .sort((a, b) => b.score - a.score);

      if (coloredVersions.length > 0) {
        const top = coloredVersions[0];
        bestColor = top.color;
        bestFormat = top.v.format || bestFormat;
        if (top.v.id) {
          const details = await inspectDiscogsRelease(top.v.id, headers);
          if (details.color) bestColor = details.color;
          if (details.art) bestArt = details.art;
          if (details.formatLabel) bestFormat = details.formatLabel;
        }
      }
    }
  }

  // Fallback: inspect up to top 3 candidate releases (prioritizing Limited/Special/Reissue over black)
  if (!bestColor || !bestArt) {
    for (const candidate of ranked.slice(0, 3)) {
      if (!candidate.id) continue;
      const details = await inspectDiscogsRelease(candidate.id, headers);
      if (details.art && !bestArt) bestArt = details.art;
      if (
        details.color &&
        (!bestColor || (details.color.isSpecific && !bestColor.isSpecific))
      ) {
        bestColor = details.color;
        if (details.art) bestArt = details.art;
        if (details.formatLabel) bestFormat = details.formatLabel;
        if (bestColor.isSpecific) break;
      }
    }
  }

  if (!bestArt && !bestColor) return null;

  return {
    discArtUrl: bestArt,
    vinylColorHex: bestColor?.hex ?? null,
    vinylColorLabel: bestColor?.label ?? null,
    pressingFormat: bestFormat,
    source: "discogs",
  };
}

interface MusicBrainzRelease {
  id?: string;
  disambiguation?: string;
  title?: string;
  media?: Array<{ format?: string }>;
}

async function lookupViaMusicBrainz(
  artist: string,
  title: string,
  album: string,
): Promise<DiscArtMetadata | null> {
  const headers = {
    "User-Agent": "POPStudio/1.0 (https://github.com/CloverFieldsMods)",
  };

  const releaseTarget = album || title;
  if (!releaseTarget) return null;

  const queryParts = [];
  if (artist) queryParts.push(`artist:"${artist}"`);
  queryParts.push(`release:"${releaseTarget}"`);
  const mbUrl = `https://musicbrainz.org/ws/2/release/?query=${encodeURIComponent(queryParts.join(" AND "))}&fmt=json&limit=25`;

  const mbRes = await fetchJsonWithTimeout(mbUrl, headers);
  const releases = (mbRes.data as { releases?: MusicBrainzRelease[] } | null)?.releases;

  if (!Array.isArray(releases) || releases.length === 0) return null;

  // Score releases: colored vinyl pressings ALWAYS rank strictly higher than generic/black vinyl or CDs
  const scoredReleases = releases.map((rel) => {
    const formats = (rel.media ?? []).map((m) => m.format ?? "");
    const formatText = formats.join(" ");
    const disamb = rel.disambiguation ?? "";
    const isVinyl =
      /vinyl/i.test(formatText) || /\bvinyl\b/i.test(disamb);
    const isMedium = formats.some((f) => /cd|vinyl/i.test(f));

    const color = isVinyl ? detectVinylColor(`${disamb} ${formatText}`) : null;
    const isBlack = isVinyl && !color && isBlackOnlyPressing(disamb);

    let priority = 0;
    if (color?.isSpecific) priority += 250;
    else if (color) priority += 160;
    else if (isVinyl && !isBlack) priority += 55;
    else if (isBlack) priority += 15;
    else if (isMedium) priority += 25;

    return {
      rel,
      isVinyl,
      color,
      priority,
      primaryFormat: formats.find(Boolean) ?? null,
    };
  });

  scoredReleases.sort((a, b) => b.priority - a.priority);

  const topColored = scoredReleases.find((item) => item.color !== null);
  const detectedColor = topColored?.color ?? null;
  const pressingFormat =
    topColored?.primaryFormat ??
    scoredReleases.find((item) => item.primaryFormat)?.primaryFormat ??
    null;

  // Scan Cover Art Archive starting with colored vinyl / vinyl / CD releases
  let discArtUrl: string | null = null;
  for (const item of scoredReleases.slice(0, 3)) {
    const relId = item.rel.id;
    if (!relId) continue;
    const caaRes = await fetchJsonWithTimeout(
      `https://coverartarchive.org/release/${encodeURIComponent(relId)}`,
      headers,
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

    // Prefer actual Medium / Disc scan if archived, else Front cover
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

  if (!discArtUrl && !detectedColor) return null;

  return {
    discArtUrl,
    vinylColorHex: detectedColor?.hex ?? null,
    vinylColorLabel: detectedColor?.label ?? null,
    pressingFormat,
    source: "musicbrainz",
  };
}

export async function lookupDiscArtMetadata(params: {
  artist: string;
  title: string;
  album: string;
}): Promise<DiscArtMetadata> {
  const artist = params.artist.trim().slice(0, 120);
  const title = params.title.trim().slice(0, 120);
  const album = params.album.trim().slice(0, 120);

  const cacheKey = `${artist.toLowerCase()}|${title.toLowerCase()}|${album.toLowerCase()}`;
  const cached = discArtCache.get(cacheKey);
  if (cached) return cached;

  const empty: DiscArtMetadata = {
    discArtUrl: null,
    vinylColorHex: null,
    vinylColorLabel: null,
    pressingFormat: null,
    source: null,
  };

  if (!artist && !title && !album) return empty;

  const fromDiscogs = await lookupViaDiscogsApi(artist, title, album);
  if (fromDiscogs) {
    if (discArtCache.size > 150) {
      const oldest = discArtCache.keys().next().value;
      if (oldest) discArtCache.delete(oldest);
    }
    discArtCache.set(cacheKey, fromDiscogs);
    return fromDiscogs;
  }

  const fromMb = await lookupViaMusicBrainz(artist, title, album);
  const resolved = fromMb ?? empty;
  if (discArtCache.size > 150) {
    const oldest = discArtCache.keys().next().value;
    if (oldest) discArtCache.delete(oldest);
  }
  discArtCache.set(cacheKey, resolved);
  return resolved;
}
