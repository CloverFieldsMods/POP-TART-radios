import type { IncomingMessage, ServerResponse } from "node:http";
import { fetchAllowlistedPreviewAudio } from "../server/audioProxy.ts";

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "Method not allowed." }));
    return;
  }

  try {
    const parsedReq = new URL(req.url || "/", "http://localhost");
    const targetUrl = parsedReq.searchParams.get("url") || "";
    if (!targetUrl.trim()) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ error: "Missing url parameter." }));
      return;
    }

    const { buffer, contentType } = await fetchAllowlistedPreviewAudio(targetUrl);
    res.statusCode = 200;
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "private, max-age=300");
    res.end(buffer);
  } catch (error) {
    res.statusCode = 400;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(
      JSON.stringify({
        error:
          error instanceof Error ? error.message : "Failed to load preview audio.",
      }),
    );
  }
}
