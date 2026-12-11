import type { IncomingMessage, ServerResponse } from "node:http";
import { synthesizeBanterAudio } from "../server/tts.ts";
import { sanitizeHostDuo } from "../src/lib/hosts.ts";
import type { HostPersona } from "../src/types.ts";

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
      host?: Partial<HostPersona>;
      stationName?: string;
    };
    const [host] = sanitizeHostDuo([body?.host, body?.host]);
    const station =
      typeof body?.stationName === "string" && body.stationName.trim()
        ? body.stationName.trim().slice(0, 48)
        : "POP Studio";

    const sampleLine = `Hey, it's ${host.name} on ${station}. Drop a track and let's spin something unforgettable.`;
    const result = await synthesizeBanterAudio(
      [{ host: host.name, slot: "A", text: sampleLine }],
      [host, host],
      true,
    );

    sendJson(res, 200, {
      audio: result.audio,
      mimeType: result.mimeType,
      sampleLine,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Voice preview unavailable.";
    sendJson(res, 500, { error: message });
  }
}
