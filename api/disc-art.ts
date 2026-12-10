import type { IncomingMessage, ServerResponse } from "node:http";
import { lookupDiscArtMetadata } from "../server/discogs.ts";

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    const artist = url.searchParams.get("artist") ?? "";
    const title = url.searchParams.get("title") ?? "";
    const album = url.searchParams.get("album") ?? "";

    const data = await lookupDiscArtMetadata({ artist, title, album });
    res.setHeader("Cache-Control", "private, max-age=3600");
    sendJson(res, 200, data);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to fetch disc metadata.";
    sendJson(res, 500, { error: message });
  }
}
