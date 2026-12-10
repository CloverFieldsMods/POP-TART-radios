import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Capacitor } from "@capacitor/core";
import { ExternalLink, Youtube } from "lucide-react";

interface YTPlayerInstance {
  loadVideoById: (videoId: string) => void;
  cueVideoById: (videoId: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  unMute: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  getIframe?: () => HTMLIFrameElement;
  destroy: () => void;
}

interface YTGlobal {
  Player: new (
    element: HTMLElement | string,
    options: {
      width?: string | number;
      height?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: {
          data: number;
          target: YTPlayerInstance;
        }) => void;
        onError?: (event: { data: number; target: YTPlayerInstance }) => void;
      };
    },
  ) => YTPlayerInstance;
  PlayerState?: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTGlobal> | null = null;

function loadYouTubeIframeApi(): Promise<YTGlobal> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("YouTube API unavailable on server."));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTGlobal>((resolve, reject) => {
    const existingPrev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      existingPrev?.();
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        reject(new Error("YouTube IFrame API initialized without Player."));
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    if (!existingScript) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error("Failed to load YouTube IFrame API."));
      };
      document.head.appendChild(script);
    }

    window.setTimeout(() => {
      if (window.YT?.Player) {
        resolve(window.YT);
      }
    }, 3000);
  });

  return ytApiPromise;
}

