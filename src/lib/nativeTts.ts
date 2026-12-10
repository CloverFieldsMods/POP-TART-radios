export type NativeTtsStatus = "start" | "done" | "error" | "stop";

interface AndroidTtsBridge {
  isReady: () => boolean;
  speak: (
    text: string,
    rate: number,
    pitch: number,
    utteranceId: string,
    gender: string,
    slotIndex: number,
  ) => void;
  stop: () => void;
}

declare global {
  interface Window {
    PopStudioAndroidTts?: AndroidTtsBridge;
    __popStudioNativeTtsEvent?: (utteranceId: string, status: NativeTtsStatus) => void;
  }
}

const listeners = new Map<string, (status: NativeTtsStatus) => void>();

function ensureGlobalDispatcher() {
  if (typeof window === "undefined") return;
  if (!window.__popStudioNativeTtsEvent) {
    window.__popStudioNativeTtsEvent = (utteranceId, status) => {
      const cb = listeners.get(utteranceId);
      if (cb) {
        cb(status);
      }
    };
  }
}

export function hasNativeAndroidTtsBridge(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.PopStudioAndroidTts?.speak === "function"
  );
}

export async function waitForNativeAndroidTtsReady(timeoutMs = 900): Promise<boolean> {
  if (!hasNativeAndroidTtsBridge()) return false;
  if (window.PopStudioAndroidTts?.isReady?.()) return true;

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((r) => window.setTimeout(r, 90));
    if (window.PopStudioAndroidTts?.isReady?.()) return true;
  }
  return Boolean(window.PopStudioAndroidTts?.isReady?.());
}

export function stopNativeAndroidTts(): void {
  if (typeof window === "undefined") return;
  try {
    window.PopStudioAndroidTts?.stop?.();
  } catch {
    // Ignore native bridge errors
  }
}

export function speakNativeAndroidTurn(options: {
  text: string;
  rate: number;
  pitch: number;
  gender: "male" | "female";
  slotIndex: 0 | 1;
  maxWaitMs: number;
  onStart?: () => void;
}): Promise<void> {
  ensureGlobalDispatcher();
  const bridge = window.PopStudioAndroidTts;
  if (!bridge) {
    return Promise.reject(new Error("Native Android TTS unavailable."));
  }

  const utteranceId = `pop-tts-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      cleanup();
      resolve();
    }, options.maxWaitMs);

    const cleanup = () => {
      listeners.delete(utteranceId);
      window.clearTimeout(timer);
    };

    listeners.set(utteranceId, (status) => {
      if (settled) return;
      if (status === "start") {
        options.onStart?.();
        return;
      }
      settled = true;
      cleanup();
      if (status === "error") {
        reject(new Error("Native TTS utterance failed."));
      } else {
        resolve();
      }
    });

    try {
      bridge.speak(
        options.text,
        options.rate,
        options.pitch,
        utteranceId,
        options.gender,
        options.slotIndex,
      );
    } catch (err) {
      if (!settled) {
        settled = true;
        cleanup();
        reject(err);
      }
    }
  });
}
