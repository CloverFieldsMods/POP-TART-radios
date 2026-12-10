import { sanitizeHostDuo } from "./hosts";
import { sanitizePortableTracks } from "./savedStations";
import { sanitizeStudioSettings } from "./studioSettings";
import type { BanterMode, HostDuo, StudioSettings, Track } from "../types";

export interface SharedStationPayload {
  showName: string;
  banterMode: BanterMode;
  tracks: Track[];
  hosts: HostDuo;
  settings: StudioSettings;
}

interface CompactTrack {
  t: string;
  a: string;
  b?: string;
  y?: string;
  g?: string;
  r?: string | null;
  p?: string | null;
  yt?: string | null;
  rn?: string;
}

interface CompactSharePayload {
  v: 1;
  sn: string;
  bm: BanterMode;
  h: HostDuo;
  s: StudioSettings;
  tr: CompactTrack[];
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(b64u: string): Uint8Array {
  const padded =
    b64u.replace(/-/g, "+").replace(/_/g, "/") +
    "===".slice((b64u.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function compressDeflateRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") return null;
  try {
    const cs = new CompressionStream("deflate-raw");
    const writer = cs.writable.getWriter();
    await writer.write(new Uint8Array(bytes));
    await writer.close();
    const buffer = await new Response(cs.readable).arrayBuffer();
    return new Uint8Array(buffer);
  } catch {
    return null;
  }
}

async function decompressDeflateRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === "undefined") return null;
  try {
    const ds = new DecompressionStream("deflate-raw");
    const writer = ds.writable.getWriter();
    await writer.write(new Uint8Array(bytes));
    await writer.close();
    const buffer = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(buffer);
  } catch {
    return null;
  }
}

export async function encodeSharedStationUrl(
  payload: SharedStationPayload,
): Promise<string> {
  const portable = sanitizePortableTracks(payload.tracks).slice(0, 35);
  const compact: CompactSharePayload = {
    v: 1,
    sn: payload.showName.trim().slice(0, 64) || "POP Studio Live Mix",
    bm: payload.banterMode,
    h: sanitizeHostDuo(payload.hosts),
    s: sanitizeStudioSettings(payload.settings),
    tr: portable.map((track) => ({
      t: track.title,
      a: track.artist,
      ...(track.album ? { b: track.album } : {}),
      ...(track.year ? { y: track.year } : {}),
      ...(track.genre ? { g: track.genre } : {}),
      ...(track.art ? { r: track.art } : {}),
      ...(track.preview ? { p: track.preview } : {}),
      ...(track.youtubeId ? { yt: track.youtubeId } : {}),
      ...(track.requestNote ? { rn: track.requestNote } : {}),
    })),
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(compact));
  const compressed = await compressDeflateRaw(jsonBytes);
  const encoded = compressed
    ? `c1.${bytesToBase64Url(compressed)}`
    : `j1.${bytesToBase64Url(jsonBytes)}`;

  const base =
    typeof window !== "undefined"
      ? `${window.location.origin}${window.location.pathname}`
      : "";
  return `${base}#station=${encoded}`;
}

export async function decodeSharedStationFromHash(
  hashString: string,
): Promise<SharedStationPayload | null> {
  if (!hashString || !hashString.includes("station=")) return null;
  const trimmed = hashString.replace(/^#/, "");
  const params = new URLSearchParams(trimmed);
  const token = params.get("station");
  if (!token) return null;

  try {
    let jsonBytes: Uint8Array | null = null;
    if (token.startsWith("c1.")) {
      const compressedBytes = base64UrlToBytes(token.slice(3));
      jsonBytes = await decompressDeflateRaw(compressedBytes);
    } else if (token.startsWith("j1.")) {
      jsonBytes = base64UrlToBytes(token.slice(3));
    }
    if (!jsonBytes) return null;

    const jsonText = new TextDecoder().decode(jsonBytes);
    const parsed = JSON.parse(jsonText) as Partial<CompactSharePayload>;
    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.tr)) return null;

    const rawTracks = parsed.tr.map((item, idx) => ({
      id: `shared-${idx}-${Date.now()}`,
      title: item?.t ?? "",
      artist: item?.a ?? "",
      album: item?.b ?? "",
      year: item?.y ?? "",
      genre: item?.g ?? "",
      art: item?.r ?? null,
      preview: item?.p ?? null,
      youtubeId: item?.yt ?? null,
      youtubeCandidates: item?.yt ? [item.yt] : undefined,
      requestNote: item?.rn,
    }));

    const tracks = sanitizePortableTracks(rawTracks);
    if (tracks.length === 0) return null;

    const banterMode: BanterMode =
      parsed.bm === "three" || parsed.bm === "chill" ? parsed.bm : "every";

    return {
      showName:
        typeof parsed.sn === "string" && parsed.sn.trim()
          ? parsed.sn.trim().slice(0, 64)
          : "Shared Radio Show",
      banterMode,
      tracks,
      hosts: sanitizeHostDuo(parsed.h),
      settings: sanitizeStudioSettings(parsed.s),
    };
  } catch {
    return null;
  }
}
