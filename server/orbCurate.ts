import {
  fetchDeezerPlaylistSeeds,
  fetchRelatedArtistSeeds,
  lookupDeezerTrackMeta,
  type DeezerDiscoveredSeed,
} from "./deezer.ts";
import { lookupTrack, searchTracksCatalog } from "./itunes.ts";
import {
  generateOrbCuratedPlan,
  interpretMoodIntent,
  type OrbArtistDiscovery,
  type OrbDnaProfile,
  type OrbFavoriteMeta,
  type OrbMatchPillar,
  type OrbTempoEnergy,
} from "./llm.ts";
import { enrichTracksWithYoutube } from "./youtube.ts";
import type { Track } from "../src/types.ts";

export interface OrbCurateInput {
  favoriteSongs: string[];
  mood: string;
  mixFlavor?: string;
  tempoEnergy?: OrbTempoEnergy;
  artistDiscovery?: OrbArtistDiscovery;
  count: number;
  stationName?: string;
  excludeTitles?: string[];
  matchPillars?: OrbMatchPillar[];
}

export interface OrbDnaSummary {
  ageLabel: string;
  artistLabel: string;
  genreLabel: string;
  soundLabel: string;
  tempoLabel: string;
}

export interface OrbCurateResult {
  tracks: Track[];
  note: string;
  stationTitle: string;
  usedAi: boolean;
  dnaSummary: OrbDnaSummary;
}

type SourceTier =
  | "favorite"
  | "ai"
  | "mood-curated"
  | "mood-playlist"
  | "anchor-artist"
  | "related-artist"
  | "flavor-fallback"
  | "catalog";

interface CandidateEntry {
  track: Track;
  sourceTier: SourceTier;
  rankOrder: number;
  bpm?: number | null;
}

function parseNumericYear(raw?: string): number | null {
  if (!raw) return null;
  const match = raw.match(/\b(19\d{2}|20\d{2})\b/);
  if (!match) return null;
  const y = Number.parseInt(match[1], 10);
  return Number.isFinite(y) && y >= 1940 && y <= 2030 ? y : null;
}

