const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
const AUDIO_TIMEOUT_MS = 15_000;

export function isAllowedAudioProxyHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === "audio-ssl.itunes.apple.com" ||
    host.endsWith(".itunes.apple.com") ||
    host.endsWith(".mzstatic.com") ||
    host === "p.scdn.co" ||
    host.endsWith(".scdn.co") ||
    host.endsWith(".spotifycdn.com")
  );
}

function assertSafeAudioUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid audio preview URL.");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Only HTTPS preview audio URLs are supported.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Invalid audio preview URL.");
  }
  if (!isAllowedAudioProxyHost(parsed.hostname)) {
    throw new Error("Audio host is not in the supported preview allowlist.");
  }
  return parsed;
}

export async function fetchAllowlistedPreviewAudio(
  rawUrl: string,
): Promise<{ buffer: Buffer; contentType: string }> {
  let currentUrl = assertSafeAudioUrl(rawUrl).toString();

  for (let hop = 0; hop < 3; hop++) {
    const response = await fetch(currentUrl, {
      headers: {
        "User-Agent": "POPStudio/1.0",
        Accept: "audio/*,*/*;q=0.8",
      },
      redirect: "manual",
      signal: AbortSignal.timeout(AUDIO_TIMEOUT_MS),
    });

    if (
      response.status >= 300 &&
      response.status < 400 &&
      response.headers.get("location")
    ) {
      const resolvedNext = new URL(
        response.headers.get("location")!,
        currentUrl,
      ).toString();
      currentUrl = assertSafeAudioUrl(resolvedNext).toString();
      continue;
    }

    if (!response.ok) {
      throw new Error(`Preview audio returned status ${response.status}.`);
    }

    const contentType =
      response.headers.get("content-type")?.split(";")[0]?.trim() ||
      "audio/mp4";

    if (!response.body) {
      const ab = await response.arrayBuffer();
      if (ab.byteLength > MAX_AUDIO_BYTES) {
        throw new Error("Preview audio exceeded size limit.");
      }
      return { buffer: Buffer.from(ab), contentType };
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > MAX_AUDIO_BYTES) {
          await reader.cancel();
          throw new Error("Preview audio exceeded size limit.");
        }
        chunks.push(value);
      }
    }

    return { buffer: Buffer.concat(chunks), contentType };
  }

  throw new Error("Too many redirects while loading preview audio.");
}
