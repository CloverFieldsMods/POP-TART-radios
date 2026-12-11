import type { IncomingMessage, ServerResponse } from "node:http";
import { searchTracksCatalog } from "../server/itunes.ts";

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
    const body = await readJsonBody(req);
    const query =
      typeof body?.query === "string" ? body.query.trim().slice(0, 140) : "";
    const limit =
      typeof body?.limit === "number" && Number.isFinite(body.limit)
        ? Math.max(1, Math.min(12, Math.floor(body.limit)))
        : 6;

    if (!query) {
      sendJson(res, 200, { tracks: [] });
      return;
    }

    const tracks = await searchTracksCatalog(query, limit);
    sendJson(res, 200, { tracks });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Song search failed.";
    sendJson(res, 500, { error: message });
  }
}
