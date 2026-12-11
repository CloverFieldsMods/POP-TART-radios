import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Disc3,
  GitMerge,
  Link2,
  Play,
  RotateCcw,
  RotateCw,
  X,
} from "lucide-react";
import { vinylSfx } from "../lib/sfx";
import type { Track, TransitionBridgeContext } from "../types";

export interface UpNextItem {
  track: Track;
  idx: number;
}

interface CrateFlipbookProps {
  upNextItems: UpNextItem[];
  currentTrack: Track | null;
  failedArtIds: Record<string, boolean>;
  onArtError: (trackId: string) => void;
  canPlayTrackFn: (track: Track) => boolean;
  isDarkAmbient: boolean;
  bridgeAnchorTrackId: string | null;
  armedBridge: TransitionBridgeContext | null;
  onJumpToTrack: (index: number) => void;
  onBridgeWithNowPlaying: (targetIndex: number) => void;
  onSelectForPair: (track: Track, index: number) => void;
  onCancelPairing: () => void;
  onClearArmedBridge: () => void;
  onPlayArmedBridgeNow: () => void;
}

export default function CrateFlipbook({
  upNextItems,
  currentTrack,
  failedArtIds,
  onArtError,
  canPlayTrackFn,
  isDarkAmbient,
  bridgeAnchorTrackId,
  armedBridge,
  onJumpToTrack,
  onBridgeWithNowPlaying,
  onSelectForPair,
  onCancelPairing,
  onClearArmedBridge,
  onPlayArmedBridgeNow,
}: CrateFlipbookProps) {
  const [flippedTrackId, setFlippedTrackId] = useState<string | null>(null);

  useEffect(() => {
    if (
      flippedTrackId &&
      !upNextItems.some((item) => item.track.id === flippedTrackId)
    ) {
      setFlippedTrackId(null);
    }
  }, [flippedTrackId, upNextItems]);

  const anchorItem = bridgeAnchorTrackId
    ? upNextItems.find((item) => item.track.id === bridgeAnchorTrackId) ?? null
    : null;

  const handleFlipToggle = (trackId: string) => {
    vinylSfx.playSoftSwitch();
    setFlippedTrackId((prev) => (prev === trackId ? null : trackId));
  };

  return (
    <div className="space-y-2.5">
      {anchorItem ? (
        <div className="rounded-2xl liquid-glass-surface px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Link2
              className="w-3.5 h-3.5 text-[var(--ps-ink)] shrink-0"
              aria-hidden="true"
            />
            <p className="text-[var(--ps-ink)] truncate">
              Pick a 2nd sleeve to pair after{" "}
              <span className="font-semibold">“{anchorItem.track.title}”</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              vinylSfx.playSoftSwitch();
              onCancelPairing();
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full liquid-glass-control text-[11px] font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] whitespace-nowrap shrink-0"
          >
            <X className="w-3 h-3" aria-hidden="true" />
            <span>Cancel</span>
          </button>
        </div>
      ) : armedBridge ? (
        <div className="rounded-2xl liquid-glass-surface px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <GitMerge
              className="w-3.5 h-3.5 text-[var(--ps-ink)] shrink-0"
              aria-hidden="true"
            />
            <span className="text-[var(--ps-muted)] shrink-0">Bridge:</span>
            <span className="font-semibold text-[var(--ps-ink)] truncate max-w-[110px]">
              {armedBridge.fromTitle}
            </span>
            <ArrowRight
              className="w-3 h-3 text-[var(--ps-muted)] shrink-0"
              aria-hidden="true"
            />
            <span className="font-semibold text-[var(--ps-ink)] truncate max-w-[110px]">
              {armedBridge.toTitle}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                vinylSfx.playSoftSwitch();
                onPlayArmedBridgeNow();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--ps-accent)] text-[var(--ps-accent-ink)] text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <Play className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
              <span>Play Bridge</span>
            </button>
            <button
              type="button"
              aria-label="Clear armed transition bridge"
              onClick={() => {
                vinylSfx.playSoftSwitch();
                onClearArmedBridge();
              }}
              className="p-1.5 rounded-full liquid-glass-control text-[var(--ps-muted)] hover:text-[var(--ps-ink)] shrink-0"
            >
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : (
        <p className="text-[11px] text-[var(--ps-muted)]">
          Tap any sleeve to flip for track specs, jump playback, or weave a host bridge.
        </p>
      )}

      <div
        role="region"
        aria-label="Tactile vinyl crate sleeves"
        className="flex items-stretch gap-4 overflow-x-auto pt-2 pb-2.5 px-1 studio-scroll snap-x snap-mandatory"
      >
        {upNextItems.map(({ track, idx }, crateOffset) => {
          const playable = canPlayTrackFn(track);
          const isFlipped = flippedTrackId === track.id;
          const isAnchor = bridgeAnchorTrackId === track.id;
          const isBridgeEndpoint =
            armedBridge !== null &&
            (armedBridge.fromTrackId === track.id ||
              armedBridge.toTrackId === track.id);
          const canCompletePairOnClick =
            Boolean(bridgeAnchorTrackId) && !isAnchor && playable;
          const hasArt = Boolean(track.art) && !failedArtIds[track.id];
          const metaParts = [track.genre, track.year].filter(
            (part) => part && part.trim().length > 0,
          );

          return (
            <div
              key={track.id}
              className="group/sleeve relative w-[168px] h-[168px] sm:w-[178px] sm:h-[178px] shrink-0 snap-start"
            >
              {/* Subtle peeking vinyl edge on hover when viewing front cover */}
              {!isFlipped && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-2.5 bottom-2.5 right-0 w-10 rounded-full bg-gradient-to-br from-[#1f1c2b] via-[#0e0c14] to-[#262235] border border-white/10 opacity-0 translate-x-0 group-hover/sleeve:opacity-95 group-hover/sleeve:translate-x-2.5 transition-all duration-200 shadow-md"
                >
                  <div className="absolute inset-2 rounded-full border border-white/10" />
                  <div className="absolute inset-4 rounded-full border border-white/10" />
                </div>
              )}

              <div
                className={`crate-flip-scene w-full h-full transition-transform duration-200 ${
                  !isFlipped
                    ? "group-hover/sleeve:-translate-y-1 group-hover/sleeve:-rotate-[0.8deg]"
                    : ""
                }`}
              >
                <div
                  className={`crate-flip-card ${isFlipped ? "is-flipped" : ""}`}
                >
                  {/* FRONT COVER: Physical Vinyl Sleeve */}
                  <div
                    aria-hidden={isFlipped}
                    className={`crate-flip-face crate-flip-face-front rounded-2xl overflow-hidden shadow-md border ${
                      isFlipped ? "pointer-events-none" : ""
                    } ${
                      isAnchor || isBridgeEndpoint
                        ? "ring-2 ring-[var(--ps-accent)] border-[var(--ps-accent)]"
                        : isDarkAmbient
                          ? "border-white/15"
                          : "border-black/10"
                    }`}
                  >
                    <button
                      type="button"
                      tabIndex={isFlipped ? -1 : 0}
                      onClick={() => {
                        if (canCompletePairOnClick) {
                          vinylSfx.playSoftSwitch();
                          onSelectForPair(track, idx);
                          return;
                        }
                        handleFlipToggle(track.id);
                      }}
                      aria-label={
                        canCompletePairOnClick
                          ? `Pair ${track.title} after selected sleeve`
                          : `Flip sleeve for ${track.title} by ${track.artist}`
                      }
                      aria-pressed={isFlipped}
                      className="relative w-full h-full text-left block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                    >
                      {hasArt && track.art ? (
                        <img
                          src={track.art}
                          alt={`${track.title} album cover`}
                          referrerPolicy="no-referrer"
                          onError={() => onArtError(track.id)}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div
                          className={`w-full h-full p-3.5 flex flex-col justify-center items-center text-center ${
                            isDarkAmbient
                              ? "bg-gradient-to-br from-[#232232] to-[#14141C] text-white"
                              : "bg-gradient-to-br from-[#EFEBFD] to-[#E2DCFB] text-[#111318]"
                          }`}
                        >
                          <Disc3
                            className="w-8 h-8 opacity-45 mb-1.5"
                            aria-hidden="true"
                          />
                          <span className="text-[11px] font-semibold line-clamp-2 opacity-80">
                            {track.title}
                          </span>
                        </div>
                      )}

                      {/* Subtle top scrim + sleeve highlight */}
                      <div
                        aria-hidden="true"
                        className="absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-black/65 to-transparent pointer-events-none"
                      />
                      <div
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none"
                      />

                      <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-white/95">
                        <span className="tracking-wide">
                          #{String(idx + 1).padStart(2, "0")}
                          {crateOffset === 0 ? " · NEXT" : ""}
                        </span>
                        <span className="inline-flex items-center gap-1 text-white/85">
                          {isAnchor
                            ? "1ST"
                            : isBridgeEndpoint
                              ? "BRIDGE"
                              : null}
                          <RotateCw className="w-3 h-3" aria-hidden="true" />
                        </span>
                      </div>

                      {canCompletePairOnClick && (
                        <div className="absolute inset-0 bg-black/55 opacity-0 group-hover/sleeve:opacity-100 transition-opacity flex items-center justify-center px-3 text-center">
                          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white text-[#111318] text-[11px] font-semibold shadow-sm">
                            <Link2 className="w-3 h-3" aria-hidden="true" />
                            <span>Pair as 2nd</span>
                          </span>
                        </div>
                      )}

                      <div className="absolute inset-x-2.5 bottom-2.5 min-w-0">
                        <p className="font-display text-xs font-semibold text-white truncate drop-shadow-sm">
                          {track.title}
                        </p>
                        <p className="text-[11px] text-white/80 truncate">
                          {track.artist}
                          {!playable ? " · No audio" : ""}
                        </p>
                      </div>
                    </button>
                  </div>

                  {/* BACK COVER: Clean Track Metadata, Genre Tags & Quick Jump + Weaver Actions */}
                  <div
                    aria-hidden={!isFlipped}
                    className={`crate-flip-face crate-flip-face-back rounded-2xl p-3 flex flex-col justify-between shadow-md border ${
                      isFlipped ? "" : "pointer-events-none"
                    } ${
                      isDarkAmbient
                        ? "bg-[#1A1A23] border-white/15 text-[#F5F5F7]"
                        : "bg-[#FAF9FE] border-black/10 text-[#111318]"
                    } ${
                      isAnchor || isBridgeEndpoint
                        ? "ring-2 ring-[var(--ps-accent)]"
                        : ""
                    }`}
                  >
                    {/* Header Row */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono tabular-nums text-[var(--ps-muted)]">
                        #{String(idx + 1).padStart(2, "0")} · SLEEVE
                      </span>
                      <button
                        type="button"
                        tabIndex={isFlipped ? 0 : -1}
                        onClick={() => handleFlipToggle(track.id)}
                        aria-label={`Show front cover for ${track.title}`}
                        className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] rounded px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                      >
                        <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
                        <span>Front</span>
                      </button>
                    </div>

                    {/* Clean Metadata Body (zero pill clutter) */}
                    <div className="my-auto py-1 space-y-0.5 min-w-0">
                      <p className="font-display text-xs font-semibold text-[var(--ps-ink)] line-clamp-2 leading-snug">
                        {track.title}
                      </p>
                      <p className="text-[11px] font-medium text-[var(--ps-ink)]/85 truncate">
                        {track.artist}
                      </p>
                      {track.album && (
                        <p className="text-[10px] text-[var(--ps-muted)] truncate">
                          {track.album}
                        </p>
                      )}
                      {metaParts.length > 0 && (
                        <p className="text-[10px] text-[var(--ps-muted)] truncate pt-0.5">
                          {metaParts.join(" · ")}
                        </p>
                      )}
                      {track.requestNote && (
                        <p className="text-[10px] text-[var(--ps-ink)]/80 truncate">
                          Req: {track.requestNote}
                        </p>
                      )}
                    </div>

                    {/* Action Controls */}
                    <div className="grid grid-cols-3 gap-1 pt-1.5 border-t border-[var(--ps-border)]">
                      <button
                        type="button"
                        tabIndex={isFlipped ? 0 : -1}
                        disabled={!playable}
                        onClick={() => {
                          vinylSfx.playSoftSwitch();
                          onJumpToTrack(idx);
                        }}
                        title="Jump straight to this track"
                        className="inline-flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-xl bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] text-[10px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap transition-colors"
                      >
                        <Play className="w-2.5 h-2.5 fill-current shrink-0" aria-hidden="true" />
                        <span>Play</span>
                      </button>

                      <button
                        type="button"
                        tabIndex={isFlipped ? 0 : -1}
                        disabled={!playable || !currentTrack}
                        onClick={() => {
                          vinylSfx.playSoftSwitch();
                          onBridgeWithNowPlaying(idx);
                        }}
                        title={
                          currentTrack
                            ? `Weave transition from ${currentTrack.title} into ${track.title}`
                            : "Start playback to bridge with current track"
                        }
                        className="inline-flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-xl liquid-glass-control text-[10px] font-semibold text-[var(--ps-ink)] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        <GitMerge className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                        <span>Now</span>
                      </button>

                      <button
                        type="button"
                        tabIndex={isFlipped ? 0 : -1}
                        disabled={!playable}
                        onClick={() => {
                          vinylSfx.playSoftSwitch();
                          onSelectForPair(track, idx);
                        }}
                        title={
                          isAnchor
                            ? "Cancel pairing selection"
                            : bridgeAnchorTrackId
                              ? "Pair as 2nd sleeve in bridge"
                              : "Select as 1st sleeve to pair"
                        }
                        className={`inline-flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-xl text-[10px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap transition-colors ${
                          isAnchor
                            ? "bg-[var(--ps-accent)] text-[var(--ps-accent-ink)]"
                            : "liquid-glass-control text-[var(--ps-ink)]"
                        }`}
                      >
                        <Link2 className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                        <span>{isAnchor ? "1st" : "Pair"}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
