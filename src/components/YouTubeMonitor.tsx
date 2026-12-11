import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from "react";
import { Capacitor } from "@capacitor/core";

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
        script.remove();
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
          if (state === 3) {
            // Still buffering — grant one extra grace window before treating as stalled
            watchdogTimerRef.current = window.setTimeout(() => {
              try {
                const lateState = player.getPlayerState();
                if (lateState !== 1 && lateState !== 2) {
                  callbacksRef.current.onError?.(150);
                }
              } catch {
                callbacksRef.current.onError?.(150);
              }
            }, 6000);
            return;
          }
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
                    iframe.setAttribute("tabindex", "-1");
                    iframe.setAttribute("aria-hidden", "true");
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

    // Keep a >=200x200 painted container in the viewport so browser/YouTube IFrame policies allow audio playback without displaying the video
    return (
      <div
        aria-hidden="true"
        className="fixed bottom-0 right-0 w-[240px] h-[200px] opacity-[0.001] pointer-events-none select-none overflow-hidden -z-10"
      >
        <div ref={hostRef} className="w-full h-full" />
      </div>
    );
  },
);

export default YouTubeMonitor;
