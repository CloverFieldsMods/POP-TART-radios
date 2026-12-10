import type { IncomingMessage, ServerResponse } from "node:http";
import { lookupTrack } from "../server/itunes.ts";
import { generateAutoDjTrackQueries } from "../server/llm.ts";
import { enrichTracksWithYoutube } from "../server/youtube.ts";
import type { Track } from "../src/types.ts";

type JsonRequest = IncomingMessage & { body?: unknown };

async function readJsonBody(req: JsonRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === "object") {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === "string" && req.body.trim()) {
    return JSON.parse(req.body) as Record<string, unknown>;
  }

  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.byteLength;
    if (total > 512 * 1024) {
      throw new Error("Request body too large.");
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

export default async function handler(req: JsonRequest, res: ServerResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const rawRecent = Array.isArray(body?.recentTracks) ? body.recentTracks : [];
    const recentTracks = rawRecent
      .slice(-20)
      .map((item) => {
        const rec = item as Record<string, unknown>;
        return {
          title: typeof rec?.title === "string" ? rec.title.trim().slice(0, 120) : "",
          artist:
            typeof rec?.artist === "string" ? rec.artist.trim().slice(0, 120) : "",
          genre: typeof rec?.genre === "string" ? rec.genre.trim().slice(0, 60) : "",
          year: typeof rec?.year === "string" ? rec.year.trim().slice(0, 12) : "",
        };
      })
      .filter((item) => Boolean(item.title));

    if (recentTracks.length === 0) {
      sendJson(res, 400, { error: "At least one track is required for Auto-DJ." });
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
    sendJson(res, 200, { tracks: enriched });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Auto-DJ lookup failed.";
    sendJson(res, 500, { error: message });
  }
}
