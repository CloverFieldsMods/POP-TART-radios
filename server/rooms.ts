import crypto from "node:crypto";
import fs from "node:fs";
import type http from "node:http";
import path from "node:path";
import { WebSocket, WebSocketServer } from "ws";
import { sanitizeHostDuo } from "../src/lib/hosts.ts";
import { sanitizeStudioSettings } from "../src/lib/studioSettings.ts";
import type {
  BanterMode,
  BanterTurn,
  LiveRoomState,
  PlaybackPhase,
  PressingVariant,
  ShareSnapshotPayload,
  Track,
} from "../src/types.ts";

const DATA_DIR = path.resolve(process.cwd(), ".pop-studio-data");
const SNAPSHOTS_FILE = path.join(DATA_DIR, "snapshots.json");
const MAX_SNAPSHOTS = 400;
const ROOM_IDLE_TTL_MS = 6 * 60 * 60 * 1000;

interface StoredSnapshot extends ShareSnapshotPayload {
  id: string;
  createdAt: number;
}

const snapshotStore = new Map<string, StoredSnapshot>();
let snapshotsLoaded = false;

function loadSnapshotsFromDisk(): void {
  if (snapshotsLoaded) return;
  snapshotsLoaded = true;
  try {
    if (!fs.existsSync(SNAPSHOTS_FILE)) return;
    const raw = fs.readFileSync(SNAPSHOTS_FILE, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return;
    for (const item of parsed) {
      if (item && typeof item === "object" && typeof (item as StoredSnapshot).id === "string") {
        snapshotStore.set((item as StoredSnapshot).id, item as StoredSnapshot);
      }
    }
  } catch {
    // Ignore corrupt snapshot cache file on startup
  }
}

function persistSnapshotsToDisk(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const list = Array.from(snapshotStore.values()).slice(-MAX_SNAPSHOTS);
    fs.writeFileSync(SNAPSHOTS_FILE, JSON.stringify(list), "utf8");
  } catch {
    // Ignore disk persistence errors in read-only runtimes
  }
}

function sanitizeTrackList(rawTracks: unknown): Track[] {
  if (!Array.isArray(rawTracks)) return [];
  const clean: Track[] = [];
  for (let i = 0; i < Math.min(rawTracks.length, 50); i++) {
    const t = rawTracks[i] as Partial<Track> | null;
    if (!t || typeof t !== "object") continue;
    const title = typeof t.title === "string" ? t.title.trim().slice(0, 140) : "";
    const artist = typeof t.artist === "string" ? t.artist.trim().slice(0, 140) : "";
    if (!title || !artist) continue;
    const preview =
      typeof t.preview === "string" &&
      !t.preview.startsWith("blob:") &&
      /^https?:\/\//i.test(t.preview)
        ? t.preview
        : null;
    clean.push({
      id:
        typeof t.id === "string" && t.id.trim()
          ? t.id.trim().slice(0, 80)
          : `track-${i}-${Date.now()}`,
      title,
      artist,
      album: typeof t.album === "string" ? t.album.trim().slice(0, 140) : "",
      year: typeof t.year === "string" ? t.year.trim().slice(0, 12) : "",
      genre: typeof t.genre === "string" ? t.genre.trim().slice(0, 60) : "",
      art:
        typeof t.art === "string" && /^https?:\/\//i.test(t.art)
          ? t.art
          : null,
      preview,
      youtubeId: typeof t.youtubeId === "string" ? t.youtubeId.slice(0, 20) : null,
      youtubeCandidates: Array.isArray(t.youtubeCandidates)
        ? t.youtubeCandidates
            .filter((c): c is string => typeof c === "string")
            .slice(0, 6)
        : undefined,
      matched: Boolean(preview || t.youtubeId),
      ...(typeof t.requestNote === "string" && t.requestNote.trim()
        ? { requestNote: t.requestNote.trim().slice(0, 140) }
        : {}),
    });
  }
  return clean;
}

