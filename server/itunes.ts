import type { Track } from "../src/types.ts";
import { importMusicLink, parseMusicLink } from "./links.ts";
import { enrichTracksWithYoutube } from "./youtube.ts";

interface ITunesResult {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  releaseDate?: string;
  primaryGenreName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
}

interface ParsedLine {
  artist: string;
  title: string;
  partA: string;
  partB: string;
  hasSeparator: boolean;
  preferTitleFirst: boolean;
  query: string;
}

function stripWrappingQuotes(value: string): string {
  return value.replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").trim();
}

export function parseSongLine(rawLine: string): ParsedLine {
  let cleaned = rawLine.trim();
  // Strip leading list bullets or numbered prefixes like "1. ", "02) ", "[3] ", "• "
  cleaned = cleaned
    .replace(/^[•*▪▸►]+\s*/, "")
    .replace(/^(?:\[\d{1,3}\]|\d{1,3}[.)])\s+/, "")
    .trim();

  // Strip optional leading numeric track prefix before a separator (e.g. "01 - Artist - Song")
  const leadingTrackNum = cleaned.match(/^\d{1,2}\s+[-–—]\s+(.+\s+[-–—]\s+.+)$/);
  if (leadingTrackNum) {
    cleaned = leadingTrackNum[1].trim();
  }

  const spacedDashMatch = cleaned.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (spacedDashMatch) {
    const partA = stripWrappingQuotes(spacedDashMatch[1]);
    const partB = stripWrappingQuotes(spacedDashMatch[2]);
    return {
      artist: partA,
      title: partB,
      partA,
      partB,
      hasSeparator: true,
      preferTitleFirst: false,
      query: `${partA} ${partB}`.trim(),
    };
  }

  const pipeOrSlashMatch = cleaned.match(/^(.+?)\s+[|/]\s+(.+)$/);
  if (pipeOrSlashMatch) {
    const partA = stripWrappingQuotes(pipeOrSlashMatch[1]);
    const partB = stripWrappingQuotes(pipeOrSlashMatch[2]);
    return {
      artist: partA,
      title: partB,
      partA,
      partB,
      hasSeparator: true,
      preferTitleFirst: false,
      query: `${partA} ${partB}`.trim(),
    };
  }

  const byMatch = cleaned.match(/^(.+?)\s+by\s+(.+)$/i);
  if (byMatch) {
    const partA = stripWrappingQuotes(byMatch[1]);
    const partB = stripWrappingQuotes(byMatch[2]);
    return {
      artist: partB,
      title: partA,
      partA,
      partB,
      hasSeparator: true,
      preferTitleFirst: true,
      query: `${partA} ${partB}`.trim(),
    };
  }

  const colonMatch = cleaned.match(/^(.+?):\s+(.+)$/);
  if (colonMatch) {
    const partA = stripWrappingQuotes(colonMatch[1]);
    const partB = stripWrappingQuotes(colonMatch[2]);
    return {
      artist: partA,
      title: partB,
      partA,
      partB,
      hasSeparator: true,
      preferTitleFirst: false,
      query: `${partA} ${partB}`.trim(),
    };
  }

  const plainQuery = stripWrappingQuotes(cleaned)
    .replace(/["'“”‘’]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return {
    artist: "",
    title: plainQuery || cleaned,
    partA: "",
    partB: "",
    hasSeparator: false,
    preferTitleFirst: false,
    query: plainQuery || cleaned,
  };
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeKeepParens(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(value: string): string[] {
  if (!value) return [];
  return Array.from(new Set(value.split(" ").filter(Boolean)));
}

function scoreFieldMatch(itemValue: string, targetValue: string): number {
  if (!itemValue || !targetValue) return 0;
  if (itemValue === targetValue) return 12;
  if (itemValue.includes(targetValue) || targetValue.includes(itemValue)) {
    return 7;
  }
  const itemTokens = tokenize(itemValue);
  const targetTokens = tokenize(targetValue);
  if (itemTokens.length === 0 || targetTokens.length === 0) return 0;
  const overlap = targetTokens.filter((t) => itemTokens.includes(t)).length;
  if (overlap === 0) return 0;
  const coverage = overlap / targetTokens.length;
  const precision = overlap / itemTokens.length;
  return Math.round((coverage * 4 + precision * 2) * 10) / 10;
}

function scorePair(
  itemArtist: string,
  itemTitle: string,
  candArtist: string,
  candTitle: string,
): number {
  const artistScore = scoreFieldMatch(itemArtist, candArtist);
  const titleScore = scoreFieldMatch(itemTitle, candTitle);
  let total = artistScore + titleScore;
  if (artistScore >= 6 && titleScore >= 6) {
    total += 6;
  }
  return total;
}

function scoreTokenBag(
  itemArtist: string,
  itemTitle: string,
  itemArtistFull: string,
  itemTitleFull: string,
  query: string,
): number {
  const queryTokens = tokenize(normalizeKeepParens(query));
  if (queryTokens.length === 0) return 0;

  const artistTokens = tokenize(itemArtist || itemArtistFull);
  const titleTokens = tokenize(itemTitle || itemTitleFull);
  const fullTitleTokens = tokenize(itemTitleFull || itemTitle);

  const matchedInArtist = queryTokens.filter((t) => artistTokens.includes(t));
  const matchedInTitle = queryTokens.filter((t) => titleTokens.includes(t));
  const coveredCount = queryTokens.filter(
    (t) =>
      artistTokens.includes(t) ||
      titleTokens.includes(t) ||
      fullTitleTokens.includes(t),
  ).length;

  let score = (coveredCount / queryTokens.length) * 18;

  if (matchedInArtist.length > 0 && artistTokens.length > 0) {
    score += 5 + (matchedInArtist.length / artistTokens.length) * 7;
  }
  if (matchedInTitle.length > 0 && titleTokens.length > 0) {
    score += 5 + (matchedInTitle.length / titleTokens.length) * 7;
  }

  if (
    coveredCount === queryTokens.length &&
    matchedInArtist.length > 0 &&
    matchedInTitle.length > 0
  ) {
    score += 6;
  }

  // Slightly prefer cleaner/original versions over longer remix/deluxe titles unless requested
  const extraFullTokens = Math.max(
    0,
    fullTitleTokens.length - matchedInTitle.length,
  );
  score -= Math.min(2, extraFullTokens * 0.2);

  return score;
}

const COVER_OR_TRIBUTE_TERMS = [
  "cover",
  "covers",
  "cover version",
  "tribute",
  "karaoke",
  "made famous by",
  "originally performed by",
  "originally by",
  "in the style of",
  "soundalike",
  "parody",
  "lullaby",
  "drumless",
  "8 bit",
  "kidz bop",
  "glee cast",
  "vitamin string quartet",
];

const LIVE_VERSION_PHRASES = [
  "live at",
  "live from",
  "live in",
  "live on",
  "live version",
  "live session",
  "live performance",
  "live recording",
  "in concert",
  "concert",
  "unplugged",
  "mtv unplugged",
  "tiny desk",
  "live lounge",
  "bbc session",
  "radio session",
  "tour edition",
  "world tour",
];

const ALT_MIX_TERMS = [
  "remix",
  "acoustic",
  "instrumental",
  "sped up",
  "slowed",
  "nightcore",
  "orchestral",
  "symphonic",
  "demo",
  "club mix",
  "dub mix",
  "re recorded",
  "re-recorded",
];

function hasWordOrPhrase(haystack: string, phrase: string): boolean {
  if (!haystack || !phrase) return false;
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`).test(haystack);
}

function hasLiveMarker(
  rawText: string,
  normText: string,
  queryNorm: string,
): boolean {
  const userRequestedLive =
    hasWordOrPhrase(queryNorm, "live") ||
    hasWordOrPhrase(queryNorm, "unplugged") ||
    hasWordOrPhrase(queryNorm, "concert") ||
    hasWordOrPhrase(queryNorm, "session");
  if (userRequestedLive) return false;

  for (const phrase of LIVE_VERSION_PHRASES) {
    if (hasWordOrPhrase(normText, phrase)) {
      return true;
    }
  }

  // Catch "(Live)", "[Live]", "- Live", "Live 1994", "Live" in album/track suffixes
  if (
    /(?:\(|\[|[-–—|/]\s*)live\b|\blive\s*(?:\)|\]|\d{4}\b)/i.test(rawText) ||
    hasWordOrPhrase(normText, "live")
  ) {
    return true;
  }

  return false;
}

function computeVersionPenalty(
  item: ITunesResult,
  queryNorm: string,
  parsedArtist: string,
): number {
  const rawTitle = item.trackName ?? "";
  const rawAlbum = item.collectionName ?? "";
  const rawArtist = item.artistName ?? "";

  const titleFull = normalizeKeepParens(rawTitle);
  const albumFull = normalizeKeepParens(rawAlbum);
  const artistFull = normalizeKeepParens(rawArtist);
  const combinedTitleAlbum = `${titleFull} ${albumFull}`.trim();
  const parsedArtistNorm = normalize(parsedArtist);

  let penalty = 0;

  // 1. Strongly penalize covers, karaoke, and tribute acts unless requested
  for (const term of COVER_OR_TRIBUTE_TERMS) {
    if (queryNorm.includes(term)) continue;
    const artistRequestedTerm =
      parsedArtistNorm && hasWordOrPhrase(parsedArtistNorm, term);
    if (artistRequestedTerm) continue;

    if (
      hasWordOrPhrase(titleFull, term) ||
      hasWordOrPhrase(albumFull, term) ||
      hasWordOrPhrase(artistFull, term)
    ) {
      penalty = Math.max(penalty, 30);
      break;
    }
  }

  // 2. Strongly penalize live recordings, concert albums, and unplugged sessions unless requested
  if (
    hasLiveMarker(rawTitle, titleFull, queryNorm) ||
    hasLiveMarker(rawAlbum, albumFull, queryNorm)
  ) {
    penalty = Math.max(penalty, 24);
  }

  // 3. Penalize unrequested remixes, acoustic versions, instrumentals, sped-up/slowed edits
  for (const term of ALT_MIX_TERMS) {
    if (hasWordOrPhrase(queryNorm, term) || queryNorm.includes(term)) continue;
    if (hasWordOrPhrase(combinedTitleAlbum, term)) {
      penalty = Math.max(penalty, 18);
      break;
    }
  }

  return penalty;
}

function scoreResult(item: ITunesResult, parsed: ParsedLine): number {
  let score = 0;
  if (item.previewUrl) {
    score += 10;
  }

  const rawArtist = item.artistName ?? "";
  const rawPrimaryArtist = rawArtist.split(/,|&|\bfeat\.?\b|\bft\.?\b/i)[0] ?? "";
  const itemArtist = normalize(rawArtist);
  const itemPrimaryArtist = normalize(rawPrimaryArtist);
  const itemTitle = normalize(item.trackName ?? "");
  const itemArtistFull = normalizeKeepParens(rawArtist);
  const itemTitleFull = normalizeKeepParens(item.trackName ?? "");

  const bagFull = scoreTokenBag(
    itemArtist,
    itemTitle,
    itemArtistFull,
    itemTitleFull,
    parsed.query,
  );
  const bagPrimary = itemPrimaryArtist
    ? scoreTokenBag(
        itemPrimaryArtist,
        itemTitle,
        itemPrimaryArtist,
        itemTitleFull,
        parsed.query,
      )
    : 0;
  const bagScore = Math.max(bagFull, bagPrimary);

  const rawFullTitleTokens = tokenize(itemTitleFull);
  const queryNorm = normalizeKeepParens(parsed.query);
  const queryTokens = tokenize(queryNorm);
  const unrequestedExtraPenalty = Math.min(
    2.5,
    rawFullTitleTokens.filter((t) => !queryTokens.includes(t)).length * 0.2,
  );

  const versionPenalty = computeVersionPenalty(item, queryNorm, parsed.artist);

  if (parsed.hasSeparator) {
    const normA = normalize(parsed.partA);
    const normB = normalize(parsed.partB);
    const artistFirstScore =
      Math.max(
        scorePair(itemArtist, itemTitle, normA, normB),
        itemPrimaryArtist
          ? scorePair(itemPrimaryArtist, itemTitle, normA, normB) - 0.1
          : 0,
      ) + (parsed.preferTitleFirst ? 0 : 0.25);
    const titleFirstScore =
      Math.max(
        scorePair(itemArtist, itemTitle, normB, normA),
        itemPrimaryArtist
          ? scorePair(itemPrimaryArtist, itemTitle, normB, normA) - 0.1
          : 0,
      ) + (parsed.preferTitleFirst ? 0.5 : 0);
    score +=
      Math.max(artistFirstScore, titleFirstScore, bagScore) -
      unrequestedExtraPenalty -
      versionPenalty;
  } else {
    score += bagScore - unrequestedExtraPenalty - versionPenalty;
  }

  return score;
}

export async function lookupTrack(
  rawLine: string,
  index: number,
): Promise<Track> {
  const parsed = parseSongLine(rawLine);
  const fallback: Track = {
    id: `track-${index}-${Date.now()}`,
    title: parsed.title || rawLine.trim(),
    artist: parsed.artist || "Independent Artist",
    album: "",
    year: "",
    genre: "",
    art: null,
    preview: null,
    matched: false,
  };

  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
      parsed.query,
    )}&media=music&entity=song&limit=18&country=US`;

    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      return fallback;
    }

    const data = (await response.json()) as { results?: ITunesResult[] };
    const results = Array.isArray(data.results) ? data.results : [];
    if (results.length === 0) {
      return fallback;
    }

    let best = results[0];
    let bestScore = scoreResult(best, parsed);
    for (let i = 1; i < results.length; i++) {
      const candidateScore = scoreResult(results[i], parsed);
      if (candidateScore > bestScore) {
        best = results[i];
        bestScore = candidateScore;
      }
    }

    const art = best.artworkUrl100
      ? best.artworkUrl100.replace("100x100", "800x800")
      : null;
    const year = best.releaseDate ? String(best.releaseDate).slice(0, 4) : "";

    return {
      id: best.trackId ? `itunes-${best.trackId}-${index}` : fallback.id,
      title: best.trackName || fallback.title,
      artist: best.artistName || fallback.artist,
      album: best.collectionName || "",
      year,
      genre: best.primaryGenreName || "",
      art,
      preview: best.previewUrl || null,
      matched: Boolean(best.previewUrl || best.trackName),
    };
  } catch {
    return fallback;
  }
}