function normalizeAscii(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function primaryArtistName(artist: string): string {
  return artist.split(/,|&|\bfeat\.?\b|\bft\.?\b|\bx\b/i)[0].trim();
}

function verifyArtistMatch(expectedArtist: string, actualArtist: string): boolean {
  const exp = normalizeAscii(primaryArtistName(expectedArtist));
  const act = normalizeAscii(actualArtist);
  const actPrimary = normalizeAscii(primaryArtistName(actualArtist));
  if (!exp || !act) return true;
  if (exp === act || exp === actPrimary) return true;
  if (act.includes(exp) || exp.includes(actPrimary)) return true;

  const stop = new Set(["the", "and", "feat", "with", "lil", "dj"]);
  const expTokens = exp.split(" ").filter((w) => w.length >= 2 && !stop.has(w));
  const actTokens = new Set(act.split(" ").filter((w) => w.length >= 2 && !stop.has(w)));
  if (expTokens.length === 0) return true;

  const matches = expTokens.filter((t) => actTokens.has(t)).length;
  return matches / expTokens.length >= 0.5;
}

function getTargetBpmRange(
  tempoEnergy: OrbTempoEnergy,
  medianBpm: number | null,
): { min: number; max: number; label: string } {
  switch (tempoEnergy) {
    case "slow":
      return { min: 60, max: 96, label: "Slow & Soft (60–95 BPM)" };
    case "mid":
      return { min: 94, max: 116, label: "Mid-Tempo Groove (95–116 BPM)" };
    case "upbeat":
      return { min: 114, max: 134, label: "Upbeat Bounce (114–134 BPM)" };
    case "high":
      return { min: 128, max: 165, label: "High-Energy Rush (128+ BPM)" };
    default:
      if (medianBpm && medianBpm >= 55 && medianBpm <= 190) {
        return {
          min: Math.max(55, medianBpm - 18),
          max: Math.min(190, medianBpm + 18),
          label: `Matched (~${medianBpm} BPM)`,
        };
      }
      return { min: 85, max: 145, label: "Balanced groove" };
  }
}

function inferSoundSignature(
  genres: string[],
  eraLabel: string,
  mood: string,
  mixFlavor: string,
  soundHints: string[],
): string {
  if (soundHints.length > 0) {
    return eraLabel && eraLabel !== "Multi-era mix"
      ? `${soundHints[0]} · ${eraLabel}`
      : soundHints[0];
  }
  const gText = genres.join(" ").toLowerCase();
  const mText = `${mood} ${mixFlavor}`.toLowerCase();
  const parts: string[] = [];

  if (/r&b|soul|neo-soul/.test(gText) || /r&b|soul|velvet/.test(mText)) {
    parts.push("Velvet vocals & warm basslines");
  } else if (/electronic|dance|house/.test(gText) || /dance|club|synth/.test(mText)) {
    parts.push("Crisp synths & four-on-the-floor pulse");
  } else if (/alternative|indie|rock/.test(gText) || /dream|indie/.test(mText)) {
    parts.push("Reverb guitars & shimmering textures");
  } else if (/hip-hop|rap/.test(gText)) {
    parts.push("Pocket drums & melodic hooks");
  } else if (/pop/.test(gText)) {
    parts.push("Polished pop hooks & modern bounce");
  } else if (/upbeat|sunny/.test(mText)) {
    parts.push("Bright hooks & buoyant rhythm");
  } else if (/chill|cozy/.test(mText)) {
    parts.push("Warm acoustic & unhurried groove");
  } else if (/focus|late|night/.test(mText)) {
    parts.push("Late-night glow & steady pulse");
  } else {
    parts.push("Balanced radio groove");
  }

  if (eraLabel && eraLabel !== "Multi-era mix") {
    parts.push(`${eraLabel} production`);
  }

  return parts.join(" · ");
}

function buildDnaProfile(
  favoriteMeta: OrbFavoriteMeta[],
  relatedArtists: string[],
  mood: string,
  mixFlavor: string,
  soundHints: string[],
): OrbDnaProfile {
  const years = favoriteMeta
    .map((m) => parseNumericYear(m.year))
    .filter((y): y is number => y !== null)
    .sort((a, b) => a - b);

  let medianYear: number | null = null;
  let targetMinYear: number | null = null;
  let targetMaxYear: number | null = null;
  let eraLabel = "Multi-era mix";

  if (years.length > 0) {
    medianYear = years[Math.floor(years.length / 2)];
    const minY = years[0];
    const maxY = years[years.length - 1];
    targetMinYear = Math.max(1950, minY - 4);
    targetMaxYear = Math.min(2030, maxY + 4);

    const minDecade = Math.floor(minY / 10) * 10;
    const maxDecade = Math.floor(maxY / 10) * 10;
    if (minDecade === maxDecade) {
      eraLabel = `${minDecade}s`;
    } else if (maxDecade - minDecade <= 10) {
      eraLabel = `${minDecade}s–${maxDecade}s`;
    } else {
      eraLabel = `${minY}–${maxY}`;
    }
  } else if (/throwback|gold|retro|classic|80s|90s|70s/i.test(`${mood} ${mixFlavor}`)) {
    eraLabel = "1970s–1990s";
    targetMinYear = 1970;
    targetMaxYear = 2001;
    medianYear = 1986;
  } else if (/fresh|modern|202|today/i.test(mixFlavor)) {
    eraLabel = "2020s";
    targetMinYear = 2019;
    targetMaxYear = 2030;
    medianYear = 2023;
  }

  const bpms = favoriteMeta
    .map((m) => m.bpm)
    .filter((b): b is number => typeof b === "number" && Number.isFinite(b) && b > 40)
    .sort((a, b) => a - b);
  const medianBpm = bpms.length > 0 ? bpms[Math.floor(bpms.length / 2)] : null;

  const artists = Array.from(
    new Set(
      favoriteMeta
        .map((m) => primaryArtistName(m.artist))
        .filter(Boolean),
    ),
  );

  const genres = Array.from(
    new Set(
      favoriteMeta
        .map((m) => (m.genre ?? "").trim())
        .filter(Boolean),
    ),
  );

  const soundSignature = inferSoundSignature(
    genres,
    eraLabel,
    mood,
    mixFlavor,
    soundHints,
  );

  return {
    eraLabel,
    targetMinYear,
    targetMaxYear,
    medianYear,
    medianBpm,
    artists,
    relatedArtists,
    genres,
    soundSignature,
  };
}

function genreFamilyTokens(genre: string): string[] {
  const g = genre.toLowerCase();
  const tokens = new Set<string>(
    g
      .split(/[/,&\s-]+/)
      .map((w) => w.trim())
      .filter((w) => w.length >= 2),
  );
  if (/r&b|soul/.test(g)) {
    tokens.add("r&b");
    tokens.add("soul");
    tokens.add("funk");
  }
  if (/electronic|dance|house|disco/.test(g)) {
    tokens.add("electronic");
    tokens.add("dance");
    tokens.add("house");
    tokens.add("pop");
  }
  if (/alternative|indie|rock/.test(g)) {
    tokens.add("alternative");
    tokens.add("indie");
    tokens.add("pop");
  }
  if (/pop/.test(g)) {
    tokens.add("pop");
    tokens.add("dance");
  }
  if (/hip-hop|rap/.test(g)) {
    tokens.add("hip-hop");
    tokens.add("rap");
  }
  return Array.from(tokens);
}

function scoreCandidate(
  entry: CandidateEntry,
  dna: OrbDnaProfile,
  pillars: Set<OrbMatchPillar>,
  tempoRange: { min: number; max: number },
  artistDiscovery: OrbArtistDiscovery,
  isPickAgain: boolean,
): number {
  const { track, sourceTier, rankOrder, bpm } = entry;
  let score = 0;

  // Base provenance score
  switch (sourceTier) {
    case "favorite":
      score += 50;
      break;
    case "ai":
      score += 34 - Math.min(rankOrder, 24) * 0.35;
      break;
    case "mood-curated":
      score += 31 - Math.min(rankOrder, 20) * 0.35;
      break;
    case "mood-playlist":
      score += 29 - Math.min(rankOrder, 24) * 0.3;
      break;
    case "related-artist":
      score +=
        (artistDiscovery === "discover" ? 33 : 28) - Math.min(rankOrder, 24) * 0.3;
      break;
    case "anchor-artist":
      score +=
        (artistDiscovery === "close"
          ? 30
          : artistDiscovery === "discover"
            ? 8
            : 23) -
        Math.min(rankOrder, 18) * 0.35;
      break;
    case "flavor-fallback":
      score += 10 - Math.min(rankOrder, 18) * 0.25;
      break;
    default:
      score += 9 - Math.min(rankOrder, 15) * 0.3;
      break;
  }

  // 1. Track Age / Era alignment (stronger era enforcement so old decades don't flood a 2020s crate)
  if (pillars.has("age") && dna.medianYear !== null) {
    const candidateYear = parseNumericYear(track.year);
    if (candidateYear !== null) {
      if (
        dna.targetMinYear !== null &&
        dna.targetMaxYear !== null &&
        candidateYear >= dna.targetMinYear &&
        candidateYear <= dna.targetMaxYear
      ) {
        score += 22;
      } else {
        const diff = Math.abs(candidateYear - dna.medianYear);
        if (diff <= 6) {
          score += 12 - diff;
        } else {
          score -= Math.min(28, (diff - 5) * 3.5);
        }
      }
    }
  }

  // 2. Artist & Related-Scene affinity
  if (pillars.has("artist")) {
    const candArtist = normalizeAscii(track.artist);
    const matchedAnchor = dna.artists.some((anchor) => {
      const a = normalizeAscii(anchor);
      return a && (candArtist.includes(a) || a.includes(candArtist));
    });
    const matchedRelated = dna.relatedArtists.some((rel) => {
      const r = normalizeAscii(rel);
      return r && (candArtist.includes(r) || r.includes(candArtist));
    });

    if (matchedAnchor && sourceTier !== "favorite") {
      score += artistDiscovery === "discover" ? -4 : artistDiscovery === "close" ? 18 : 11;
    } else if (matchedRelated) {
      score += artistDiscovery === "discover" ? 18 : 15;
    }
  }

  // 3. Genre match
  if (pillars.has("genre") && dna.genres.length > 0 && track.genre) {
    const anchorTokens = new Set(dna.genres.flatMap(genreFamilyTokens));
    const candTokens = genreFamilyTokens(track.genre);
    const overlap = candTokens.filter((t) => anchorTokens.has(t)).length;
    if (overlap > 0) {
      score += 14 + Math.min(overlap, 3) * 3;
    } else {
      score -= 5;
    }
  }

  // 4. Tempo / BPM groove alignment
  if (pillars.has("tempo") && typeof bpm === "number" && bpm > 30) {
    if (bpm >= tempoRange.min && bpm <= tempoRange.max) {
      score += 16;
    } else {
      const dist =
        bpm < tempoRange.min ? tempoRange.min - bpm : bpm - tempoRange.max;
      score += dist <= 12 ? 6 : -Math.min(16, Math.round(dist * 0.45));
    }
  }

  // 5. Sound & Mood affinity
  if (pillars.has("sound")) {
    if (
      sourceTier === "ai" ||
      sourceTier === "mood-curated" ||
      sourceTier === "mood-playlist" ||
      sourceTier === "related-artist"
    ) {
      score += 10;
    }
    const soundTokens = dna.soundSignature
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4);
    const trackBlob = `${track.genre} ${track.album} ${track.title}`.toLowerCase();
    if (soundTokens.some((tok) => trackBlob.includes(tok))) {
      score += 5;
    }
  }

  // Freshness jitter on Pick Again
  if (isPickAgain) {
    score += Math.random() * 6;
  }

  return score;
}

