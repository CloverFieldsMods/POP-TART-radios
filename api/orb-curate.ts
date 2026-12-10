import type { IncomingMessage, ServerResponse } from "node:http";
import { curateOrbCrate } from "../server/orbCurate.ts";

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
    if (total > 256 * 1024) {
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
    const body = (await readJsonBody(req)) as {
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
    sendJson(res, 200, result);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Orb curation failed.";
    sendJson(res, 500, { error: message });
  }
}
