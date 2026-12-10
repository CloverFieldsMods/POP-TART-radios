import type { Track } from "../src/types.ts";

export interface YoutubeMatchResult {
  videoId: string | null;
  candidates: string[];
}

interface RawVideoCandidate {
  videoId: string;
  title: string;
  channel: string;
  durationSec: number | null;
}

const youtubeSearchCache = new Map<string, Promise<YoutubeMatchResult>>();
const MAX_CACHE_ENTRIES = 500;

function normalizeText(value: string): string {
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

function parseDurationSeconds(raw: string | undefined): number | null {
  if (!raw) return null;
  const parts = raw
    .trim()
    .split(":")
    .map((n) => Number(n));
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

const COVER_OR_TRIBUTE_TERMS = [
  "cover",
  "covers",
  "covered by",
  "tribute",
  "karaoke",
  "originally by",
  "reaction",
  "reacts",
  "tutorial",
  "guitar lesson",
  "piano lesson",
  "drum cover",
  "guitar cover",
  "vocal cover",
  "piano version",
  "boyce avenue",
  "first to eleven",
  "postmodern jukebox",
  "sing king",
  "karafun",
  "1 hour",
  "10 hours",
];

const LIVE_TERMS = [
  "live at",
  "live from",
  "live in",
  "live on",
  "live version",
  "live session",
  "live performance",
  "in concert",
  "concert",
  "festival",
  "unplugged",
  "mtv unplugged",
  "tiny desk",
  "live lounge",
  "late show",
  "jimmy fallon",
  "jimmy kimmel",
  "stephen colbert",
  "saturday night live",
  "snl",
  "coachella",
  "glastonbury",
  "soundcheck",
  "rehearsal",
  "fancam",
  "encore",
];

const ALT_MIX_TERMS = [
  "instrumental",
  "nightcore",
  "slowed",
  "reverb",
  "sped up",
  "8d audio",
  "8d",
  "bass boosted",
  "remix",
  "mashup",
  "acoustic",
  "demo",
  "bootleg",
  "acapella",
  "a capella",
];

function hasWordOrPhrase(haystack: string, phrase: string): boolean {
  if (!haystack || !phrase) return false;
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`).test(haystack);
}

function hasLiveVideoMarker(
  rawTitle: string,
  normTitle: string,
  normChannel: string,
  queryNorm: string,
): boolean {
  const userRequestedLive =
    hasWordOrPhrase(queryNorm, "live") ||
    hasWordOrPhrase(queryNorm, "unplugged") ||
    hasWordOrPhrase(queryNorm, "concert") ||
    hasWordOrPhrase(queryNorm, "festival") ||
    hasWordOrPhrase(queryNorm, "session");
  if (userRequestedLive) return false;

  for (const term of LIVE_TERMS) {
    if (
      hasWordOrPhrase(normTitle, term) ||
      hasWordOrPhrase(normChannel, term)
    ) {
      return true;
    }
  }

  if (
    /(?:\(|\[|[-–—|/]\s*)live\b|\blive\s*(?:\)|\]|\d{4}\b)/i.test(rawTitle) ||
    hasWordOrPhrase(normTitle, "live")
  ) {
    return true;
  }

  return false;
}

function scoreYoutubeCandidate(
  candidate: RawVideoCandidate,
  targetTitle: string,
  targetArtist: string,
): number {
  const normVidTitle = normalizeKeepParens(candidate.title);
  const normVidChannel = normalizeKeepParens(candidate.channel);
  const combinedText = `${normVidTitle} ${normVidChannel}`;
  const combinedTokens = new Set(tokenize(combinedText));

  const cleanTitle = normalizeText(targetTitle);
  const cleanArtist =
    targetArtist.toLowerCase() === "independent artist" ||
    targetArtist.toLowerCase() === "local audio"
      ? ""
      : normalizeText(targetArtist);

  const titleTokens = tokenize(cleanTitle);
  const artistTokens = tokenize(cleanArtist);
  const queryNorm = normalizeKeepParens(`${targetTitle} ${cleanArtist}`);

  let score = 0;

  if (titleTokens.length > 0) {
    const titleMatched = titleTokens.filter((t) =>
      combinedTokens.has(t),
    ).length;
    score += (titleMatched / titleTokens.length) * 16;
    if (normVidTitle.includes(cleanTitle)) {
      score += 6;
    }
  }

  if (artistTokens.length > 0) {
    const artistMatched = artistTokens.filter((t) =>
      combinedTokens.has(t),
    ).length;
    if (artistMatched === 0) {
      // Guard against random covers or unrelated tracks sharing only the song title
      score -= 18;
    } else {
      score += (artistMatched / artistTokens.length) * 12;
      if (
        normVidChannel.includes(cleanArtist) ||
        normVidTitle.includes(cleanArtist)
      ) {
        score += 4;
      }
    }
  }

  // Strongly prefer official studio Topic / artist audio uploads over live or re-uploaded clips
  if (candidate.channel.endsWith(" - Topic")) {
    score += 10;
  } else if (
    cleanArtist &&
    (normVidChannel === cleanArtist ||
      normVidChannel.includes(`${cleanArtist}vevo`) ||
      normVidChannel.includes(`${cleanArtist} official`))
  ) {
    score += 5;
  }

  if (
    normVidTitle.includes("official audio") ||
    hasWordOrPhrase(normVidTitle, "audio")
  ) {
    score += 5;
  } else if (
    normVidTitle.includes("album version") ||
    normVidTitle.includes("studio version")
  ) {
    score += 4;
  } else if (normVidTitle.includes("lyrics") || normVidTitle.includes("lyric")) {
    score += 2.5;
  } else if (normVidTitle.includes("official video")) {
    score += 2;
  }

  // Prefer normal song durations (1:15 to 9:30), penalize shorts or 1-hour mixes
  if (candidate.durationSec !== null) {
    if (candidate.durationSec < 50) {
      score -= 18;
    } else if (candidate.durationSec > 720) {
      score -= 14;
    } else if (candidate.durationSec >= 90 && candidate.durationSec <= 420) {
      score += 3.5;
    }
  } else {
    // Missing duration often means live stream or playlist card
    score -= 10;
  }

  // Strong penalty for unrequested covers, tributes, karaoke, or tutorials
  for (const term of COVER_OR_TRIBUTE_TERMS) {
    if (queryNorm.includes(term)) continue;
    if (
      hasWordOrPhrase(normVidTitle, term) ||
      hasWordOrPhrase(normVidChannel, term) ||
      normVidTitle.includes(term)
    ) {
      score -= 30;
      break;
    }
  }

  // Strong penalty for unrequested live performances, concerts, or radio/TV sessions
  if (
    hasLiveVideoMarker(
      candidate.title,
      normVidTitle,
      normVidChannel,
      queryNorm,
    )
  ) {
    score -= 26;
  }

  // Penalty for unrequested remixes, acoustic versions, nightcore, sped-up/slowed edits
  for (const term of ALT_MIX_TERMS) {
    if (queryNorm.includes(term)) continue;
    if (hasWordOrPhrase(normVidTitle, term) || normVidTitle.includes(term)) {
      score -= 18;
      break;
    }
  }

  return score;
}

async function isEmbeddable(videoId: string): Promise<boolean> {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${videoId}`,
      )}&format=json`,
      { signal: AbortSignal.timeout(3500) },
    );
    return res.ok;
  } catch {
    return false;
  }
}

function extractCandidatesFromHtml(html: string): RawVideoCandidate[] {
  const match = html.match(/var ytInitialData = (\{.+?\});<\/script>/);
  if (!match) return [];

  try {
    const data = JSON.parse(match[1]) as {
      contents?: {
        twoColumnSearchResultsRenderer?: {
          primaryContents?: {
            sectionListRenderer?: {
              contents?: Array<{
                itemSectionRenderer?: {
                  contents?: Array<{
                    videoRenderer?: {
                      videoId?: string;
                      title?: { runs?: Array<{ text?: string }> };
                      ownerText?: { runs?: Array<{ text?: string }> };
                      longBylineText?: { runs?: Array<{ text?: string }> };
                      lengthText?: { simpleText?: string };
                    };
                  }>;
                };
              }>;
            };
          };
        };
      };
    };

    const sections =
      data?.contents?.twoColumnSearchResultsRenderer?.primaryContents
        ?.sectionListRenderer?.contents ?? [];

    const out: RawVideoCandidate[] = [];
    const seen = new Set<string>();

    for (const sec of sections) {
      for (const item of sec?.itemSectionRenderer?.contents ?? []) {
        const vr = item?.videoRenderer;
        const videoId = vr?.videoId?.trim();
        if (!videoId || !/^[A-Za-z0-9_-]{11}$/.test(videoId) || seen.has(videoId)) {
          continue;
        }
        seen.add(videoId);
        const title =
          vr?.title?.runs?.map((r) => r.text ?? "").join("").trim() || "";
        const channel =
          vr?.ownerText?.runs?.[0]?.text?.trim() ||
          vr?.longBylineText?.runs?.[0]?.text?.trim() ||
          "";
        const durationSec = parseDurationSeconds(vr?.lengthText?.simpleText);
        if (title) {
          out.push({ videoId, title, channel, durationSec });
        }
        if (out.length >= 16) return out;
      }
    }

    return out;
  } catch {
    return [];
  }
}

async function performYoutubeLookup(
  title: string,
  artist: string,
): Promise<YoutubeMatchResult> {
  const cleanArtist =
    artist.toLowerCase() === "independent artist" ||
    artist.toLowerCase() === "local audio"
      ? ""
      : artist.trim();
  const requestsVariant =
    /\b(?:live|unplugged|concert|cover|acoustic|remix|session)\b/i.test(title);
  const queryText = [
    cleanArtist,
    title.trim(),
    requestsVariant ? "" : "official audio",
  ]
    .filter(Boolean)
    .join(" ");

  if (!queryText) {
    return { videoId: null, candidates: [] };
  }

  try {
    const res = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(queryText)}`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9",
        },
        signal: AbortSignal.timeout(7000),
      },
    );

    if (!res.ok) {
      return { videoId: null, candidates: [] };
    }

    const html = await res.text();
    const rawCandidates = extractCandidatesFromHtml(html);
    if (rawCandidates.length === 0) {
      return { videoId: null, candidates: [] };
    }

    const ranked = rawCandidates
      .map((cand) => ({
        cand,
        score: scoreYoutubeCandidate(cand, title, artist),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);

    const embedChecks = await Promise.all(
      ranked.map(async ({ cand }) => ({
        videoId: cand.videoId,
        ok: await isEmbeddable(cand.videoId),
      })),
    );

    const embeddable = embedChecks
      .filter((item) => item.ok)
      .map((item) => item.videoId);

    const candidates =
      embeddable.length > 0
        ? embeddable
        : ranked.slice(0, 3).map((r) => r.cand.videoId);

    return {
      videoId: candidates[0] ?? null,
      candidates,
    };
  } catch {
    return { videoId: null, candidates: [] };
  }
}