async function resolveVerifiedSeed(
  artist: string,
  title: string,
  index: number,
  preResolvedTracksByKey: Map<string, Track>,
): Promise<Track | null> {
  const cleanQuery = `${artist} - ${title}`.trim();
  const cached = preResolvedTracksByKey.get(cleanQuery.toLowerCase());
  if (cached) return cached;

  const primary = await lookupTrack(cleanQuery, index).catch(() => null);
  if (primary && (primary.matched || primary.preview)) {
    if (!artist || verifyArtistMatch(artist, primary.artist)) {
      return primary;
    }
  }

  // Fallback search if iTunes returned a wrong artist cover/remix
  const altList = await searchTracksCatalog(`${artist} ${title}`, 5).catch(() => []);
  const verified = altList.find(
    (item) => (item.matched || item.preview) && verifyArtistMatch(artist, item.artist),
  );
  return verified ?? null;
}

function sequenceWithArtistSpacing(tracks: Track[]): Track[] {
  if (tracks.length <= 2) return tracks;
  const remaining = [...tracks];
  const ordered: Track[] = [];

  while (remaining.length > 0) {
    const prevArtist =
      ordered.length > 0
        ? normalizeAscii(primaryArtistName(ordered[ordered.length - 1].artist))
        : "";
    const nextIdx = remaining.findIndex(
      (t) => normalizeAscii(primaryArtistName(t.artist)) !== prevArtist,
    );
    const pickIdx = nextIdx >= 0 ? nextIdx : 0;
    ordered.push(remaining.splice(pickIdx, 1)[0]);
  }
  return ordered;
}

