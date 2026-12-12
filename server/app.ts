import { GoogleGenAI } from "@google/genai";
import express from "express";
import type { Express, Request, Response } from "express";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fetchAllowlistedPreviewAudio } from "./audioProxy.ts";
import { lookupDiscArtMetadata } from "./discogs.ts";
import { lookupPlaylist, lookupTrack, searchTracksCatalog } from "./itunes.ts";
import { generateAutoDjTrackQueries, generateBanterScript } from "./llm.ts";
import { curateOrbCrate } from "./orbCurate.ts";
import {
  attachLiveRoomWebSocketServer,
  createLiveRoom,
  getLiveRoomState,
  getSnapshot,
  saveSnapshot,
} from "./rooms.ts";
import { synthesizeBanterAudio } from "./tts.ts";
import { enrichTracksWithYoutube, lookupYoutubeMatch } from "./youtube.ts";
import { sanitizeHostDuo } from "../src/lib/hosts.ts";
import type {
  BanterLength,
  BreakKind,
  BreakResponse,
  ClockWeatherContext,
  HostDuo,
  HostFormat,
  HostPersona,
  LiveRoomState,
  ShareSnapshotPayload,
  Track,
  TransitionBridgeContext,
} from "../src/types.ts";

export interface PopStudioServerOptions {
  port?: number;
  host?: string;
  distDir: string;
  enableViteDev?: boolean;
}

export interface PopStudioServerHandle {
  app: Express;
  server: http.Server;
  port: number;
  close: () => Promise<void>;
}

function getSafeRemoteApiBase(): string | null {
  const raw = process.env.POP_STUDIO_API_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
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

const DEFAULT_WINDOWS_EXE_URL =
  "https://github.com/CloverFieldsMods/POP-Studio-EXE/releases/download/POP/POP.Studio.exe";

function getSafeWindowsExeUrl(): string {
  const raw =
    process.env.WINDOWS_EXE_URL?.trim() ||
    process.env.VITE_WINDOWS_EXE_URL?.trim() ||
    DEFAULT_WINDOWS_EXE_URL;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return DEFAULT_WINDOWS_EXE_URL;
  } catch {
    return DEFAULT_WINDOWS_EXE_URL;
  }
}

function findReleaseExe(releaseDir: string): {
  filename: string;
  fullPath: string;
  sizeBytes: number;
} | null {
  if (!fs.existsSync(releaseDir)) return null;
  let entries: string[];
  try {
    entries = fs.readdirSync(releaseDir);
  } catch {
    return null;
  }
  const exeFiles = entries.filter((name) => /^[A-Za-z0-9._-]+\.exe$/i.test(name));
  if (exeFiles.length === 0) return null;

  exeFiles.sort((a, b) => {
    const rank = (name: string) =>
      /setup\.exe$/i.test(name) ? 0 : /portable\.exe$/i.test(name) ? 1 : 2;
    return rank(a) - rank(b) || a.localeCompare(b);
  });

  const chosen = exeFiles[0];
  const fullPath = path.join(releaseDir, chosen);
  try {
    const stat = fs.statSync(fullPath);
    if (!stat.isFile()) return null;
    return { filename: chosen, fullPath, sizeBytes: stat.size };
  } catch {
    return null;
  }
}