export function lookupYoutubeMatch(
  title: string,
  artist: string,
): Promise<YoutubeMatchResult> {
  const key = `${normalizeText(artist)}::${normalizeText(title)}`;
  const cached = youtubeSearchCache.get(key);
  if (cached) return cached;

  const promise = performYoutubeLookup(title, artist).then((result) => {
    if (!result.videoId) {
      youtubeSearchCache.delete(key);
    }
    return result;
  });

  if (youtubeSearchCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = youtubeSearchCache.keys().next().value;
    if (oldest) youtubeSearchCache.delete(oldest);
  }
  youtubeSearchCache.set(key, promise);
  return promise;
}

export async function enrichTracksWithYoutube(
  tracks: Track[],
  maxImmediate = 12,
): Promise<Track[]> {
  const copy = [...tracks];
  const targetCount = Math.min(copy.length, maxImmediate);
  const concurrency = 6;

  for (let start = 0; start < targetCount; start += concurrency) {
    const end = Math.min(start + concurrency, targetCount);
    const slice = copy.slice(start, end);
    const results = await Promise.all(
      slice.map((track) =>
        track.isLocalFile || track.youtubeId
          ? Promise.resolve<YoutubeMatchResult>({
              videoId: track.youtubeId ?? null,
              candidates: track.youtubeCandidates ?? [],
            })
          : lookupYoutubeMatch(track.title, track.artist),
      ),
    );

    for (let i = 0; i < results.length; i++) {
      const idx = start + i;
      const track = copy[idx];
      if (!track || track.isLocalFile || track.youtubeId) continue;
      const match = results[i];
      if (match.videoId) {
        copy[idx] = {
          ...track,
          youtubeId: match.videoId,
          youtubeCandidates: match.candidates,
        };
      }
    }
  }

  return copy;
}