export async function searchTracksCatalog(
  rawQuery: string,
  limit = 6,
): Promise<Track[]> {
  const cleaned = rawQuery.trim();
  if (!cleaned) return [];

  const clampedLimit = Math.max(1, Math.min(12, Math.floor(limit)));
  try {
    const fetchLimit = Math.min(36, Math.max(18, clampedLimit * 4));
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
      cleaned,
    )}&media=music&entity=song&limit=${fetchLimit}&country=US`;

    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(7000),
    });

    if (!response.ok) return [];

    const data = (await response.json()) as { results?: ITunesResult[] };
    const results = Array.isArray(data.results) ? data.results : [];
    const parsed = parseSongLine(cleaned);
    const scored = results
      .filter((item) => Boolean(item.trackName && item.artistName))
      .map((item) => ({ item, score: scoreResult(item, parsed) }))
      .sort((a, b) => b.score - a.score);

    const seen = new Set<string>();
    const tracks: Track[] = [];
    for (let i = 0; i < scored.length; i++) {
      const item = scored[i].item;
      const title = item.trackName?.trim() || "";
      const artist = item.artistName?.trim() || "";
      if (!title || !artist) continue;
      const dedupeKey = `${title.toLowerCase()}::${artist.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      tracks.push({
        id: item.trackId
          ? `search-${item.trackId}-${Date.now()}`
          : `search-${i}-${Date.now()}`,
        title,
        artist,
        album: item.collectionName || "",
        year: item.releaseDate ? String(item.releaseDate).slice(0, 4) : "",
        genre: item.primaryGenreName || "",
        art: item.artworkUrl100
          ? item.artworkUrl100.replace("100x100", "800x800")
          : null,
        preview: item.previewUrl || null,
        matched: Boolean(item.previewUrl || item.trackName),
      });

      if (tracks.length >= clampedLimit) break;
    }

    return tracks;
  } catch {
    return [];
  }
}