async function proxyJsonPost(
  remoteOrigin: string,
  routePath: string,
  body: unknown,
): Promise<{ status: number; data: unknown }> {
  const res = await fetch(`${remoteOrigin}${routePath}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  return { status: res.status, data };
}

export async function createPopStudioServer(
  options: PopStudioServerOptions,
): Promise<PopStudioServerHandle> {
  const {
    port = 3000,
    host = "0.0.0.0",
    distDir,
    enableViteDev = false,
  } = options;

  const breakCache = new Map<string, BreakResponse>();
  const app = express();
  app.use(express.json({ limit: "10mb" }));

  // Allow Capacitor Android WebView (https://localhost / capacitor://localhost)
  // and web embeds to talk to a hosted POP Studio API backend.
  app.use("/api", (req: Request, res: Response, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
    } else {
      res.setHeader("Access-Control-Allow-Origin", "*");
    }
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });

  app.post("/api/playlist", async (req: Request, res: Response) => {
    try {
      const body = req.body as { text?: unknown };
      const text = typeof body?.text === "string" ? body.text : "";

      if (!text.trim()) {
        res.status(400).json({ error: "Please provide at least one song." });
        return;
      }

      const remoteOrigin = getSafeRemoteApiBase();
      if (remoteOrigin && !process.env.GEMINI_API_KEY) {
        const proxied = await proxyJsonPost(remoteOrigin, "/api/playlist", { text });
        res.status(proxied.status).json(proxied.data);
        return;
      }

      const playlist = await lookupPlaylist(text);
      res.json(playlist);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to look up playlist.";
      res.status(500).json({ error: message });
    }
  });

  app.post("/api/youtube-match", async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        title?: unknown;
        artist?: unknown;
        excludeIds?: unknown;
        fallback?: unknown;
      };
      const title = typeof body?.title === "string" ? body.title.trim().slice(0, 140) : "";
      const artist = typeof body?.artist === "string" ? body.artist.trim().slice(0, 140) : "";
      const excludeIds = Array.isArray(body?.excludeIds)
        ? body.excludeIds
            .filter((id): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id))
            .slice(0, 24)
        : undefined;
      const fallback = Boolean(body?.fallback);

      if (!title && !artist) {
        res.status(400).json({ error: "Track title or artist is required." });
        return;
      }

      const remoteOrigin = getSafeRemoteApiBase();
      if (remoteOrigin && !process.env.GEMINI_API_KEY) {
        const proxied = await proxyJsonPost(remoteOrigin, "/api/youtube-match", {
          title,
          artist,
          excludeIds,
          fallback,
        });
        res.status(proxied.status).json(proxied.data);
        return;
      }

      const result = await lookupYoutubeMatch(title, artist, {
        excludeIds,
        fallback,
      });
      res.json(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to match YouTube track.";
      res.status(500).json({ error: message });
    }
  });

  app.post("/api/search-songs", async (req: Request, res: Response) => {
    try {
      const body = req.body as { query?: unknown; limit?: unknown };
      const query =
        typeof body?.query === "string" ? body.query.trim().slice(0, 140) : "";
      const limit =
        typeof body?.limit === "number" && Number.isFinite(body.limit)
          ? Math.max(1, Math.min(12, Math.floor(body.limit)))
          : 6;

      if (!query) {
        res.json({ tracks: [] });
        return;
      }

      const remoteOrigin = getSafeRemoteApiBase();
      if (remoteOrigin && !process.env.GEMINI_API_KEY) {
        const proxied = await proxyJsonPost(remoteOrigin, "/api/search-songs", {
          query,
          limit,
        });
        res.status(proxied.status).json(proxied.data);
        return;
      }

      const tracks = await searchTracksCatalog(query, limit);
      res.json({ tracks });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Song search failed.";
      res.status(500).json({ error: message });
    }
  });

  app.post("/api/autodj", async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        recentTracks?: Array<{
          title?: unknown;
          artist?: unknown;
          genre?: unknown;
          year?: unknown;
        }>;
        stationName?: unknown;
        customVibe?: unknown;
        count?: unknown;
      };

      const rawRecent = Array.isArray(body?.recentTracks) ? body.recentTracks : [];
      const recentTracks = rawRecent
        .slice(-20)
        .map((item) => ({
          title: typeof item?.title === "string" ? item.title.trim().slice(0, 120) : "",
          artist:
            typeof item?.artist === "string" ? item.artist.trim().slice(0, 120) : "",
          genre: typeof item?.genre === "string" ? item.genre.trim().slice(0, 60) : "",
          year: typeof item?.year === "string" ? item.year.trim().slice(0, 12) : "",
        }))
        .filter((item) => Boolean(item.title));

      if (recentTracks.length === 0) {
        res.status(400).json({ error: "At least one track is required for Auto-DJ." });
        return;
      }

      const stationName =
        typeof body?.stationName === "string"
          ? body.stationName.trim().slice(0, 80)
          : undefined;
      const customVibe =
        typeof body?.customVibe === "string"
          ? body.customVibe.trim().slice(0, 160)
          : undefined;
      const count =
        typeof body?.count === "number" && Number.isFinite(body.count)
          ? Math.max(2, Math.min(6, Math.floor(body.count)))
          : 4;

      const remoteOrigin = getSafeRemoteApiBase();
      if (remoteOrigin && !process.env.GEMINI_API_KEY) {
        const proxied = await proxyJsonPost(remoteOrigin, "/api/autodj", {
          recentTracks,
          stationName,
          customVibe,
          count,
        });
        res.status(proxied.status).json(proxied.data);
        return;
      }

      const queries = await generateAutoDjTrackQueries({
        recentTracks,
        stationName,
        customVibe,
        count,
      });

      const resolved = await Promise.all(
        queries.map((q, idx) => lookupTrack(q, idx)),
      );

      const seenKeys = new Set(
        recentTracks.map(
          (t) => `${t.title.toLowerCase()}::${t.artist.toLowerCase()}`,
        ),
      );
      const uniqueTracks: Track[] = [];
      for (const track of resolved) {
        const key = `${track.title.toLowerCase()}::${track.artist.toLowerCase()}`;
        if (!track.matched && !track.preview) continue;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        uniqueTracks.push({
          ...track,
          id: `autodj-${Date.now()}-${uniqueTracks.length}-${Math.random().toString(36).slice(2, 6)}`,
        });
      }

      const enriched = await enrichTracksWithYoutube(uniqueTracks, uniqueTracks.length);
      res.json({ tracks: enriched });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Auto-DJ lookup failed.";
      res.status(500).json({ error: message });
    }
  });

  app.post("/api/orb-curate", async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        favoriteSongs?: unknown;
        mood?: unknown;
        mixFlavor?: unknown;
        tempoEnergy?: unknown;
        artistDiscovery?: unknown;
        count?: unknown;
        stationName?: unknown;
        excludeTitles?: unknown;
        matchPillars?: unknown;
      };

      const favoriteSongs = Array.isArray(body?.favoriteSongs)
        ? body.favoriteSongs
            .filter((item): item is string => typeof item === "string")
            .map((item) => item.trim().slice(0, 120))
            .filter(Boolean)
            .slice(0, 5)
        : [];
      const mood =
        typeof body?.mood === "string" ? body.mood.trim().slice(0, 140) : "";
      const mixFlavor =
        typeof body?.mixFlavor === "string"
          ? body.mixFlavor.trim().slice(0, 120)
          : undefined;
      const tempoEnergy =
        body?.tempoEnergy === "slow" ||
        body?.tempoEnergy === "mid" ||
        body?.tempoEnergy === "upbeat" ||
        body?.tempoEnergy === "high" ||
        body?.tempoEnergy === "match"
          ? body.tempoEnergy
          : undefined;
      const artistDiscovery =
        body?.artistDiscovery === "close" ||
        body?.artistDiscovery === "balanced" ||
        body?.artistDiscovery === "discover"
          ? body.artistDiscovery
          : undefined;
      const count =
        typeof body?.count === "number" && Number.isFinite(body.count)
          ? Math.max(3, Math.min(25, Math.floor(body.count)))
          : 8;
      const stationName =
        typeof body?.stationName === "string"
          ? body.stationName.trim().slice(0, 80)
          : undefined;
      const excludeTitles = Array.isArray(body?.excludeTitles)
        ? body.excludeTitles
            .filter((item): item is string => typeof item === "string")
            .map((item) => item.trim().slice(0, 140))
            .filter(Boolean)
            .slice(0, 40)
        : [];
      const matchPillars = Array.isArray(body?.matchPillars)
        ? body.matchPillars.filter(
            (p): p is "age" | "artist" | "genre" | "sound" | "tempo" =>
              p === "age" ||
              p === "artist" ||
              p === "genre" ||
              p === "sound" ||
              p === "tempo",
          )
        : undefined;

      const remoteOrigin = getSafeRemoteApiBase();
      if (remoteOrigin && !process.env.GEMINI_API_KEY) {
        const proxied = await proxyJsonPost(remoteOrigin, "/api/orb-curate", {
          favoriteSongs,
          mood,
          mixFlavor,
          tempoEnergy,
          artistDiscovery,
          count,
          stationName,
          excludeTitles,
          matchPillars,
        });
        res.status(proxied.status).json(proxied.data);
        return;
      }

      const result = await curateOrbCrate({
        favoriteSongs,
        mood,
        mixFlavor,
        tempoEnergy,
        artistDiscovery,
        count,
        stationName,
        excludeTitles,
        matchPillars,
      });
      res.json(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Orb curation failed.";
      res.status(500).json({ error: message });
    }
  });

  app.post("/api/break", async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        prev?: Track | null;
        next?: Track | null;
        upcomingTrack?: Track | null;
        recentBreaks?: unknown;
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
        nonce?: string;
        broadcastSeed?: string;
        earlierTracks?: unknown;
        bridgeContext?: unknown;
      };
      const prev = body?.prev ?? null;
      const next = body?.next ?? null;
      const upcomingTrack =
        body?.upcomingTrack && typeof body.upcomingTrack.title === "string"
          ? body.upcomingTrack
          : null;
      const recentBreaks = Array.isArray(body?.recentBreaks)
        ? body.recentBreaks
            .filter((item): item is string => typeof item === "string")
            .map((item) => item.trim().slice(0, 320))
            .filter(Boolean)
            .slice(-6)
        : [];
      const earlierTracks = Array.isArray(body?.earlierTracks)
        ? body.earlierTracks
            .filter(
              (item): item is { title: string; artist?: string } =>
                Boolean(item) &&
                typeof item === "object" &&
                typeof (item as { title?: unknown }).title === "string",
            )
            .map((item) => ({
              title: item.title.trim().slice(0, 100),
              artist:
                typeof item.artist === "string"
                  ? item.artist.trim().slice(0, 100)
                  : "",
            }))
            .filter((item) => item.title.length > 0)
            .slice(-5)
        : [];
      const deepDive = Boolean(body?.deepDive);
      const hosts = sanitizeHostDuo(body?.hosts);
      const hostFormat: HostFormat =
        body?.hostFormat === "solo" ? "solo" : "duo";
      const banterLength: BanterLength =
        body?.banterLength === "short" || body?.banterLength === "deep"
          ? body.banterLength
          : "balanced";
      const customVibe =
        typeof body?.customVibe === "string"
          ? body.customVibe.trim().slice(0, 160)
          : undefined;
      const stationFrequency =
        typeof body?.stationFrequency === "string"
          ? body.stationFrequency.trim().slice(0, 16)
          : undefined;
      const stationTagline =
        typeof body?.stationTagline === "string"
          ? body.stationTagline.trim().slice(0, 64)
          : undefined;
      const nonce =
        typeof body?.nonce === "string" && body.nonce.trim()
          ? body.nonce.trim().slice(0, 48)
          : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const broadcastSeed =
        typeof body?.broadcastSeed === "string" && body.broadcastSeed.trim()
          ? body.broadcastSeed.trim().slice(0, 48)
          : undefined;
      const rawBridge =
        body?.bridgeContext && typeof body.bridgeContext === "object"
          ? (body.bridgeContext as Record<string, unknown>)
          : null;
      const bridgeContext: TransitionBridgeContext | null =
        rawBridge &&
        typeof rawBridge.fromTitle === "string" &&
        typeof rawBridge.toTitle === "string"
          ? {
              mode: rawBridge.mode === "paired" ? "paired" : "now-playing",
              fromTrackId:
                typeof rawBridge.fromTrackId === "string"
                  ? rawBridge.fromTrackId.slice(0, 80)
                  : "",
              toTrackId:
                typeof rawBridge.toTrackId === "string"
                  ? rawBridge.toTrackId.slice(0, 80)
                  : "",
              fromTitle: rawBridge.fromTitle.trim().slice(0, 120),
              fromArtist:
                typeof rawBridge.fromArtist === "string"
                  ? rawBridge.fromArtist.trim().slice(0, 120)
                  : "",
              toTitle: rawBridge.toTitle.trim().slice(0, 120),
              toArtist:
                typeof rawBridge.toArtist === "string"
                  ? rawBridge.toArtist.trim().slice(0, 120)
                  : "",
            }
          : null;
      const rawBody = body as Record<string, unknown>;
      const rawCallIn =
        rawBody?.callInNote && typeof rawBody.callInNote === "object"
          ? (rawBody.callInNote as Record<string, unknown>)
          : null;
      const callInNote =
        rawCallIn && typeof rawCallIn.callerName === "string"
          ? {
              callerName: rawCallIn.callerName.trim().slice(0, 48) || "Caller",
              transcript:
                typeof rawCallIn.transcript === "string"
                  ? rawCallIn.transcript.trim().slice(0, 420)
                  : "",
            }
          : null;
      const rawClock =
        rawBody?.clockContext && typeof rawBody.clockContext === "object"
          ? (rawBody.clockContext as Record<string, unknown>)
          : null;
      const clockContext: ClockWeatherContext | null =
        rawClock && typeof rawClock.timeLabel === "string"
          ? {
              timeLabel: rawClock.timeLabel.trim().slice(0, 24),
              daypart:
                rawClock.daypart === "late night" ||
                rawClock.daypart === "early morning" ||
                rawClock.daypart === "morning" ||
                rawClock.daypart === "afternoon" ||
                rawClock.daypart === "evening"
                  ? rawClock.daypart
                  : "evening",
              ...(typeof rawClock.weatherSummary === "string" && rawClock.weatherSummary.trim()
                ? { weatherSummary: rawClock.weatherSummary.trim().slice(0, 80) }
                : {}),
              ...(typeof rawClock.temperatureLabel === "string" && rawClock.temperatureLabel.trim()
                ? { temperatureLabel: rawClock.temperatureLabel.trim().slice(0, 20) }
                : {}),
            }
          : null;
      const isStationId = Boolean(rawBody?.isStationId) || body?.kind === "station-id";

      const kind: BreakKind =
        body?.kind === "intro" ||
        body?.kind === "outro" ||
        body?.kind === "break" ||
        body?.kind === "station-id"
          ? body.kind
          : next === null
            ? "outro"
            : prev === null
              ? "intro"
              : "break";
      const showName =
        typeof body?.showName === "string" ? body.showName.slice(0, 120) : undefined;
      const trackCount =
        typeof body?.trackCount === "number" && Number.isFinite(body.trackCount)
          ? Math.max(0, Math.min(50, Math.floor(body.trackCount)))
          : undefined;
      const trackIndex =
        typeof body?.trackIndex === "number" && Number.isFinite(body.trackIndex)
          ? Math.max(0, Math.min(200, Math.floor(body.trackIndex)))
          : undefined;

      if (kind !== "outro" && (!next || !next.title)) {
        res
          .status(400)
          .json({ error: "A next track is required to generate radio banter." });
        return;
      }

      const remoteOrigin = getSafeRemoteApiBase();
      if (remoteOrigin && !process.env.GEMINI_API_KEY) {
        const proxied = await proxyJsonPost(remoteOrigin, "/api/break", {
          prev,
          next,
          upcomingTrack,
          recentBreaks,
          earlierTracks,
          deepDive,
          kind,
          showName,
          trackCount,
          trackIndex,
          hosts,
          hostFormat,
          banterLength,
          customVibe,
          stationFrequency,
          stationTagline,
          nonce,
          broadcastSeed,
          bridgeContext,
          callInNote,
          clockContext,
          isStationId,
        });
        res.status(proxied.status).json(proxied.data);
        return;
      }

      const hostSig = `${hosts[0].name}:${hosts[0].voice}:${hosts[0].speed ?? 1}:${hosts[0].pitch ?? 1}:${hosts[0].persona}+${hosts[1].name}:${hosts[1].voice}:${hosts[1].speed ?? 1}:${hosts[1].pitch ?? 1}:${hosts[1].persona}|${hostFormat}|${banterLength}|${customVibe ?? ""}|${stationFrequency ?? ""}|${stationTagline ?? ""}`;
      const bridgeSig = bridgeContext
        ? `${bridgeContext.mode}:${bridgeContext.fromTrackId}->${bridgeContext.toTrackId}`
        : "";
      const callInSig = callInNote ? `${callInNote.callerName}:${callInNote.transcript.slice(0, 40)}` : "";
      const clockSig = clockContext ? `${clockContext.timeLabel}:${clockContext.weatherSummary ?? ""}` : "";
      const cacheKey = `${broadcastSeed ?? ""}|${nonce}|${hostSig}|${kind}:${isStationId ? "sid" : ""}:${showName ?? ""}:${prev?.id ?? "start"}->${next?.id ?? "end"}:${prev?.title ?? ""}->${next?.title ?? ""}:${next?.requestNote ?? ""}:${bridgeSig}:${callInSig}:${clockSig}:${deepDive ? "deep" : "std"}`;
      const cached = breakCache.get(cacheKey);
      if (cached && cached.audio) {
        res.json(cached);
        return;
      }

      const script = await generateBanterScript(prev, next, deepDive, {
        kind,
        showName,
        trackCount,
        trackIndex,
        upcomingTrack,
        recentBreaks,
        earlierTracks,
        hosts,
        hostFormat,
        banterLength,
        customVibe,
        stationFrequency,
        stationTagline,
        broadcastSeed,
        bridgeContext,
        callInNote,
        clockContext,
        isStationId,
      });

      try {
        const { audio, mimeType, ttsNotice, ttsQuotaExceeded } =
          await synthesizeBanterAudio(script.turns, hosts, hostFormat === "solo");
        const payload: BreakResponse = {
          turns: script.turns,
          audio,
          mimeType,
          kind: script.kind,
          deepDive: script.deepDive,
          sources: script.sources,
          ...(ttsNotice ? { ttsError: ttsNotice } : {}),
          ...(ttsQuotaExceeded ? { ttsQuotaExceeded } : {}),
        };
        if (breakCache.size > 40) {
          const oldestKey = breakCache.keys().next().value;
          if (oldestKey) breakCache.delete(oldestKey);
        }
        breakCache.set(cacheKey, payload);
        res.json(payload);
      } catch (ttsErr) {
        const ttsError =
          ttsErr instanceof Error
            ? ttsErr.message
            : "Studio voice synthesis unavailable.";

        res.json({
          turns: script.turns,
          audio: null,
          mimeType: null,
          kind: script.kind,
          deepDive: script.deepDive,
          sources: script.sources,
          ttsQuotaExceeded: false,
          ttsError,
        } satisfies BreakResponse);
      }
    } catch (error) {
      const status = (error as { status?: number })?.status;
      const httpStatus =
        typeof status === "number" && status >= 400 && status < 600
          ? status
          : 500;
      const message =
        error instanceof Error ? error.message : "Failed to generate host banter.";
      res.status(httpStatus).json({ error: message });
    }
  });

  app.post("/api/voice-preview", async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        host?: Partial<HostPersona>;
        stationName?: string;
      };
      const [host] = sanitizeHostDuo([body?.host, body?.host]);
      const station =
        typeof body?.stationName === "string" && body.stationName.trim()
          ? body.stationName.trim().slice(0, 48)
          : "POP Studio";

      const sampleLine = `Hey, it's ${host.name} on ${station}. Drop a record and let's spin.`;
      const result = await synthesizeBanterAudio(
        [{ host: host.name, slot: "A", text: sampleLine }],
        [host, host],
        true,
      );
      res.json({
        audio: result.audio,
        mimeType: result.mimeType,
        sampleLine,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Voice preview unavailable.";
      res.status(500).json({ error: message });
    }
  });

  app.get("/api/disc-art", async (req: Request, res: Response) => {
    try {
      const artist =
        typeof req.query?.artist === "string" ? req.query.artist : "";
      const title = typeof req.query?.title === "string" ? req.query.title : "";
      const album = typeof req.query?.album === "string" ? req.query.album : "";

      const data = await lookupDiscArtMetadata({ artist, title, album });
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.json(data);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to look up disc art.";
      res.status(500).json({ error: message });
    }
  });

  app.get("/api/audio-proxy", async (req: Request, res: Response) => {
    try {
      const targetUrl =
        typeof req.query?.url === "string" ? req.query.url.trim() : "";
      if (!targetUrl) {
        res.status(400).json({ error: "Missing url parameter." });
        return;
      }
      const { buffer, contentType } =
        await fetchAllowlistedPreviewAudio(targetUrl);
      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "private, max-age=300");
      res.send(buffer);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to load preview audio.";
      res.status(400).json({ error: message });
    }
  });

  app.post("/api/transcribe-callin", async (req: Request, res: Response) => {
    try {
      const body = req.body as { audioBase64?: unknown; mimeType?: unknown };
      const rawAudio = typeof body?.audioBase64 === "string" ? body.audioBase64.trim() : "";
      if (!rawAudio) {
        res.status(400).json({ error: "Audio clip payload is required." });
        return;
      }
      const dataUrlMatch = rawAudio.match(/^data:([^;]+);base64,(.+)$/i);
      const base64 = dataUrlMatch ? dataUrlMatch[2] : rawAudio;
      const detectedMime =
        typeof body?.mimeType === "string" && /^audio\/[a-z0-9.+-]+$/i.test(body.mimeType.trim())
          ? body.mimeType.trim()
          : dataUrlMatch?.[1] || "audio/webm";

      if (base64.length > 9_500_000) {
        res.status(413).json({ error: "Voice note is too large (max ~7 MB)." });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.json({ transcript: "" });
        return;
      }

      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const result = await ai.models.generateContent({
        model: "gemini-3.5-transcribe",
        contents: {
          parts: [
            { inlineData: { mimeType: detectedMime, data: base64 } },
            {
              text: "Transcribe this radio listener call-in voice memo verbatim in plain text.",
            },
          ],
        },
      });

      const transcript = (result.text ?? "").trim().slice(0, 420);
      res.json({ transcript });
    } catch {
      // Allow recording to air even if transcription fails
      res.json({ transcript: "" });
    }
  });

  app.post("/api/snapshots", (req: Request, res: Response) => {
    try {
      const payload = (req.body ?? {}) as Partial<ShareSnapshotPayload>;
      const saved = saveSnapshot(payload);
      res.json({ id: saved.id, createdAt: saved.snapshot.createdAt });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to save station snapshot.";
      res.status(400).json({ error: message });
    }
  });

  app.get("/api/snapshots/:id", (req: Request, res: Response) => {
    const id = String(req.params.id ?? "");
    const snap = getSnapshot(id);
    if (!snap) {
      res.status(404).json({ error: "Station snapshot not found." });
      return;
    }
    res.json(snap);
  });

  app.post("/api/rooms", (req: Request, res: Response) => {
    try {
      const initial = (req.body ?? {}) as Partial<LiveRoomState>;
      const created = createLiveRoom(initial);
      res.json(created);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to start live room.";
      res.status(400).json({ error: message });
    }
  });

  app.get("/api/rooms/:id", (req: Request, res: Response) => {
    const id = String(req.params.id ?? "");
    const state = getLiveRoomState(id);
    if (!state) {
      res.status(404).json({ error: "Live room not found or has ended." });
      return;
    }
    res.json(state);
  });

  const releaseDir = path.resolve(distDir, "..", "release");

  app.get("/api/desktop-download", (_req: Request, res: Response) => {
    const externalUrl = getSafeWindowsExeUrl();
    if (externalUrl) {
      let filename = "POP-Studio-Setup.exe";
      try {
        const lastSegment = path.posix.basename(new URL(externalUrl).pathname);
        if (/^[A-Za-z0-9._-]+\.exe$/i.test(lastSegment)) {
          filename = lastSegment;
        }
      } catch {
        // Keep default filename
      }
      res.json({ available: true, url: externalUrl, filename, external: true });
      return;
    }

    const localExe = findReleaseExe(releaseDir);
    if (localExe) {
      res.json({
        available: true,
        url: `/downloads/${encodeURIComponent(localExe.filename)}`,
        filename: localExe.filename,
        sizeBytes: localExe.sizeBytes,
        external: false,
      });
      return;
    }

    res.json({ available: false });
  });

  app.get("/downloads/:filename", (req: Request, res: Response) => {
    const rawName = String(req.params.filename ?? "");
    if (!/^[A-Za-z0-9._-]+\.exe$/i.test(rawName)) {
      res.status(400).json({ error: "Invalid executable filename." });
      return;
    }
    const targetPath = path.resolve(releaseDir, rawName);
    if (!targetPath.startsWith(releaseDir + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: "Installer file not found." });
      return;
    }
    res.download(targetPath, rawName);
  });

  if (enableViteDev) {
    const vitePkg = "vite";
    const { createServer: createViteServer } = (await import(
      /* @vite-ignore */ vitePkg
    )) as typeof import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      const indexPath = path.join(distDir, "index.html");
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send("Build output not found.");
      }
    });
  }

  const server = http.createServer(app);
  attachLiveRoomWebSocketServer(server);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.removeListener("error", reject);
      resolve();
    });
  });

  const address = server.address();
  const actualPort =
    typeof address === "object" && address !== null ? address.port : port;

  return {
    app,
    server,
    port: actualPort,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => {
          if (err) reject(err);
          else resolve();
        });
        server.closeAllConnections?.();
      }),
  };
}