function sanitizeSelectedPressings(
  raw: unknown,
): Record<string, PressingVariant> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: Record<string, PressingVariant> = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 50);
  for (const [trackId, val] of entries) {
    if (!val || typeof val !== "object") continue;
    const v = val as Partial<PressingVariant>;
    if (typeof v.label !== "string" || typeof v.primaryHex !== "string") continue;
    out[trackId.slice(0, 80)] = {
      id: typeof v.id === "string" ? v.id.slice(0, 80) : `sel-${trackId}`,
      label: v.label.slice(0, 80),
      pressingType:
        v.pressingType === "liquid" ||
        v.pressingType === "splatter" ||
        v.pressingType === "color"
          ? v.pressingType
          : null,
      primaryHex: /^#[0-9a-fA-F]{6}$/.test(v.primaryHex) ? v.primaryHex : "#181422",
      secondaryHex:
        typeof v.secondaryHex === "string" ? v.secondaryHex.slice(0, 24) : null,
      format: typeof v.format === "string" ? v.format.slice(0, 80) : "Vinyl LP",
      vaultTag: typeof v.vaultTag === "string" ? v.vaultTag.slice(0, 48) : null,
      artUrl:
        typeof v.artUrl === "string" && /^https?:\/\//i.test(v.artUrl)
          ? v.artUrl
          : null,
      source: typeof v.source === "string" ? v.source.slice(0, 32) : "manual",
    };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function generateShortId(length = 8): string {
  return crypto.randomBytes(Math.ceil(length * 0.75)).toString("base64url").slice(0, length);
}

export function saveSnapshot(payload: Partial<ShareSnapshotPayload>): {
  id: string;
  snapshot: StoredSnapshot;
} {
  loadSnapshotsFromDisk();
  const tracks = sanitizeTrackList(payload.tracks);
  if (tracks.length === 0) {
    throw new Error("At least one shareable track is required to save a snapshot.");
  }

  const id = generateShortId(8);
  const banterMode: BanterMode =
    payload.banterMode === "three" || payload.banterMode === "chill"
      ? payload.banterMode
      : "every";

  const snapshot: StoredSnapshot = {
    id,
    createdAt: Date.now(),
    showName:
      typeof payload.showName === "string" && payload.showName.trim()
        ? payload.showName.trim().slice(0, 64)
        : "POP Studio Live Mix",
    banterMode,
    tracks,
    hosts: sanitizeHostDuo(payload.hosts),
    settings: sanitizeStudioSettings(payload.settings),
    selectedPressings: sanitizeSelectedPressings(payload.selectedPressings),
    ...(typeof payload.jCardNote === "string" && payload.jCardNote.trim()
      ? { jCardNote: payload.jCardNote.trim().slice(0, 120) }
      : {}),
  };

  if (snapshotStore.size >= MAX_SNAPSHOTS) {
    const oldest = snapshotStore.keys().next().value;
    if (oldest) snapshotStore.delete(oldest);
  }
  snapshotStore.set(id, snapshot);
  persistSnapshotsToDisk();
  return { id, snapshot };
}

export function getSnapshot(id: string): StoredSnapshot | null {
  loadSnapshotsFromDisk();
  return snapshotStore.get(id.trim()) ?? null;
}

interface RoomClient {
  ws: WebSocket;
  role: "host" | "listener";
  isAlive: boolean;
}

interface RoomRecord {
  roomId: string;
  hostKey: string;
  state: LiveRoomState;
  clients: Set<RoomClient>;
  lastActivityAt: number;
}

const liveRooms = new Map<string, RoomRecord>();

function sanitizeTurnsList(raw: unknown): BanterTurn[] {
  if (!Array.isArray(raw)) return [];
  const out: BanterTurn[] = [];
  for (const item of raw.slice(0, 12)) {
    if (!item || typeof item !== "object") continue;
    const row = item as Partial<BanterTurn>;
    if (typeof row.host !== "string" || typeof row.text !== "string") continue;
    out.push({
      host: row.host.slice(0, 48),
      slot: row.slot === "B" ? "B" : "A",
      text: row.text.slice(0, 400),
    });
  }
  return out;
}

function sanitizeRoomPhase(raw: unknown): PlaybackPhase {
  if (
    raw === "loading-break" ||
    raw === "playing-break" ||
    raw === "playing-track"
  ) {
    return raw;
  }
  return "idle";
}

function buildSanitizedRoomState(
  roomId: string,
  prev: LiveRoomState | null,
  patch: Partial<LiveRoomState>,
  listenerCount: number,
): LiveRoomState {
  const tracks =
    patch.tracks !== undefined ? sanitizeTrackList(patch.tracks) : prev?.tracks ?? [];
  const rawIdx =
    typeof patch.currentIndex === "number" && Number.isFinite(patch.currentIndex)
      ? Math.floor(patch.currentIndex)
      : prev?.currentIndex ?? 0;
  const clampedIdx =
    tracks.length > 0 ? Math.max(0, Math.min(tracks.length - 1, rawIdx)) : 0;

  return {
    roomId,
    showName:
      typeof patch.showName === "string" && patch.showName.trim()
        ? patch.showName.trim().slice(0, 64)
        : prev?.showName ?? "POP Studio Live",
    banterMode:
      patch.banterMode === "three" || patch.banterMode === "chill" || patch.banterMode === "every"
        ? patch.banterMode
        : prev?.banterMode ?? "every",
    tracks,
    currentIndex: clampedIdx,
    phase: patch.phase !== undefined ? sanitizeRoomPhase(patch.phase) : prev?.phase ?? "idle",
    isPlaying:
      typeof patch.isPlaying === "boolean"
        ? patch.isPlaying
        : prev?.isPlaying ?? false,
    currentTime:
      typeof patch.currentTime === "number" && Number.isFinite(patch.currentTime)
        ? Math.max(0, patch.currentTime)
        : prev?.currentTime ?? 0,
    duration:
      typeof patch.duration === "number" && Number.isFinite(patch.duration)
        ? Math.max(0, patch.duration)
        : prev?.duration ?? 0,
    turns:
      patch.turns !== undefined ? sanitizeTurnsList(patch.turns) : prev?.turns ?? [],
    activeTurnIndex:
      typeof patch.activeTurnIndex === "number" && Number.isFinite(patch.activeTurnIndex)
        ? Math.max(-1, Math.floor(patch.activeTurnIndex))
        : prev?.activeTurnIndex ?? -1,
    hosts:
      patch.hosts !== undefined
        ? sanitizeHostDuo(patch.hosts)
        : prev?.hosts ?? sanitizeHostDuo(undefined),
    settings:
      patch.settings !== undefined
        ? sanitizeStudioSettings(patch.settings)
        : prev?.settings ?? sanitizeStudioSettings({}),
    selectedPressings:
      patch.selectedPressings !== undefined
        ? sanitizeSelectedPressings(patch.selectedPressings)
        : prev?.selectedPressings,
    statusLine:
      typeof patch.statusLine === "string"
        ? patch.statusLine.slice(0, 120)
        : prev?.statusLine,
    listenerCount,
    updatedAt: Date.now(),
  };
}

export function createLiveRoom(
  initialPatch: Partial<LiveRoomState>,
): { roomId: string; hostKey: string; state: LiveRoomState } {
  const roomId = generateShortId(7);
  const hostKey = generateShortId(18);
  const state = buildSanitizedRoomState(roomId, null, initialPatch, 1);

  liveRooms.set(roomId, {
    roomId,
    hostKey,
    state,
    clients: new Set(),
    lastActivityAt: Date.now(),
  });

  return { roomId, hostKey, state };
}

export function getLiveRoomState(roomId: string): LiveRoomState | null {
  const record = liveRooms.get(roomId.trim());
  if (!record) return null;
  return record.state;
}

function broadcastRoomState(record: RoomRecord, excludeSocket?: WebSocket): void {
  const payload = JSON.stringify({
    type: "room:state",
    state: record.state,
  });
  for (const client of record.clients) {
    if (excludeSocket && client.ws === excludeSocket) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

export function attachLiveRoomWebSocketServer(server: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ server, path: "/ws/room" });

  const heartbeatTimer = setInterval(() => {
    const now = Date.now();
    for (const [id, room] of liveRooms.entries()) {
      for (const client of room.clients) {
        if (!client.isAlive) {
          room.clients.delete(client);
          try {
            client.ws.terminate();
          } catch {
            // Ignore
          }
          continue;
        }
        client.isAlive = false;
        try {
          client.ws.ping();
        } catch {
          room.clients.delete(client);
        }
      }
      if (room.clients.size === 0 && now - room.lastActivityAt > ROOM_IDLE_TTL_MS) {
        liveRooms.delete(id);
      }
    }
  }, 25_000);
  heartbeatTimer.unref?.();

  wss.on("close", () => {
    clearInterval(heartbeatTimer);
  });

  wss.on("connection", (ws: WebSocket) => {
    let joinedRoom: RoomRecord | null = null;
    let joinedClient: RoomClient | null = null;

    const handleLeave = () => {
      if (joinedRoom && joinedClient) {
        joinedRoom.clients.delete(joinedClient);
        joinedRoom.state = {
          ...joinedRoom.state,
          listenerCount: Math.max(0, joinedRoom.clients.size),
          updatedAt: Date.now(),
        };
        broadcastRoomState(joinedRoom);
      }
      joinedRoom = null;
      joinedClient = null;
    };

    ws.on("message", (rawData) => {
      let msg: Record<string, unknown> | null = null;
      try {
        const text = typeof rawData === "string" ? rawData : rawData.toString("utf8");
        msg = JSON.parse(text) as Record<string, unknown>;
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== "string") return;

      if (msg.type === "room:join") {
        const roomId = typeof msg.roomId === "string" ? msg.roomId.trim() : "";
        const record = liveRooms.get(roomId);
        if (!record) {
          ws.send(
            JSON.stringify({
              type: "room:error",
              message: "This live listening room has ended or was not found.",
            }),
          );
          return;
        }

        if (joinedRoom) {
          handleLeave();
        }

        const requestedRole = msg.role === "host" ? "host" : "listener";
        const hostKey = typeof msg.hostKey === "string" ? msg.hostKey : "";
        const verifiedRole: "host" | "listener" =
          requestedRole === "host" && hostKey === record.hostKey
            ? "host"
            : "listener";

        const client: RoomClient = {
          ws,
          role: verifiedRole,
          isAlive: true,
        };
        record.clients.add(client);
        record.lastActivityAt = Date.now();
        record.state = {
          ...record.state,
          listenerCount: record.clients.size,
          updatedAt: Date.now(),
        };

        joinedRoom = record;
        joinedClient = client;

        // Send full snapshot directly to joining client and broadcast updated count to peers
        ws.send(JSON.stringify({ type: "room:state", state: record.state }));
        broadcastRoomState(record, ws);
        return;
      }

      if (msg.type === "room:host-update") {
        const roomId = typeof msg.roomId === "string" ? msg.roomId.trim() : "";
        const hostKey = typeof msg.hostKey === "string" ? msg.hostKey : "";
        const record = liveRooms.get(roomId);
        if (!record || hostKey !== record.hostKey) {
          ws.send(
            JSON.stringify({
              type: "room:error",
              message: "Unauthorized host update.",
            }),
          );
          return;
        }
        const patch =
          msg.state && typeof msg.state === "object"
            ? (msg.state as Partial<LiveRoomState>)
            : {};
        record.lastActivityAt = Date.now();
        record.state = buildSanitizedRoomState(
          record.roomId,
          record.state,
          patch,
          Math.max(1, record.clients.size),
        );
        broadcastRoomState(record, ws);
      }
    });

    ws.on("pong", () => {
      if (joinedClient) {
        joinedClient.isAlive = true;
      }
    });

    ws.on("close", handleLeave);
    ws.on("error", handleLeave);
  });

  return wss;
}