export async function lookupPlaylist(
  text: string,
): Promise<{ name: string; tracks: Track[]; sourceNote?: string }> {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 50);

  const tracks: Track[] = [];
  const textEntries: Array<{ line: string; targetIndex: number }> = [];
  const importedNames: string[] = [];
  const providersUsed = new Set<"spotify" | "apple-music">();
  let linkCount = 0;

  for (const line of lines) {
    if (tracks.length + textEntries.length >= 50) break;

    const parsedLink = parseMusicLink(line);
    if (parsedLink) {
      linkCount += 1;
      if (linkCount > 5) {
        throw new Error("Please paste at most 5 playlist or album links at once.");
      }

      const remaining = 50 - (tracks.length + textEntries.length);
      if (remaining <= 0) break;

      const imported = await importMusicLink(
        parsedLink,
        tracks.length + textEntries.length,
        remaining,
      );
      providersUsed.add(parsedLink.provider);
      if (imported.name) {
        importedNames.push(imported.name);
      }

      for (const track of imported.tracks) {
        if (tracks.length + textEntries.length >= 50) break;
        tracks.push(track);
      }
      continue;
    }

    textEntries.push({
      line,
      targetIndex: tracks.length + textEntries.length,
    });
  }

  if (textEntries.length > 0) {
    const resolvedTextTracks: Track[] = new Array(textEntries.length);
    const concurrency = 5;

    for (let start = 0; start < textEntries.length; start += concurrency) {
      const batch = textEntries.slice(start, start + concurrency);
      const resolved = await Promise.all(
        batch.map((entry) => lookupTrack(entry.line, entry.targetIndex)),
      );
      for (let i = 0; i < resolved.length; i++) {
        resolvedTextTracks[start + i] = resolved[i];
      }
    }

    for (const track of resolvedTextTracks) {
      if (tracks.length >= 50) break;
      tracks.push(track);
    }
  }

  const genreCounts = new Map<string, number>();
  for (const track of tracks) {
    if (track.genre) {
      genreCounts.set(track.genre, (genreCounts.get(track.genre) ?? 0) + 1);
    }
  }

  let topGenre = "";
  let topCount = 0;
  for (const [genre, count] of genreCounts.entries()) {
    if (count > topCount) {
      topGenre = genre;
      topCount = count;
    }
  }

  const name =
    importedNames.length === 1
      ? importedNames[0]
      : topGenre
        ? `${topGenre} Late Session`
        : "POP Studio Live Mix";

  const enrichedTracks = await enrichTracksWithYoutube(tracks, 12);

  let sourceNote: string | undefined;
  if (providersUsed.size > 0) {
    const labels = [
      providersUsed.has("spotify") ? "Spotify" : null,
      providersUsed.has("apple-music") ? "Apple Music" : null,
    ].filter(Boolean);
    sourceNote = `Imported from ${labels.join(" & ")} · Matched to full-length YouTube tracks (with 30s preview fallback & local file matching).`;
  }

  return { name, tracks: enrichedTracks, sourceNote };
}