export interface YouTubePlayerHandle {
  loadAndPlay: (videoId: string, volume0To1: number) => void;
  play: () => void;
  pause: () => void;
  stop: () => void;
  seekTo: (seconds: number) => void;
  setVolume: (volume0To1: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  isReady: () => boolean;
}

interface YouTubeMonitorProps {
  active: boolean;
  videoId: string | null;
  trackTitle?: string;
  trackArtist?: string;
  onPlaying?: () => void;
  onPaused?: () => void;
  onEnded?: () => void;
  onError?: (code: number) => void;
}

const YouTubeMonitor = forwardRef<YouTubePlayerHandle, YouTubeMonitorProps>(
  function YouTubeMonitor(
    {
      active,
      videoId,
      trackTitle,
      trackArtist,
      onPlaying,
      onPaused,
      onEnded,
      onError,
    },
    ref,
  ) {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const playerRef = useRef<YTPlayerInstance | null>(null);
    const readyRef = useRef(false);
    const pendingVideoRef = useRef<{ videoId: string; volume: number } | null>(
      null,
    );
    const nudgeTimerRef = useRef<number | null>(null);
    const watchdogTimerRef = useRef<number | null>(null);
    const [apiError, setApiError] = useState(false);

    const callbacksRef = useRef({
      onPlaying,
      onPaused,
      onEnded,
      onError,
    });
    callbacksRef.current = {
      onPlaying,
      onPaused,
      onEnded,
      onError,
    };

    const clearWatchdog = () => {
      if (nudgeTimerRef.current !== null) {
        window.clearTimeout(nudgeTimerRef.current);
        nudgeTimerRef.current = null;
      }
      if (watchdogTimerRef.current !== null) {
        window.clearTimeout(watchdogTimerRef.current);
        watchdogTimerRef.current = null;
      }
    };

    const armStartWatchdog = (player: YTPlayerInstance) => {
      clearWatchdog();
      nudgeTimerRef.current = window.setTimeout(() => {
        try {
          const state = player.getPlayerState();
          if (state !== 1) {
            player.unMute();
            player.playVideo();
          }
        } catch {
          // Ignore
        }
      }, 2100);

      watchdogTimerRef.current = window.setTimeout(() => {
        try {
          const state = player.getPlayerState();
          if (state !== 1 && state !== 2) {
            callbacksRef.current.onError?.(150);
          }
        } catch {
          callbacksRef.current.onError?.(150);
        }
      }, 7500);
    };

    useEffect(() => {
      let disposed = false;
      const isNative = (() => {
        try {
          return Capacitor.isNativePlatform();
        } catch {
          return false;
        }
      })();

      void loadYouTubeIframeApi()
        .then((YT) => {
          if (disposed || !hostRef.current) return;

          const playerVars: Record<string, string | number> = {
            autoplay: 0,
            controls: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            enablejsapi: 1,
          };
          if (!isNative && window.location.origin.startsWith("http")) {
            playerVars.origin = window.location.origin;
          }

          const player = new YT.Player(hostRef.current, {
            width: "100%",
            height: "100%",
            playerVars,
            events: {
              onReady: (event) => {
                if (disposed) {
                  event.target.destroy();
                  return;
                }
                playerRef.current = event.target;
                readyRef.current = true;

                try {
                  const iframe = event.target.getIframe?.();
                  if (iframe) {
                    iframe.setAttribute(
                      "allow",
                      "autoplay; encrypted-media; fullscreen; picture-in-picture",
                    );
                    iframe.setAttribute(
                      "referrerpolicy",
                      "strict-origin-when-cross-origin",
                    );
                  }
                } catch {
                  // Ignore iframe attribute errors
                }

                if (pendingVideoRef.current) {
                  const pending = pendingVideoRef.current;
                  pendingVideoRef.current = null;
                  event.target.unMute();
                  event.target.setVolume(
                    Math.round(Math.max(0, Math.min(1, pending.volume)) * 100),
                  );
                  event.target.loadVideoById(pending.videoId);
                  armStartWatchdog(event.target);
                }
              },
              onStateChange: (event) => {
                if (disposed) return;
                // 0 = ENDED, 1 = PLAYING, 2 = PAUSED
                if (event.data === 1) {
                  clearWatchdog();
                  callbacksRef.current.onPlaying?.();
                } else if (event.data === 2) {
                  clearWatchdog();
                  callbacksRef.current.onPaused?.();
                } else if (event.data === 0) {
                  clearWatchdog();
                  callbacksRef.current.onEnded?.();
                }
              },
              onError: (event) => {
                if (disposed) return;
                clearWatchdog();
                callbacksRef.current.onError?.(event.data);
              },
            },
          });

          playerRef.current = player;
        })
        .catch(() => {
          if (!disposed) {
            setApiError(true);
            callbacksRef.current.onError?.(5);
          }
        });

      return () => {
        disposed = true;
        readyRef.current = false;
        clearWatchdog();
        try {
          playerRef.current?.destroy();
        } catch {
          // Ignore YT destroy errors on unmount
        }
        playerRef.current = null;
      };
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        loadAndPlay: (nextVideoId: string, volume0To1: number) => {
          if (!nextVideoId || !/^[A-Za-z0-9_-]{11}$/.test(nextVideoId)) return;
          if (!readyRef.current || !playerRef.current) {
            pendingVideoRef.current = { videoId: nextVideoId, volume: volume0To1 };
            return;
          }
          try {
            playerRef.current.unMute();
            playerRef.current.setVolume(
              Math.round(Math.max(0, Math.min(1, volume0To1)) * 100),
            );
            playerRef.current.loadVideoById(nextVideoId);
            armStartWatchdog(playerRef.current);
          } catch {
            clearWatchdog();
            callbacksRef.current.onError?.(5);
          }
        },
        play: () => {
          try {
            playerRef.current?.unMute();
            playerRef.current?.playVideo();
          } catch {
            // Ignore
          }
        },
        pause: () => {
          clearWatchdog();
          try {
            playerRef.current?.pauseVideo();
          } catch {
            // Ignore
          }
        },
        stop: () => {
          pendingVideoRef.current = null;
          clearWatchdog();
          try {
            playerRef.current?.stopVideo();
          } catch {
            // Ignore
          }
        },
        seekTo: (seconds: number) => {
          try {
            playerRef.current?.seekTo(Math.max(0, seconds), true);
          } catch {
            // Ignore
          }
        },
        setVolume: (volume0To1: number) => {
          if (!readyRef.current || !playerRef.current) return;
          try {
            playerRef.current.setVolume(
              Math.round(Math.max(0, Math.min(1, volume0To1)) * 100),
            );
          } catch {
            // Ignore
          }
        },
        getCurrentTime: () => {
          if (!readyRef.current || !playerRef.current) return 0;
          try {
            const t = playerRef.current.getCurrentTime();
            return Number.isFinite(t) ? t : 0;
          } catch {
            return 0;
          }
        },
        getDuration: () => {
          if (!readyRef.current || !playerRef.current) return 0;
          try {
            const d = playerRef.current.getDuration();
            return Number.isFinite(d) ? d : 0;
          } catch {
            return 0;
          }
        },
        isReady: () => readyRef.current,
      }),
      [],
    );

    return (
      <section
        aria-label="YouTube full-song feed"
        className="border-t border-[var(--ps-border)] p-4 sm:p-5 bg-black/[0.02] dark:bg-white/[0.02]"
      >
        <div className="flex items-center justify-between gap-3 mb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Youtube className="w-4 h-4 text-[#FF0000] shrink-0" aria-hidden="true" />
            <span className="font-display text-xs sm:text-sm font-semibold text-[var(--ps-ink)] truncate">
              {active && trackTitle
                ? `Full Track · ${trackTitle}`
                : "YouTube Full-Track Feed"}
            </span>
          </div>

          {videoId && (
            <a
              href={`https://www.youtube.com/watch?v=${videoId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] whitespace-nowrap shrink-0"
            >
              <span>Open</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          )}
        </div>

        {/* Keep >=200px height so browser/YouTube IFrame policies never block playback */}
        <div className="relative w-full min-h-[205px] aspect-video rounded-xl overflow-hidden border border-[var(--ps-border)] bg-[#0E0E11]">
          <div ref={hostRef} className="w-full h-full" />

          {!active && (
            <div className="absolute inset-0 bg-[#101014]/92 flex flex-col items-center justify-center px-4 text-center pointer-events-none">
              <Youtube className="w-7 h-7 text-white/35 mb-2" aria-hidden="true" />
              <p className="text-xs font-medium text-white/80">
                {trackArtist && trackTitle
                  ? `Cued for ${trackArtist} — ${trackTitle}`
                  : "Standby for next full-length track"}
              </p>
              <p className="mt-1 text-[11px] text-white/45">
                Audio plays directly through the YouTube player during tracks
              </p>
            </div>
          )}

          {apiError && (
            <div className="absolute inset-0 bg-[#101014]/95 flex items-center justify-center px-4 text-center">
              <p className="text-xs text-white/75">
                YouTube player could not load in this browser context. Falling back to 30s audio previews.
              </p>
            </div>
          )}
        </div>
      </section>
    );
  },
);

export default YouTubeMonitor;
