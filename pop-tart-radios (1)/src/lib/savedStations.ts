import { sanitizeHostDuo } from "./hosts";
import { sanitizeStudioSettings } from "./studioSettings";
import type { BanterMode, HostDuo, SavedStation, StudioSettings, Track } from "../types";

export const SAVED_STATIONS_STORAGE_KEY = "pop-studio-saved-stations-v1";
const MAX_SAVED_STATIONS = 24;

function isSafeMediaUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function sanitizePortableTracks(rawTracks: unknown): Track[] {
  if (!Array.isArray(rawTracks)) return [];
  const cleaned: Track[] = [];
  for (let i = 0; i < rawTracks.length && cleaned.length < 50; i++) {
    const item = rawTracks[i];
    if (!item || typeof item !== "object") continue;
    const rec = item as Partial<Track>;
    const title = typeof rec.title === "string" ? rec.title.trim().slice(0, 140) : "";
    const artist = typeof rec.artist === "string" ? rec.artist.trim().slice(0, 140) : "";
    if (!title) continue;

    const preview = isSafeMediaUrl(rec.preview) ? rec.preview : null;
    const art = isSafeMediaUrl(rec.art) ? rec.art : null;
    const youtubeId =
      typeof rec.youtubeId === "string" && /^[A-Za-z0-9_-]{11}$/.test(rec.youtubeId)
        ? rec.youtubeId
        : null;
    const youtubeCandidates = Array.isArray(rec.youtubeCandidates)
      ? rec.youtubeCandidates
          .filter(
            (id): id is string =>
              typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id),
          )
          .slice(0, 5)
      : undefined;

    cleaned.push({
      id:
        typeof rec.id === "string" && rec.id.trim()
          ? rec.id.trim().slice(0, 80)
          : `saved-${i}-${Date.now()}`,
      title,
      artist: artist || "Unknown Artist",
      album: typeof rec.album === "string" ? rec.album.trim().slice(0, 140) : "",
      year: typeof rec.year === "string" ? rec.year.trim().slice(0, 12) : "",
      genre: typeof rec.genre === "string" ? rec.genre.trim().slice(0, 60) : "",
      art,
      preview,
      youtubeId,
      youtubeCandidates,
      matched: Boolean(preview || youtubeId),
      ...(typeof rec.requestNote === "string" && rec.requestNote.trim()
        ? { requestNote: rec.requestNote.trim().slice(0, 140) }
        : {}),
    });
  }
  return cleaned;
}

function sanitizeBanterMode(raw: unknown): BanterMode {
  return raw === "three" || raw === "chill" ? raw : "every";
}

export function loadSavedStations(): SavedStation[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SAVED_STATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const list: SavedStation[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Partial<SavedStation>;
      const tracks = sanitizePortableTracks(rec.tracks);
      if (tracks.length === 0) continue;
      const id =
        typeof rec.id === "string" && rec.id.trim()
          ? rec.id.trim().slice(0, 64)
          : `station-${list.length}-${Date.now()}`;
      const showName =
        typeof rec.showName === "string" && rec.showName.trim()
          ? rec.showName.trim().slice(0, 64)
          : "POP Studio Live Mix";
      const name =
        typeof rec.name === "string" && rec.name.trim()
          ? rec.name.trim().slice(0, 64)
          : showName;
      list.push({
        id,
        name,
        savedAt:
          typeof rec.savedAt === "number" && Number.isFinite(rec.savedAt)
            ? rec.savedAt
            : Date.now(),
        showName,
        banterMode: sanitizeBanterMode(rec.banterMode),
        tracks,
        hosts: sanitizeHostDuo(rec.hosts),
        settings: sanitizeStudioSettings(rec.settings),
      });
    }
    return list.sort((a, b) => b.savedAt - a.savedAt).slice(0, MAX_SAVED_STATIONS);
  } catch {
    return [];
  }
}

export function persistSavedStations(stations: SavedStation[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      SAVED_STATIONS_STORAGE_KEY,
      JSON.stringify(stations.slice(0, MAX_SAVED_STATIONS)),
    );
  } catch {
    // Ignore localStorage quota issues
  }
}

export function createSavedStationEntry(params: {
  name: string;
  showName: string;
  banterMode: BanterMode;
  tracks: Track[];
  hosts: HostDuo;
  settings: StudioSettings;
}): SavedStation | null {
  const portableTracks = sanitizePortableTracks(params.tracks);
  if (portableTracks.length === 0) return null;

  const cleanShowName = params.showName.trim().slice(0, 64) || "POP Studio Live Mix";
  const cleanName = params.name.trim().slice(0, 64) || cleanShowName;

  return {
    id: `station-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    savedAt: Date.now(),
    showName: cleanShowName,
    banterMode: params.banterMode,
    tracks: portableTracks,
    hosts: sanitizeHostDuo(params.hosts),
    settings: sanitizeStudioSettings(params.settings),
  };
}
