import {
  findSpecialPressing,
  type DiscArtMetadata,
  type PressingType,
  type PressingVariant,
} from "./pressingFinder.ts";

export type { DiscArtMetadata, PressingType, PressingVariant };

const discArtCache = new Map<string, DiscArtMetadata>();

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

  const resolved = await findSpecialPressing({ artist, title, album });
  if (discArtCache.size > 150) {
    const oldest = discArtCache.keys().next().value;
    if (oldest) discArtCache.delete(oldest);
  }
  discArtCache.set(cacheKey, resolved);
  return resolved;
}