export async function curateOrbCrate(
  input: OrbCurateInput,
): Promise<OrbCurateResult> {
  const favorites = input.favoriteSongs
    .map((s) => s.trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, 5);
  const mood = input.mood.trim().slice(0, 140) || "Easygoing mix";
  const mixFlavor =
    (input.mixFlavor ?? "").trim().slice(0, 120) || "Same Sound & Scene";
  const tempoEnergy: OrbTempoEnergy = input.tempoEnergy ?? "match";
  const artistDiscovery: OrbArtistDiscovery = input.artistDiscovery ?? "balanced";
  const count = Math.max(3, Math.min(25, Math.floor(input.count || 8)));
  const excludeTitles = (input.excludeTitles ?? [])
    .map((s) => s.trim().slice(0, 140))
    .filter(Boolean)
    .slice(0, 40);

  const validPillar = (p: unknown): p is OrbMatchPillar =>
    p === "age" ||
    p === "artist" ||
    p === "genre" ||
    p === "sound" ||
    p === "tempo";
  const activePillarsList: OrbMatchPillar[] =
    Array.isArray(input.matchPillars) && input.matchPillars.length > 0
      ? input.matchPillars.filter(validPillar)
      : ["age", "artist", "genre", "sound", "tempo"];
  const activePillars = new Set<OrbMatchPillar>(
    activePillarsList.length > 0
      ? activePillarsList
      : ["age", "artist", "genre", "sound", "tempo"],
  );

  const excludeSet = new Set(excludeTitles.map((t) => t.toLowerCase()));
  const allowsLiveOrCover =
    /\b(?:live|cover|unplugged|acoustic|remix|tribute)\b/.test(
      `${mood} ${mixFlavor} ${favorites.join(" ")}`.toLowerCase(),
    );

  // 1. Pre-resolve reference songs on iTunes + Deezer (true original year, artist ID, BPM)
  const resolvedFavorites =
    favorites.length > 0
      ? await Promise.all(
          favorites.map((fav, idx) => lookupTrack(fav, idx).catch(() => null)),
        )
      : [];

  const favDeezerMetas =
    resolvedFavorites.length > 0
      ? await Promise.all(
          resolvedFavorites.map((track) =>
            track && (track.matched || track.preview)
              ? lookupDeezerTrackMeta(track.artist, track.title).catch(() => null)
              : Promise.resolve(null),
          ),
        )
      : [];

  const favoriteMetadata: OrbFavoriteMeta[] = [];
  const preResolvedTracksByKey = new Map<string, Track>();
  const favoriteArtistEntries: Array<{ id: number; name: string }> = [];
  const seenArtistIds = new Set<number>();

  resolvedFavorites.forEach((track, idx) => {
    if (!track || (!track.matched && !track.preview)) return;
    const dz = favDeezerMetas[idx];
    const itunesYr = parseNumericYear(track.year);
    if (dz?.releaseYear && (!itunesYr || dz.releaseYear < itunesYr)) {
      track.year = String(dz.releaseYear);
    }
    if (dz?.artistId && !seenArtistIds.has(dz.artistId)) {
      seenArtistIds.add(dz.artistId);
      favoriteArtistEntries.push({
        id: dz.artistId,
        name: dz.artistName || primaryArtistName(track.artist),
      });
    }
    favoriteMetadata.push({
      title: track.title,
      artist: track.artist,
      genre: track.genre,
      year: track.year,
      bpm: dz?.bpm ?? null,
    });
    preResolvedTracksByKey.set(
      `${track.artist} - ${track.title}`.toLowerCase(),
      track,
    );
  });

  // 2. Discover real scene neighbors + real mood playlists from Deezer in parallel
  const moodIntent = interpretMoodIntent(mood);
  const [relatedBatches, moodPlaylistSeeds] = await Promise.all([
    Promise.all(
      favoriteArtistEntries.slice(0, 3).map((entry) =>
        fetchRelatedArtistSeeds(entry.id, entry.name, {
          limitArtists: 7,
          tracksPerArtist: 3,
        }).catch(() => ({ relatedArtists: [] as string[], seeds: [] as DeezerDiscoveredSeed[] })),
      ),
    ),
    fetchDeezerPlaylistSeeds(moodIntent.playlistQueries, 3, 14).catch(
      () => [] as DeezerDiscoveredSeed[],
    ),
  ]);

  const relatedArtists = Array.from(
    new Set(relatedBatches.flatMap((b) => b.relatedArtists)),
  ).filter(
    (rel) =>
      !favoriteMetadata.some(
        (fav) => normalizeAscii(primaryArtistName(fav.artist)) === normalizeAscii(rel),
      ),
  );
  const deezerArtistSeeds = relatedBatches.flatMap((b) => b.seeds);

  const dna = buildDnaProfile(
    favoriteMetadata,
    relatedArtists,
    mood,
    mixFlavor,
    moodIntent.soundHints,
  );
  const tempoRange = getTargetBpmRange(tempoEnergy, dna.medianBpm);

  // 3. Plan tracks with Gemini (if key is present) or refined Mood x Scene engine
  const plan = await generateOrbCuratedPlan({
    favoriteSongs: favorites,
    mood,
    mixFlavor,
    tempoEnergy,
    artistDiscovery,
    count,
    stationName: input.stationName,
    excludeTitles,
    favoriteMetadata,
    dnaProfile: dna,
    matchPillars: Array.from(activePillars),
  });

  const candidates: CandidateEntry[] = [];
  for (const favTrack of resolvedFavorites) {
    if (favTrack) {
      candidates.push({
        track: favTrack,
        sourceTier: "favorite",
        rankOrder: 0,
        bpm:
          favoriteMetadata.find((m) => m.title === favTrack.title)?.bpm ?? null,
      });
    }
  }

  // Build prioritized seed queue with provenance & deduplication
  interface QueuedSeed {
    artist: string;
    title: string;
    tier: SourceTier;
  }
  const queuedSeeds: QueuedSeed[] = [];
  const seenSeedKeys = new Set<string>();

  const pushSeed = (artist: string, title: string, tier: SourceTier) => {
    const cleanA = artist.trim();
    const cleanT = title.trim();
    if (!cleanA || !cleanT) return;
    if (
      !allowsLiveOrCover &&
      /(?:\(|\[|-\s*)(?:live\b|cover\b|tribute\b|karaoke\b|remix\b|acoustic\b|unplugged\b)/i.test(
        `${cleanT} ${cleanA}`,
      )
    ) {
      return;
    }
    const combinedLower = `${cleanA} - ${cleanT}`.toLowerCase();
    if (excludeSet.has(cleanT.toLowerCase()) || excludeSet.has(combinedLower)) {
      return;
    }
    const dedupeKey = `${normalizeAscii(cleanT)}::${normalizeAscii(primaryArtistName(cleanA))}`;
    if (seenSeedKeys.has(dedupeKey)) return;
    seenSeedKeys.add(dedupeKey);
    queuedSeeds.push({ artist: cleanA, title: cleanT, tier });
  };

  const pushPairList = (lines: string[], tier: SourceTier) => {
    for (const line of lines) {
      const idx = line.indexOf(" - ");
      if (idx > 0) {
        pushSeed(line.slice(0, idx), line.slice(idx + 3), tier);
      }
    }
  };

  if (plan.usedAi) {
    pushPairList(plan.queries, "ai");
  }

  // Interleave mood-curated, live Deezer mood playlists, and live Deezer related artists
  const moodPlaylistPairs = moodPlaylistSeeds.map((s) => `${s.artist} - ${s.title}`);
  const anchorSeeds = deezerArtistSeeds.filter((s) => s.source === "anchor-artist");
  const relatedSeeds = deezerArtistSeeds.filter((s) => s.source === "related-artist");

  const maxInterleave = Math.max(
    plan.moodDirectTracks.length,
    moodPlaylistPairs.length,
    relatedSeeds.length,
    anchorSeeds.length,
  );
  for (let i = 0; i < maxInterleave; i++) {
    if (plan.moodDirectTracks[i]) {
      pushPairList([plan.moodDirectTracks[i]], "mood-curated");
    }
    if (moodPlaylistSeeds[i]) {
      pushSeed(
        moodPlaylistSeeds[i].artist,
        moodPlaylistSeeds[i].title,
        "mood-playlist",
      );
    }
    if (relatedSeeds[i]) {
      pushSeed(relatedSeeds[i].artist, relatedSeeds[i].title, "related-artist");
    }
    if (
      anchorSeeds[i] &&
      (artistDiscovery !== "discover" || i < 2)
    ) {
      pushSeed(anchorSeeds[i].artist, anchorSeeds[i].title, "anchor-artist");
    }
  }

  // Flavor fallback sits strictly at tail as secondary backup (and empty for Same Sound & Scene)
  if (!plan.usedAi && plan.queries.length > 0) {
    pushPairList(plan.queries.slice(0, 8), "flavor-fallback");
  }

  const maxSeedsToResolve = Math.min(queuedSeeds.length, Math.max(count + 16, 28));
  const seedsToResolve = queuedSeeds.slice(0, maxSeedsToResolve);

  if (seedsToResolve.length > 0) {
    const concurrency = 7;
    for (let start = 0; start < seedsToResolve.length; start += concurrency) {
      const batch = seedsToResolve.slice(start, start + concurrency);
      const resolved = await Promise.all(
        batch.map((seed, idx) =>
          resolveVerifiedSeed(
            seed.artist,
            seed.title,
            start + idx,
            preResolvedTracksByKey,
          ),
        ),
      );
      resolved.forEach((track, idx) => {
        if (track) {
          candidates.push({
            track,
            sourceTier: batch[idx].tier,
            rankOrder: start + idx,
          });
        }
      });
    }
  }

  // Only tap clean artist catalog search if resolved candidates are still thin
  if (candidates.length < count + 5 && plan.searchSeeds.length > 0) {
    const cleanSeeds = plan.searchSeeds
      .filter((s) => s.length >= 2 && !/^\d{4}s?$/.test(s.trim()))
      .slice(0, 5);
    if (cleanSeeds.length > 0) {
      const batches = await Promise.all(
        cleanSeeds.map((seed) => searchTracksCatalog(seed, 4).catch(() => [])),
      );
      for (const batch of batches) {
        batch.forEach((track, idx) => {
          candidates.push({
            track,
            sourceTier: "catalog",
            rankOrder: idx,
          });
        });
      }
    }
  }

  const isExcludedOrNoisy = (track: Track) => {
    const titleLower = track.title.trim().toLowerCase();
    const artistLower = track.artist.trim().toLowerCase();
    const combined = `${artistLower} - ${titleLower}`;
    if (excludeSet.has(titleLower) || excludeSet.has(combined)) {
      return true;
    }
    if (
      !allowsLiveOrCover &&
      /(?:\(|\[|-\s*)(?:live\b|cover\b|tribute\b|karaoke\b|instrumentals?\b|acoustic\b|unplugged\b)/i.test(
        `${track.title} ${track.album}`,
      )
    ) {
      return true;
    }
    return false;
  };

  const validCandidates = candidates.filter(
    (entry) =>
      (entry.track.matched || entry.track.preview) &&
      (entry.sourceTier === "favorite" || !isExcludedOrNoisy(entry.track)),
  );

  // Deduplicate candidates before optional Deezer BPM + original-year enrichment
  const dedupedPool: CandidateEntry[] = [];
  const seenCandKeys = new Set<string>();
  for (const entry of validCandidates) {
    const cleanT = normalizeAscii(entry.track.title);
    const cleanA = normalizeAscii(primaryArtistName(entry.track.artist));
    const key = `${cleanT}::${cleanA}`;
    if (seenCandKeys.has(key)) continue;
    seenCandKeys.add(key);
    dedupedPool.push(entry);
  }

  // Initial pass to grab top contenders for Deezer true-year & BPM enrichment
  const isPickAgain = excludeTitles.length > 0;
  const preRanked = dedupedPool
    .map((entry) => ({
      entry,
      score: scoreCandidate(
        entry,
        dna,
        activePillars,
        tempoRange,
        artistDiscovery,
        isPickAgain,
      ),
    }))
    .sort((a, b) => b.score - a.score);

  const enrichTargetCount = Math.min(preRanked.length, Math.max(count + 8, 22));
  const toEnrich = preRanked.slice(0, enrichTargetCount).map((r) => r.entry);

  const batchSize = 8;
  for (let start = 0; start < toEnrich.length; start += batchSize) {
    const slice = toEnrich.slice(start, start + batchSize);
    const metas = await Promise.all(
      slice.map((entry) =>
        entry.sourceTier === "favorite"
          ? Promise.resolve(null)
          : lookupDeezerTrackMeta(entry.track.artist, entry.track.title).catch(
              () => null,
            ),
      ),
    );
    metas.forEach((dz, idx) => {
      if (!dz) return;
      const entry = slice[idx];
      const currentYr = parseNumericYear(entry.track.year);
      if (dz.releaseYear && (!currentYr || dz.releaseYear < currentYr)) {
        entry.track.year = String(dz.releaseYear);
      }
      if (dz.bpm) {
        entry.bpm = dz.bpm;
      }
    });
  }

  // Final scoring with verified original release years & real BPMs
  const scored = dedupedPool
    .map((entry) => ({
      entry,
      score: scoreCandidate(
        entry,
        dna,
        activePillars,
        tempoRange,
        artistDiscovery,
        isPickAgain,
      ),
    }))
    .sort((a, b) => b.score - a.score);

  const artistCounts = new Map<string, number>();
  const favoriteSelections: Track[] = [];
  const otherSelections: Track[] = [];
  const pickedTrackKeys = new Set<string>();
  const maxPerArtist =
    artistDiscovery === "close" ? 3 : artistDiscovery === "discover" ? 1 : 2;

  const tryAccept = (entry: CandidateEntry, strictCaps: boolean) => {
    if (favoriteSelections.length + otherSelections.length >= count) return;
    const { track, sourceTier } = entry;
    const key = `${normalizeAscii(track.title)}::${normalizeAscii(primaryArtistName(track.artist))}`;
    if (pickedTrackKeys.has(key)) return;

    const primaryArtist = normalizeAscii(primaryArtistName(track.artist));
    const existingArtistCount = artistCounts.get(primaryArtist) ?? 0;
    if (strictCaps && existingArtistCount >= maxPerArtist) return;

    pickedTrackKeys.add(key);
    artistCounts.set(primaryArtist, existingArtistCount + 1);

    const formatted: Track = {
      ...track,
      id: `orb-${Date.now()}-${favoriteSelections.length + otherSelections.length}-${Math.random().toString(36).slice(2, 6)}`,
    };
    if (sourceTier === "favorite") {
      favoriteSelections.push(formatted);
    } else {
      otherSelections.push(formatted);
    }
  };

  // Always lock in ALL of the listener's picked reference songs first
  for (const item of scored) {
    if (item.entry.sourceTier === "favorite") {
      tryAccept(item.entry, false);
    }
  }

  for (const item of scored) {
    if (item.entry.sourceTier === "favorite") continue;
    tryAccept(item.entry, true);
    if (favoriteSelections.length + otherSelections.length >= count) break;
  }
  if (favoriteSelections.length + otherSelections.length < count) {
    for (const item of scored) {
      if (item.entry.sourceTier === "favorite") continue;
      tryAccept(item.entry, false);
      if (favoriteSelections.length + otherSelections.length >= count) break;
    }
  }

  // Spread the picked reference songs evenly through the radio set instead of clumping
  const spacedOthers = sequenceWithArtistSpacing(otherSelections);
  const selectedTracks: Track[] = [];
  const totalLen = favoriteSelections.length + spacedOthers.length;
  if (favoriteSelections.length === 0) {
    selectedTracks.push(...spacedOthers);
  } else {
    const favSlots = new Set<number>();
    if (favoriteSelections.length === 1) {
      favSlots.add(0);
    } else {
      const step = Math.max(1, Math.floor((totalLen - 1) / favoriteSelections.length));
      for (let i = 0; i < favoriteSelections.length; i++) {
        favSlots.add(Math.min(totalLen - 1, i * step));
      }
    }
    let fIdx = 0;
    let oIdx = 0;
    for (let pos = 0; pos < totalLen; pos++) {
      if (favSlots.has(pos) && fIdx < favoriteSelections.length) {
        selectedTracks.push(favoriteSelections[fIdx++]);
      } else if (oIdx < spacedOthers.length) {
        selectedTracks.push(spacedOthers[oIdx++]);
      } else if (fIdx < favoriteSelections.length) {
        selectedTracks.push(favoriteSelections[fIdx++]);
      }
    }
  }

  const sequenced = sequenceWithArtistSpacing(selectedTracks);
  const enriched = await enrichTracksWithYoutube(
    sequenced,
    Math.min(sequenced.length, 14),
  );

  // Build crisp 5-pillar summary from the chosen crate + reference tracks
  const resultYears = enriched
    .map((t) => parseNumericYear(t.year))
    .filter((y): y is number => y !== null)
    .sort((a, b) => a - b);
  const ageLabel =
    dna.eraLabel !== "Multi-era mix"
      ? dna.eraLabel
      : resultYears.length > 0
        ? `${resultYears[0]}–${resultYears[resultYears.length - 1]}`
        : "Mixed eras";

  const resultArtists = Array.from(
    new Set(
      (relatedArtists.length > 0
        ? [...dna.artists.slice(0, 2), ...relatedArtists.slice(0, 2)]
        : enriched.map((t) => primaryArtistName(t.artist))
      )
        .map((a) => a.trim())
        .filter(Boolean),
    ),
  );
  const artistLabel =
    resultArtists.length > 0
      ? resultArtists.slice(0, 3).join(", ")
      : "Curated lineup";

  const resultGenres = Array.from(
    new Set(
      (dna.genres.length > 0 ? dna.genres : enriched.map((t) => t.genre))
        .map((g) => g.trim())
        .filter(Boolean),
    ),
  );
  const genreLabel =
    resultGenres.length > 0 ? resultGenres.slice(0, 2).join(" · ") : mixFlavor;

  return {
    tracks: enriched,
    note: plan.note,
    stationTitle: plan.stationTitle,
    usedAi: plan.usedAi,
    dnaSummary: {
      ageLabel,
      artistLabel,
      genreLabel,
      soundLabel: plan.soundSignature || dna.soundSignature,
      tempoLabel: tempoRange.label,
    },
  };
}
