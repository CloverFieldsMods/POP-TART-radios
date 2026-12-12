import { sanitizeHostDuo } from "./hosts";
import type {
  BanterLength,
  BanterTurn,
  BreakKind,
  BreakResponse,
  BreakSource,
  ClockWeatherContext,
  HostDuo,
  HostFormat,
  HostPersona,
  LiveRoomState,
  PlaylistResponse,
  ShareSnapshotPayload,
  Track,
  TransitionBridgeContext,
} from "../types";

function sanitizeApiBase(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const isLocal =
      parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    if (parsed.protocol === "https:" || (parsed.protocol === "http:" && isLocal)) {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

export function getApiBaseUrl(): string | null {
  const env = import.meta.env as { VITE_POP_STUDIO_API_URL?: string };
  return sanitizeApiBase(env.VITE_POP_STUDIO_API_URL);
}

export function isNativeApp(): boolean {
  return false;
}

export function hasBackendApi(): boolean {
  return true;
}

export function apiUrl(routePath: string): string {
  const base = getApiBaseUrl();
  if (!base) return routePath;
  return `${base}${routePath.startsWith("/") ? routePath : `/${routePath}`}`;
}

export function resolveExportFetchUrl(rawUrl: string): string {
  if (
    rawUrl.startsWith("blob:") ||
    rawUrl.startsWith("data:") ||
    rawUrl.startsWith("/")
  ) {
    return rawUrl;
  }
  if (hasBackendApi()) {
    return apiUrl(`/api/audio-proxy?url=${encodeURIComponent(rawUrl)}`);
  }
  return rawUrl;
}

interface ITunesSearchItem {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  releaseDate?: string;
  primaryGenreName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
}

function upgradeArtworkUrl(url?: string): string | null {
  if (!url) return null;
  return url.replace(/\/\d+x\d+bb\./i, "/600x600bb.");
}

function parseSongLine(rawLine: string): {
  artist: string;
  title: string;
  query: string;
} {
  let cleaned = rawLine
    .trim()
    .replace(/^[•*▪▸►]+\s*/, "")
    .replace(/^(?:\[\d{1,3}\]|\d{1,3}[.)])\s+/, "")
    .trim();

  const dashMatch = cleaned.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (dashMatch) {
    const artist = dashMatch[1].replace(/^["']+|["']+$/g, "").trim();
    const title = dashMatch[2].replace(/^["']+|["']+$/g, "").trim();
    return { artist, title, query: `${artist} ${title}`.trim() };
  }

  const byMatch = cleaned.match(/^(.+?)\s+by\s+(.+)$/i);
  if (byMatch) {
    const title = byMatch[1].replace(/^["']+|["']+$/g, "").trim();
    const artist = byMatch[2].replace(/^["']+|["']+$/g, "").trim();
    return { artist, title, query: `${artist} ${title}`.trim() };
  }

  return {
    artist: "",
    title: cleaned,
    query: cleaned,
  };
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function scoreMatch(item: ITunesSearchItem, artist: string, title: string, query: string): number {
  const iTitle = normalizeText(item.trackName || "");
  const iArtist = normalizeText(item.artistName || "");
  const tTitle = normalizeText(title || query);
  const tArtist = normalizeText(artist);

  let score = item.previewUrl ? 3 : 0;
  if (tTitle && iTitle === tTitle) score += 12;
  else if (tTitle && (iTitle.includes(tTitle) || tTitle.includes(iTitle))) score += 7;

  if (tArtist && iArtist === tArtist) score += 12;
  else if (tArtist && (iArtist.includes(tArtist) || tArtist.includes(iArtist))) score += 7;

  const combined = `${iArtist} ${iTitle}`;
  for (const token of normalizeText(query).split(" ")) {
    if (token.length >= 2 && combined.includes(token)) score += 1.5;
  }
  return score;
}

async function queryItunesDirect(
  term: string,
  limit = 6,
  signal?: AbortSignal,
): Promise<ITunesSearchItem[]> {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
    term,
  )}&entity=song&media=music&limit=${Math.max(1, Math.min(25, limit))}&country=US`;
  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const data = (await res.json()) as { results?: ITunesSearchItem[] };
  return Array.isArray(data.results) ? data.results : [];
}

function mapItunesToTrack(
  item: ITunesSearchItem,
  idx: number,
  prefix = "itunes",
): Track {
  return {
    id: item.trackId
      ? `${prefix}-${item.trackId}-${idx}`
      : `${prefix}-${Date.now()}-${idx}`,
    title: item.trackName || "Untitled Track",
    artist: item.artistName || "Unknown Artist",
    album: item.collectionName || "Single",
    year: item.releaseDate ? item.releaseDate.slice(0, 4) : "",
    genre: item.primaryGenreName || "",
    art: upgradeArtworkUrl(item.artworkUrl100),
    preview: item.previewUrl ?? null,
    matched: true,
  };
}

export async function searchSongsSmart(
  query: string,
  limit = 6,
  signal?: AbortSignal,
): Promise<Track[]> {
  const trimmed = query.trim().slice(0, 140);
  if (!trimmed) return [];

  if (hasBackendApi()) {
    try {
      const res = await fetch(apiUrl("/api/search-songs"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: trimmed, limit }),
        signal,
      });
      if (res.ok) {
        const data = (await res.json()) as { tracks?: Track[] };
        if (Array.isArray(data.tracks)) return data.tracks;
      }
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") throw err;
    }
  }

  const results = await queryItunesDirect(trimmed, limit, signal);
  return results.map((item, idx) => mapItunesToTrack(item, idx, "search"));
}

async function resolveLineDirect(rawLine: string, idx: number): Promise<Track> {
  const parsed = parseSongLine(rawLine);
  try {
    const candidates = await queryItunesDirect(parsed.query, 8);
    if (candidates.length > 0) {
      const sorted = [...candidates].sort(
        (a, b) =>
          scoreMatch(b, parsed.artist, parsed.title, parsed.query) -
          scoreMatch(a, parsed.artist, parsed.title, parsed.query),
      );
      const best = sorted[0];
      if (best) {
        return mapItunesToTrack(best, idx, "track");
      }
    }
  } catch {
    // Fall back to parsed placeholder
  }
  return {
    id: `unmatched-${Date.now()}-${idx}`,
    title: parsed.title || rawLine.trim(),
    artist: parsed.artist || "Unknown Artist",
    album: "",
    year: "",
    genre: "",
    art: null,
    preview: null,
    matched: false,
  };
}

export async function lookupPlaylistSmart(
  text: string,
): Promise<PlaylistResponse> {
  if (hasBackendApi()) {
    try {
      const res = await fetch(apiUrl("/api/playlist"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = (await res.json()) as PlaylistResponse & { error?: string };
      if (res.ok && Array.isArray(data.tracks)) {
        return data;
      }
      if (!isNativeApp()) {
        throw new Error(data.error || "Could not load playlist.");
      }
    } catch (err) {
      if (!isNativeApp()) throw err;
    }
  }

  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 50);

  if (lines.length === 0) {
    throw new Error("Please enter at least one song or paste a playlist link.");
  }

  if (
    lines.length === 1 &&
    /^https?:\/\/open\.spotify\.com\//i.test(lines[0]) &&
    !getApiBaseUrl()
  ) {
    throw new Error(
      "Spotify link scraping needs a hosted POP Studio API URL. Paste song titles ('Artist - Title') or drop local audio files on device!",
    );
  }

  const rawTracks = await Promise.all(
    lines.map((line, idx) => resolveLineDirect(line, idx)),
  );
  const firstMatched = rawTracks.find((t) => t.matched);
  const name = firstMatched?.genre
    ? `${firstMatched.genre} Broadcast`
    : "POP Studio";

  return {
    name,
    tracks: rawTracks,
  };
}

async function fetchWikiSnippetDirect(track: Track | null): Promise<{
  fact: string;
  source: BreakSource;
} | null> {
  if (!track || !track.title) return null;
  try {
    const query =
      track.artist && track.artist !== "Unknown Artist"
        ? `${track.title} ${track.artist} song`
        : `${track.title} song`;
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query,
    )}&srlimit=1&format=json&origin=*`;
    const searchRes = await fetch(searchUrl, {
      signal: AbortSignal.timeout(2500),
    });
    if (!searchRes.ok) return null;
    const searchJson = (await searchRes.json()) as {
      query?: { search?: Array<{ title?: string }> };
    };
    const pageTitle = searchJson.query?.search?.[0]?.title;
    if (!pageTitle) return null;

    const sumRes = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
        pageTitle,
      )}?origin=*`,
      { signal: AbortSignal.timeout(2500) },
    );
    if (!sumRes.ok) return null;
    const sumJson = (await sumRes.json()) as {
      title?: string;
      extract?: string;
      content_urls?: { desktop?: { page?: string } };
    };
    const extract = sumJson.extract?.trim();
    if (!extract) return null;
    const firstTwoSentences = extract
      .split(/(?<=[.!?])\s+/)
      .slice(0, 2)
      .join(" ")
      .slice(0, 240);
    return {
      fact: firstTwoSentences,
      source: {
        title: sumJson.title || pageTitle,
        url:
          sumJson.content_urls?.desktop?.page ||
          `https://en.wikipedia.org/wiki/${encodeURIComponent(pageTitle)}`,
      },
    };
  } catch {
    return null;
  }
}

function pickFreshClientEntry<T>(
  options: T[],
  getLeadText: (item: T) => string,
  recentBreaks: string[],
): T {
  const recentLower = recentBreaks.join(" ").toLowerCase();
  const filtered = options.filter((opt) => {
    const snippet = getLeadText(opt).toLowerCase().slice(0, 18);
    return !snippet || !recentLower.includes(snippet);
  });
  const pool = filtered.length > 0 ? filtered : options;
  return pool[Math.floor(Math.random() * pool.length)];
}

function buildDirectDeviceBreak(
  params: {
    prev: Track | null;
    next: Track | null;
    upcomingTrack?: Track | null;
    recentBreaks?: string[];
    deepDive?: boolean;
    kind?: BreakKind;
    showName?: string;
    trackCount?: number;
    trackIndex?: number;
    hosts?: HostDuo;
    hostFormat?: HostFormat;
    banterLength?: BanterLength;
    customVibe?: string;
    stationFrequency?: string;
    stationTagline?: string;
    bridgeContext?: TransitionBridgeContext | null;
  },
  wikiFact: { fact: string; source: BreakSource } | null,
): BreakResponse {
  const hosts = sanitizeHostDuo(params.hosts);
  const hostA = hosts[0];
  const hostB = hosts[1];
  const solo = params.hostFormat === "solo";
  const kind: BreakKind =
    params.kind ?? (params.next === null ? "outro" : params.prev === null ? "intro" : "break");
  const station = params.showName?.trim() || "POP Studio";
  const freq = params.stationFrequency?.trim() || "98.4 FM";
  const tagline = params.stationTagline?.trim() || "";
  const recent = params.recentBreaks ?? [];
  const lastWords = (recent[recent.length - 1] ?? "").trim().split(/\s+/).filter(Boolean).length;
  const r = Math.random();
  const pacing: "short" | "medium" | "long" =
    params.banterLength === "short"
      ? "short"
      : params.banterLength === "deep" || params.deepDive
        ? "long"
        : lastWords >= 60
          ? r < 0.65
            ? "short"
            : "medium"
          : lastWords > 0 && lastWords <= 36
            ? r < 0.5
              ? "long"
              : "medium"
            : r < 0.35
              ? "short"
              : r < 0.68
                ? "medium"
                : "long";

  const turns: BanterTurn[] = [];

  if (kind === "outro") {
    turns.push({
      host: hostA.name,
      slot: "A",
      text: `That closes out ${params.prev?.title ? `${params.prev.artist}'s "${params.prev.title}" and ` : ""}tonight's crate on ${station} (${freq}).`,
    });
    if (!solo) {
      turns.push({
        host: hostB.name,
        slot: "B",
        text: `Thanks for hanging with us in the booth.${tagline ? ` ${tagline}.` : ""} Catch you next spin.`,
      });
    }
  } else if (kind === "intro" && params.next) {
    const t = params.next;
    const yearNote = t.year ? ` back from ${t.year}` : "";
    turns.push({
      host: hostA.name,
      slot: "A",
      text: `Welcome to ${station} on ${freq}! I'm ${hostA.name}${solo ? "" : `, here with ${hostB.name}`}, opening tonight's ${params.trackCount || "fresh"}-record stack with ${t.artist}'s "${t.title}"${yearNote}.`,
    });
    if (!solo && pacing !== "short") {
      turns.push({
        host: hostB.name,
        slot: "B",
        text: wikiFact
          ? `Love starting here — ${wikiFact.fact}`
          : `Honestly I've had "${t.title}" stuck in my head since breakfast—let's kick the night off right.`,
      });
    }
  } else if (params.next) {
    const prev = params.prev;
    const next = params.next;

    if (params.bridgeContext) {
      const bc = params.bridgeContext;
      if (solo) {
        turns.push({
          host: hostA.name,
          slot: "A",
          text: `Listener-paired transition right here on ${station}: stepping cleanly from "${bc.fromTitle}" by ${bc.fromArtist} into "${bc.toTitle}" by ${bc.toArtist}.`,
        });
      } else {
        turns.push({
          host: hostA.name,
          slot: "A",
          text: `Love this intentional pairing straight out of the crate—going from ${bc.fromArtist}'s "${bc.fromTitle}" right into "${bc.toTitle}".`,
        });
        turns.push({
          host: hostB.name,
          slot: "B",
          text: wikiFact
            ? `Wait till you hear the handoff into ${bc.toArtist}. ${wikiFact.fact}`
            : `Look at how the mood shifts cleanly from "${bc.fromTitle}" into ${bc.toArtist}'s groove—rolling "${bc.toTitle}" next.`,
        });
      }
    } else if (solo) {
      const soloOptions: Array<Array<{ text: string }>> =
        pacing === "short"
          ? [
              [{ text: `${prev ? `From "${prev.title}" into ` : ""}"${next.title}" by ${next.artist}${next.year ? ` (${next.year})` : ""}.` }],
              [{ text: `Quick switch-up on ${station}: ${next.artist} with "${next.title}".` }],
            ]
          : [
              [
                { text: prev ? `Leaving "${prev.title}" behind—funny how much room ${prev.artist} leaves before the final hook.` : `Next record up on ${station}.` },
                { text: wikiFact ? `Fun backstory on ${next.artist}'s "${next.title}": ${wikiFact.fact}` : `Answering it with "${next.title}" by ${next.artist}${next.album ? ` off "${next.album}"` : ""}.` },
              ],
              [
                { text: prev ? `Always catch something new in "${prev.title}" when it plays loud.` : `Keeping the late-night stack moving.` },
                { text: `${next.artist}'s "${next.title}"${next.year ? ` out of ${next.year}` : ""} is up right now.` },
              ],
            ];
      const chosen = pickFreshClientEntry(soloOptions, (o) => o[0]?.text ?? "", recent);
      for (const item of chosen) {
        turns.push({ host: hostA.name, slot: "A", text: item.text });
      }
    } else if (pacing === "short") {
      const shortOptions: Array<Array<{ slot: "A" | "B"; text: string }>> = [
        [
          { slot: "B", text: prev ? `Tough act to follow after "${prev.title}".` : `Cueing up our next record.` },
          { slot: "A", text: `Good thing "${next.title}" by ${next.artist} is ready right behind it.` },
        ],
        [
          { slot: "A", text: prev ? `Clean contrast out of ${prev.artist}.` : `Setting the next mood on ${station}.` },
          { slot: "B", text: `Rolling "${next.title}" from ${next.artist}${next.year ? ` (${next.year})` : ""}.` },
        ],
        [
          { slot: "B", text: `Drive-with-the-windows-down energy next with "${next.title}".` },
          { slot: "A", text: `All yours, ${next.artist}.` },
        ],
      ];
      const chosen = pickFreshClientEntry(shortOptions, (o) => o[0]?.text ?? "", recent);
      for (const line of chosen) {
        turns.push({ host: line.slot === "A" ? hostA.name : hostB.name, slot: line.slot, text: line.text });
      }
    } else {
      const richOptions: Array<Array<{ slot: "A" | "B"; text: string }>> = [
        [
          { slot: "A", text: prev ? `Notice how "${prev.title}" clears out the whole arrangement right before the last chorus?` : `Checking the next sleeve in our crate.` },
          { slot: "B", text: wikiFact ? `Yes—and here's a cool note on "${next.title}": ${wikiFact.fact}` : `Pairing that with "${next.title}" by ${next.artist}${next.album ? ` off "${next.album}"` : ""} changes the whole room temperature.` },
          ...(pacing === "long"
            ? [{ slot: "A" as const, text: params.upcomingTrack ? `Stay tuned too—"${params.upcomingTrack.title}" by ${params.upcomingTrack.artist} is waiting right after.` : `Listen for how fast that rhythm locks in on "${next.title}".` }]
            : []),
        ],
        [
          { slot: "B", text: prev ? `Unpopular booth opinion: the outro of "${prev.title}" beats the main hook.` : `Taking a quick breather between sides.` },
          { slot: "A", text: `Bold take! Wait till you hear how ${next.artist}'s "${next.title}"${next.year ? ` (${next.year})` : ""} answers it.` },
          ...(pacing === "long"
            ? [{ slot: "B" as const, text: wikiFact ? wikiFact.fact : `Honestly, sequencing those back to back is the easiest win all night.` }]
            : []),
        ],
        [
          { slot: "A", text: prev ? `I used to mishear the second verse of "${prev.title}" completely until last year.` : `Pulling a favorite out of the stack.` },
          { slot: "B", text: `Haha, let's rescue you quickly with ${next.artist} and "${next.title}".` },
          ...(pacing === "long"
            ? [{ slot: "A" as const, text: wikiFact ? wikiFact.fact : `Put this one loud—"${next.title}" deserves full speakers.` }]
            : []),
        ],
      ];
      const chosen = pickFreshClientEntry(richOptions, (o) => o[0]?.text ?? "", recent);
      for (const line of chosen) {
        turns.push({ host: line.slot === "A" ? hostA.name : hostB.name, slot: line.slot, text: line.text });
      }
    }
  }

  return {
    turns,
    audio: null,
    mimeType: null,
    kind,
    deepDive: Boolean(params.deepDive),
    sources: wikiFact ? [wikiFact.source] : [],
  };
}

export async function generateBreakSmart(payload: {
  prev: Track | null;
  next: Track | null;
  upcomingTrack?: Track | null;
  recentBreaks?: string[];
  deepDive?: boolean;
  kind?: BreakKind;
  showName?: string;
  trackCount?: number;
  trackIndex?: number;
  hosts: HostDuo;
  hostFormat: HostFormat;
  banterLength: BanterLength;
  customVibe?: string;
  stationFrequency?: string;
  stationTagline?: string;
  nonce?: string;
  broadcastSeed?: string;
  earlierTracks?: Array<{ title: string; artist: string }>;
  bridgeContext?: TransitionBridgeContext | null;
  callInNote?: { callerName: string; transcript: string } | null;
  clockContext?: ClockWeatherContext | null;
  isStationId?: boolean;
}): Promise<BreakResponse | null> {
  if (hasBackendApi()) {
    try {
      const response = await fetch(apiUrl("/api/break"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as BreakResponse & { error?: string };
      if (response.ok && Array.isArray(data.turns) && data.turns.length > 0) {
        return data;
      }
      return null;
    } catch {
      return null;
    }
  }

  const focusTrack = payload.kind === "outro" ? payload.prev : payload.next;
  const wikiFact = await fetchWikiSnippetDirect(focusTrack);
  return buildDirectDeviceBreak(payload, wikiFact);
}

export async function transcribeCallInSmart(
  audioBase64: string,
  mimeType: string,
): Promise<{ transcript: string; error?: string }> {
  if (!hasBackendApi()) {
    return { transcript: "" };
  }
  try {
    const res = await fetch(apiUrl("/api/transcribe-callin"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ audioBase64, mimeType }),
    });
    if (!res.ok) {
      return { transcript: "" };
    }
    const data = (await res.json()) as { transcript?: string; error?: string };
    return {
      transcript: typeof data.transcript === "string" ? data.transcript : "",
      ...(data.error ? { error: data.error } : {}),
    };
  } catch {
    return { transcript: "" };
  }
}

export async function createStationSnapshotSmart(
  payload: ShareSnapshotPayload,
): Promise<{ id: string } | null> {
  if (!hasBackendApi()) return null;
  try {
    const res = await fetch(apiUrl("/api/snapshots"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: string };
    return typeof data.id === "string" && data.id ? { id: data.id } : null;
  } catch {
    return null;
  }
}

export async function fetchStationSnapshotSmart(
  id: string,
): Promise<ShareSnapshotPayload | null> {
  if (!hasBackendApi() || !id.trim()) return null;
  try {
    const res = await fetch(apiUrl(`/api/snapshots/${encodeURIComponent(id.trim())}`));
    if (!res.ok) return null;
    return (await res.json()) as ShareSnapshotPayload;
  } catch {
    return null;
  }
}

export async function createLiveRoomSmart(
  initialState: Omit<LiveRoomState, "roomId" | "listenerCount" | "updatedAt">,
): Promise<{ roomId: string; hostKey: string; state: LiveRoomState } | null> {
  if (!hasBackendApi()) return null;
  try {
    const res = await fetch(apiUrl("/api/rooms"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(initialState),
    });
    if (!res.ok) return null;
    return (await res.json()) as {
      roomId: string;
      hostKey: string;
      state: LiveRoomState;
    };
  } catch {
    return null;
  }
}

export async function fetchLiveRoomSmart(
  roomId: string,
): Promise<LiveRoomState | null> {
  if (!hasBackendApi() || !roomId.trim()) return null;
  try {
    const res = await fetch(apiUrl(`/api/rooms/${encodeURIComponent(roomId.trim())}`));
    if (!res.ok) return null;
    return (await res.json()) as LiveRoomState;
  } catch {
    return null;
  }
}

export function resolveWebSocketUrl(wsPath = "/ws/room"): string {
  const configured = getApiBaseUrl();
  if (configured) {
    const url = new URL(configured);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.pathname = wsPath;
    url.search = "";
    return url.toString();
  }
  const loc = window.location;
  const proto = loc.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${loc.host}${wsPath}`;
}

export async function lookupYoutubeMatchSmart(
  title: string,
  artist: string,
  options?: { excludeIds?: string[]; fallback?: boolean },
): Promise<{ videoId?: string | null; candidates?: string[] } | null> {
  if (!hasBackendApi()) return null;
  try {
    const res = await fetch(apiUrl("/api/youtube-match"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        artist,
        ...(options?.excludeIds?.length ? { excludeIds: options.excludeIds } : {}),
        ...(options?.fallback ? { fallback: true } : {}),
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        videoId?: string | null;
        candidates?: string[];
      };
      if (data?.videoId) return data;
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchAutoDjSmart(payload: {
  recentTracks: Array<{
    title: string;
    artist: string;
    genre?: string;
    year?: string;
  }>;
  stationName?: string;
  customVibe?: string;
  count?: number;
}): Promise<Track[]> {
  if (!hasBackendApi()) return [];
  try {
    const res = await fetch(apiUrl("/api/autodj"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const data = (await res.json()) as { tracks?: Track[] };
      if (Array.isArray(data.tracks) && data.tracks.length > 0) {
        return data.tracks;
      }
    }
    return [];
  } catch {
    return [];
  }
}

export async function curateOrbSmart(payload: {
  favoriteSongs: string[];
  mood: string;
  mixFlavor?: string;
  tempoEnergy?: string;
  artistDiscovery?: string;
  count: number;
  stationName?: string;
  excludeTitles?: string[];
  matchPillars?: Array<"age" | "artist" | "genre" | "sound" | "tempo">;
}): Promise<{
  tracks: Track[];
  note: string;
  stationTitle: string;
  dnaSummary?: {
    ageLabel: string;
    artistLabel: string;
    genreLabel: string;
    soundLabel: string;
    tempoLabel?: string;
  };
  error?: string;
}> {
  if (hasBackendApi()) {
    try {
      const response = await fetch(apiUrl("/api/orb-curate"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as {
        tracks?: Track[];
        note?: string;
        stationTitle?: string;
        dnaSummary?: {
          ageLabel: string;
          artistLabel: string;
          genreLabel: string;
          soundLabel: string;
          tempoLabel?: string;
        };
        error?: string;
      };
      if (response.ok && Array.isArray(data.tracks) && data.tracks.length > 0) {
        return {
          tracks: data.tracks,
          note: data.note || `Curated ${data.tracks.length} tracks around your picks.`,
          stationTitle: data.stationTitle || "Aurora Crate",
          dnaSummary: data.dnaSummary,
        };
      }
      if (!isNativeApp()) {
        throw new Error(
          data.error ||
            "No matching playable tracks turned up for that combo. Try adjusting your scene or direction.",
        );
      }
    } catch (err) {
      if (!isNativeApp()) throw err;
    }
  }

  const excluded = new Set(
    (payload.excludeTitles ?? []).map((s) => s.toLowerCase()),
  );
  const picked: Track[] = [];
  const seen = new Set<string>();

  for (const fav of payload.favoriteSongs) {
    const resolved = await resolveLineDirect(fav, picked.length);
    const key = `${resolved.title.toLowerCase()}::${resolved.artist.toLowerCase()}`;
    if (resolved.matched && !seen.has(key)) {
      seen.add(key);
      picked.push(resolved);
    }
  }

  const discoveryQueries = [
    ...payload.favoriteSongs.map((s) => parseSongLine(s).artist).filter(Boolean),
    `${payload.mood} ${payload.mixFlavor || ""}`.trim(),
    payload.mixFlavor || "indie pop classics",
  ].filter(Boolean);

  for (const q of discoveryQueries) {
    if (picked.length >= payload.count) break;
    const results = await queryItunesDirect(q, 10);
    for (const item of results) {
      const track = mapItunesToTrack(item, picked.length, "orb");
      const key = `${track.title.toLowerCase()}::${track.artist.toLowerCase()}`;
      const labelKey = `${track.artist} - ${track.title}`.toLowerCase();
      if (!track.preview || seen.has(key) || excluded.has(labelKey)) continue;
      seen.add(key);
      picked.push(track);
      if (picked.length >= payload.count) break;
    }
  }

  if (picked.length === 0) {
    throw new Error(
      "No matching playable tracks turned up for that combo. Try adjusting your scene or direction.",
    );
  }

  const slice = picked.slice(0, payload.count);

  return {
    tracks: slice,
    note: `Curated ${slice.length} playable tracks for your ${payload.mood || "custom"} mood.`,
    stationTitle: `${payload.mood || "Aurora"} Radio`,
  };
}

export async function previewHostVoiceSmart(
  host: HostPersona,
  stationName: string,
): Promise<{ audio: string | null; mimeType: string | null }> {
  if (!hasBackendApi()) {
    return { audio: null, mimeType: null };
  }
  const response = await fetch(apiUrl("/api/voice-preview"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      host,
      stationName: stationName.trim() || "POP Studio",
    }),
  });
  if (!response.ok) {
    return { audio: null, mimeType: null };
  }
  const data = (await response.json()) as {
    audio?: string | null;
    mimeType?: string | null;
  };
  return {
    audio: data.audio ?? null,
    mimeType: data.mimeType ?? null,
  };
}

export async function lookupDiscArtSmart(params: {
  artist: string;
  title: string;
  album: string;
}): Promise<unknown | null> {
  if (!hasBackendApi()) return null;
  try {
    const qs = new URLSearchParams(params);
    const res = await fetch(apiUrl(`/api/disc-art?${qs.toString()}`));
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function fetchDesktopDownloadInfo(): Promise<{
  available?: boolean;
  url?: string;
  filename?: string;
  sizeBytes?: number;
} | null> {
  if (isNativeApp()) return null;
  try {
    const res = await fetch(apiUrl("/api/desktop-download"));
    if (!res.ok) return null;
    return (await res.json()) as {
      available?: boolean;
      url?: string;
      filename?: string;
      sizeBytes?: number;
    };
  } catch {
    return null;
  }
}
