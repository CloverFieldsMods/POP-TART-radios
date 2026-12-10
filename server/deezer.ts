export interface DeezerTrackMeta {
  id: number;
  title: string;
  artistId: number;
  artistName: string;
  releaseYear: number | null;
  bpm: number | null;
}

export interface DeezerDiscoveredSeed {
  artist: string;
  title: string;
  source: "anchor-artist" | "related-artist" | "mood-playlist";
  playlistTitle?: string;
}

interface DeezerSearchResponse {
  data?: Array<{
    id?: number;
    title?: string;
    artist?: { id?: number; name?: string };
  }>;
}

interface DeezerTrackDetail {
  id?: number;
  title?: string;
  bpm?: number;
  release_date?: string;
  artist?: { id?: number; name?: string };
}

interface DeezerRelatedArtistsResponse {
  data?: Array<{
    id?: number;
    name?: string;
  }>;
}

interface DeezerTopTracksResponse {
  data?: Array<{
    id?: number;
    title?: string;
    artist?: { id?: number; name?: string };
  }>;
}

interface DeezerPlaylistSearchResponse {
  data?: Array<{
    id?: number;
    title?: string;
    nb_tracks?: number;
  }>;
}

async function fetchDeezerJson<T>(url: string, timeoutMs = 4500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function parseYear(raw?: string): number | null {
  if (!raw) return null;
  const match = raw.match(/\b(19\d{2}|20\d{2})\b/);
  if (!match) return null;
  const yr = Number.parseInt(match[1], 10);
  return Number.isFinite(yr) && yr >= 1940 && yr <= 2030 ? yr : null;
}

function cleanTrackTitleForLookup(title: string): string {
  return title
    .replace(/\s*\((?:feat\.|ft\.|with)\s+[^)]+\)/gi, "")
    .trim();
}

export async function lookupDeezerTrackMeta(
  artist: string,
  title: string,
): Promise<DeezerTrackMeta | null> {
  const cleanTitle = cleanTrackTitleForLookup(title);
  const primaryArtist = artist.split(/,|&|\bfeat\.?\b|\bft\.?\b/i)[0].trim();

  const strictUrl = `https://api.deezer.com/search?q=${encodeURIComponent(
    `artist:"${primaryArtist}" track:"${cleanTitle}"`,
  )}&limit=3`;
  let searchData = await fetchDeezerJson<DeezerSearchResponse>(strictUrl);

  if (!searchData?.data?.length) {
    const looseUrl = `https://api.deezer.com/search?q=${encodeURIComponent(
      `${primaryArtist} ${cleanTitle}`,
    )}&limit=3`;
    searchData = await fetchDeezerJson<DeezerSearchResponse>(looseUrl);
  }

  const hit = searchData?.data?.[0];
  if (!hit?.id) return null;

  const detail = await fetchDeezerJson<DeezerTrackDetail>(
    `https://api.deezer.com/track/${hit.id}`,
  );
  if (!detail?.id) return null;

  const artistId = detail.artist?.id ?? hit.artist?.id ?? 0;
  const artistName = detail.artist?.name ?? hit.artist?.name ?? primaryArtist;
  const bpm =
    typeof detail.bpm === "number" && Number.isFinite(detail.bpm) && detail.bpm > 20
      ? Math.round(detail.bpm)
      : null;

  return {
    id: detail.id,
    title: detail.title ?? title,
    artistId,
    artistName,
    releaseYear: parseYear(detail.release_date),
    bpm,
  };
}

export async function fetchRelatedArtistSeeds(
  artistId: number,
  artistName: string,
  options?: { limitArtists?: number; tracksPerArtist?: number },
): Promise<{
  relatedArtists: string[];
  seeds: DeezerDiscoveredSeed[];
}> {
  if (!artistId) return { relatedArtists: [], seeds: [] };
  const limitArtists = options?.limitArtists ?? 7;
  const tracksPerArtist = options?.tracksPerArtist ?? 3;

  const [anchorTop, relatedResp] = await Promise.all([
    fetchDeezerJson<DeezerTopTracksResponse>(
      `https://api.deezer.com/artist/${artistId}/top?limit=5`,
    ),
    fetchDeezerJson<DeezerRelatedArtistsResponse>(
      `https://api.deezer.com/artist/${artistId}/related?limit=${limitArtists}`,
    ),
  ]);

  const seeds: DeezerDiscoveredSeed[] = [];
  for (const t of anchorTop?.data ?? []) {
    if (t.title) {
      seeds.push({
        artist: t.artist?.name || artistName,
        title: t.title,
        source: "anchor-artist",
      });
    }
  }

  const relatedList = (relatedResp?.data ?? [])
    .filter((a): a is { id: number; name: string } => Boolean(a?.id && a?.name))
    .slice(0, limitArtists);

  const relatedTopBatches = await Promise.all(
    relatedList.map((rel) =>
      fetchDeezerJson<DeezerTopTracksResponse>(
        `https://api.deezer.com/artist/${rel.id}/top?limit=${tracksPerArtist}`,
      ).then((res) => ({ rel, tracks: res?.data ?? [] })),
    ),
  );

  for (const { rel, tracks } of relatedTopBatches) {
    for (const t of tracks) {
      if (t.title) {
        seeds.push({
          artist: t.artist?.name || rel.name,
          title: t.title,
          source: "related-artist",
        });
      }
    }
  }

  return {
    relatedArtists: relatedList.map((r) => r.name),
    seeds,
  };
}

export async function fetchDeezerPlaylistSeeds(
  queries: string[],
  maxPlaylistsTotal = 3,
  tracksPerPlaylist = 14,
): Promise<DeezerDiscoveredSeed[]> {
  const cleanQueries = Array.from(
    new Set(queries.map((q) => q.trim()).filter((q) => q.length >= 2)),
  ).slice(0, 3);
  if (cleanQueries.length === 0) return [];

  const searchResults = await Promise.all(
    cleanQueries.map((q) =>
      fetchDeezerJson<DeezerPlaylistSearchResponse>(
        `https://api.deezer.com/search/playlist?q=${encodeURIComponent(q)}&limit=3`,
      ),
    ),
  );

  const chosenPlaylists: Array<{ id: number; title: string }> = [];
  const seenPlIds = new Set<number>();

  for (const res of searchResults) {
    for (const pl of res?.data ?? []) {
      if (!pl.id || !pl.title || seenPlIds.has(pl.id)) continue;
      if ((pl.nb_tracks ?? 0) < 6) continue;
      seenPlIds.add(pl.id);
      chosenPlaylists.push({ id: pl.id, title: pl.title });
      if (chosenPlaylists.length >= maxPlaylistsTotal) break;
    }
    if (chosenPlaylists.length >= maxPlaylistsTotal) break;
  }

  if (chosenPlaylists.length === 0) return [];

  const trackBatches = await Promise.all(
    chosenPlaylists.map((pl) =>
      fetchDeezerJson<DeezerTopTracksResponse>(
        `https://api.deezer.com/playlist/${pl.id}/tracks?limit=${tracksPerPlaylist}`,
      ).then((res) => ({ plTitle: pl.title, tracks: res?.data ?? [] })),
    ),
  );

  const seeds: DeezerDiscoveredSeed[] = [];
  for (const { plTitle, tracks } of trackBatches) {
    for (const t of tracks) {
      if (t.title && t.artist?.name) {
        seeds.push({
          artist: t.artist.name,
          title: t.title,
          source: "mood-playlist",
          playlistTitle: plTitle,
        });
      }
    }
  }
  return seeds;
}
