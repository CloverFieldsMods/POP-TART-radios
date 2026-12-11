import type { IncomingMessage, ServerResponse } from "node:http";
import { lookupYoutubeMatch } from "../server/youtube.ts";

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
    const title =
      typeof body?.title === "string" ? body.title.trim().slice(0, 140) : "";
    const artist =
      typeof body?.artist === "string" ? body.artist.trim().slice(0, 140) : "";

    if (!title && !artist) {
      sendJson(res, 400, { error: "Track title or artist is required." });
      return;
    }

    const result = await lookupYoutubeMatch(title, artist);
    sendJson(res, 200, result);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to match YouTube track.";
    sendJson(res, 500, { error: message });
  }
}
