import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  CassetteTape,
  Disc,
  Disc3,
  Eye,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { AlbumPalette } from "../lib/albumPalette";
import type {
  BanterMode,
  BanterTurn,
  HostDuo,
  HostFormat,
  PlaybackPhase,
  PlayerDeckMode,
  Track,
  VinylColorMode,
} from "../types";
import PlayerDeckStage, { type DiscArtInfo } from "./PlayerDeckStage";

interface FullscreenShowcaseModalProps {
  open: boolean;
  onExit: () => void;
  isNativeFullscreen?: boolean;
  fullscreenBlockedByFrame?: boolean;
  onRequestMonitorFullscreen?: () => void;
  deckMode: PlayerDeckMode;
  onChangeDeckMode: (mode: PlayerDeckMode) => void;
  vinylColorMode: VinylColorMode;
  discInfo: DiscArtInfo | null;
  currentTrack: Track | null;
  tracks: Track[];
  currentIndex: number;
  hasArt: boolean;
  failedArtIds: Record<string, boolean>;
  onArtError: (trackId: string) => void;
  palette: AlbumPalette;
  glowColor: string;
  isPlaying: boolean;
  isRecordSpinning: boolean;
  isDiscPulledOut: boolean;
  phase: PlaybackPhase;
  stationName: string;
  stationFrequency: string;
  stationTagline: string;
  hosts: HostDuo;
  hostFormat: HostFormat;
  banterMode?: BanterMode;
  autoDjEnabled?: boolean;
  loopEnabled?: boolean;
  activeHostSlot: "A" | "B" | null;
  activeHostName: string | null;
  turns: BanterTurn[];
  activeTurnIndex: number;
  currentTime: number;
  duration: number;
  progressPercent: number;
  subtitleParts: string;
  statusLine: string;
  isMuted: boolean;
  prefersReducedMotion: boolean;
  onTogglePlayPause: () => void;
  onPreviousTrack: () => void;
  onSkip: () => void;
  onJumpToTrack: (index: number) => void;
  onSeek: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onToggleMute: () => void;
  cassetteSide?: "A" | "B";
  isFlippingTape?: boolean;
  onOpenPressingPicker?: () => void;
  onOpenJCard?: () => void;
}

const WARM_DIM_STORAGE_KEY = "pop-studio:fullscreen-warm-dim";

const DECK_OPTIONS: Array<{
  id: PlayerDeckMode;
  label: string;
  Icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}> = [
  { id: "vinyl", label: "Vinyl", Icon: Disc3 },
  { id: "cassette", label: "Cassette", Icon: CassetteTape },
  { id: "cd", label: "CD", Icon: Disc },
];

function formatSec(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function getHardwareFormatLabel(
  deckMode: PlayerDeckMode,
  vinylColorMode: VinylColorMode,
  discInfo: DiscArtInfo | null,
): string {
  if (deckMode === "cassette") return "Type II Chrome";
  if (deckMode === "cd") return "CD-DA · 44.1 kHz";
  if (vinylColorMode === "black") return "Classic Black 180g";
  if (vinylColorMode === "liquid") {
    return discInfo?.pressingType === "liquid" && discInfo.vinylColorLabel
      ? discInfo.vinylColorLabel
      : "Liquid-Filled Vinyl";
  }
  if (vinylColorMode === "splatter") {
    return discInfo?.pressingType === "splatter" && discInfo.vinylColorLabel
      ? discInfo.vinylColorLabel
      : "Splatter Vinyl";
  }
  if (vinylColorMode === "album") return "Cover-Matched Vinyl";
  if (vinylColorMode === "ruby") return "Ruby Red Vinyl";
  if (vinylColorMode === "cobalt") return "Cobalt Blue Vinyl";
  if (vinylColorMode === "mint") return "Emerald Mint Vinyl";
  if (vinylColorMode === "amber") return "Gold Amber Vinyl";
  if (vinylColorMode === "cream") return "Bone Cream Vinyl";
  if (vinylColorMode === "clear") return "Crystal Clear Vinyl";
  if (discInfo?.vinylColorLabel) return discInfo.vinylColorLabel;
  return "Cover-Matched Vinyl";
}

export default function FullscreenShowcaseModal({
  open,
  onExit,
  isNativeFullscreen = false,
  fullscreenBlockedByFrame = false,
  onRequestMonitorFullscreen,
  deckMode,
  onChangeDeckMode,
  vinylColorMode,
  discInfo,
  currentTrack,
  tracks,
  currentIndex,
  hasArt,
  failedArtIds,
  onArtError,
  palette,
  glowColor,
  isPlaying,
  isRecordSpinning,
  isDiscPulledOut,
  phase,
  stationName,
  stationFrequency,
  stationTagline,
  hosts,
  hostFormat,
  banterMode = "every",
  autoDjEnabled = false,
  loopEnabled = false,
  activeHostSlot,
  activeHostName,
  turns,
  activeTurnIndex,
  currentTime,
  duration,
  progressPercent,
  subtitleParts,
  statusLine,
  isMuted,
  prefersReducedMotion,
  onTogglePlayPause,
  onPreviousTrack,
  onSkip,
  onJumpToTrack,
  onSeek,
  onToggleMute,
  cassetteSide = "A",
  isFlippingTape = false,
  onOpenPressingPicker,
  onOpenJCard,
}: FullscreenShowcaseModalProps) {
  const [warmDim, setWarmDim] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(WARM_DIM_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [controlsIdle, setControlsIdle] = useState(false);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>(() =>
    typeof window !== "undefined"
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: 1280, height: 800 },
  );

  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const syncSize = () => {
      setViewportSize({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };
    syncSize();
    window.addEventListener("resize", syncSize, { passive: true });
    return () => window.removeEventListener("resize", syncSize);
  }, [open]);

  const handleToggleWarmDim = () => {
    setWarmDim((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(WARM_DIM_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  // Completely fade away peripheral chrome after 3.5s of idle while playing so the hardware owns the room
  useEffect(() => {
    if (!open) {
      setControlsIdle(false);
      return;
    }

    let idleTimer: number | null = null;

    const resetIdle = () => {
      setControlsIdle(false);
      if (idleTimer !== null) {
        window.clearTimeout(idleTimer);
      }
      if (isPlaying) {
        idleTimer = window.setTimeout(() => {
          setControlsIdle(true);
        }, 3500);
      }
    };

    resetIdle();
    window.addEventListener("pointermove", resetIdle, { passive: true });
    window.addEventListener("pointerdown", resetIdle, { passive: true });
    window.addEventListener("keydown", resetIdle);

    return () => {
      if (idleTimer !== null) {
        window.clearTimeout(idleTimer);
      }
      window.removeEventListener("pointermove", resetIdle);
      window.removeEventListener("pointerdown", resetIdle);
      window.removeEventListener("keydown", resetIdle);
    };
  }, [open, isPlaying]);

  const activeTurn =
    phase === "playing-break" && activeTurnIndex >= 0
      ? turns[activeTurnIndex] ?? null
      : null;

  const recentHostTurns = useMemo(() => {
    if (turns.length === 0) return [];
    if (phase === "playing-break" && activeTurnIndex >= 0) {
      const start = Math.max(0, activeTurnIndex - 1);
      return turns.slice(start, start + 3).map((turn, offset) => ({
        turn,
        idx: start + offset,
      }));
    }
    return turns.slice(-2).map((turn, offset) => ({
      turn,
      idx: Math.max(0, turns.length - 2) + offset,
    }));
  }, [turns, phase, activeTurnIndex]);

  const upNextEntries = useMemo(() => {
    if (tracks.length <= 1) return [];
    const items: Array<{ track: Track; index: number }> = [];
    for (let i = currentIndex + 1; i < tracks.length && items.length < 4; i++) {
      items.push({ track: tracks[i], index: i });
    }
    if (loopEnabled && items.length < 4) {
      for (let i = 0; i < currentIndex && items.length < 4; i++) {
        items.push({ track: tracks[i], index: i });
      }
    }
    return items;
  }, [tracks, currentIndex, loopEnabled]);

  const displayStation = stationName.trim() || "POP Studio";
  const displayFreq = stationFrequency.trim() || "98.4 FM";
  const hardwareLabel = getHardwareFormatLabel(deckMode, vinylColorMode, discInfo);
  const hostsLabel =
    hostFormat === "solo" ? hosts[0].name : `${hosts[0].name} & ${hosts[1].name}`;
  const pacingLabel =
    banterMode === "chill"
      ? "Chill · Music first"
      : banterMode === "three"
        ? "Every 3 songs"
        : "Every song";
  const safeProgress = Number.isFinite(progressPercent)
    ? Math.max(0, Math.min(100, progressPercent))
    : 0;
  const remainingSec = Math.max(0, duration - currentTime);
  const railFromColor =
    activeHostSlot === "A"
      ? "#F59E0B"
      : activeHostSlot === "B"
        ? "#2DD4BF"
        : palette.progressFrom || "#ECE6DC";
  const railToColor =
    activeHostSlot === "A"
      ? "#FDE68A"
      : activeHostSlot === "B"
        ? "#99F6E4"
        : palette.progressTo || "#FFFFFF";

  const isCompactWidth = viewportSize.width < 640;
  const baseDeckH = isCompactWidth ? 256 : 306;
  const baseDeckW = isCompactWidth ? 328 : 416;
  const chromeReserve = controlsIdle ? 24 : isCompactWidth ? 128 : 138;
  const metaReserve = isCompactWidth ? 172 : 182;
  const availH = Math.max(195, viewportSize.height - chromeReserve - metaReserve);
  const availW = (() => {
    if (viewportSize.width < 1024) {
      return Math.max(260, viewportSize.width - 36);
    }
    if (controlsIdle) {
      return Math.min(viewportSize.width - 64, 920);
    }
    const wingReserve = viewportSize.width >= 1280 ? 596 : 512;
    return Math.max(300, Math.min(viewportSize.width, 1360) - wingReserve - 64);
  })();
  const maxFitScale = Math.min(availH / baseDeckH, availW / baseDeckW);
  const desiredScaleCap = controlsIdle
    ? prefersReducedMotion
      ? 1.56
      : 1.82
    : 1.38;
  const stageScale = Number(
    Math.max(0.76, Math.min(desiredScaleCap, maxFitScale)).toFixed(3),
  );
  const stageHeightPx = Math.round(baseDeckH * stageScale);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Full screen vinyl and deck listening showcase"
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-50 overflow-hidden select-none flex flex-col justify-between bg-[#0B0A0F] text-[#F1ECE4]"
        >
          {/* Low-glare ambient room backdrop */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            {hasArt && currentTrack?.art && (
              <img
                src={currentTrack.art}
                alt=""
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover scale-125 blur-[130px] saturate-90 opacity-24 transition-opacity duration-700"
              />
            )}

            {/* Soft matte vignette keeping luminance gentle on eyes */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  "radial-gradient(circle at 50% 44%, rgba(24, 20, 34, 0.36) 0%, rgba(10, 9, 14, 0.85) 68%, rgba(7, 6, 10, 0.96) 100%)",
              }}
            />

            {/* Optional Warm Night comfort tint reduces blue-light glare */}
            <div
              className={`absolute inset-0 transition-opacity duration-500 ${
                warmDim ? "opacity-100" : "opacity-0"
              }`}
              style={{
                background:
                  "radial-gradient(circle at 50% 45%, rgba(214, 152, 86, 0.08) 0%, rgba(16, 11, 8, 0.44) 100%)",
              }}
            />
          </div>

          {/* Minimal Top Bar (collapses smoothly so hardware can fill the whole viewport) */}
          <header
            aria-hidden={controlsIdle}
            className={`relative z-30 shrink-0 w-full max-w-[1360px] mx-auto px-5 sm:px-8 flex items-center justify-between gap-4 overflow-hidden transition-all duration-700 ease-out ${
              controlsIdle
                ? "max-h-0 pt-0 pb-0 opacity-0 pointer-events-none"
                : "max-h-20 pt-3.5 sm:pt-5 pb-1.5 opacity-100"
            }`}
          >
            {/* Left: Quiet station identity */}
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="font-display text-sm sm:text-base font-medium tracking-tight text-[#EDE7DE] whitespace-nowrap truncate max-w-[160px] sm:max-w-[240px]">
                {displayStation}
              </span>
              <span className="text-[#8E8799] text-xs hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="text-xs font-mono tabular-nums text-[#9B94A6] hidden sm:inline whitespace-nowrap">
                {displayFreq}
              </span>
              <span className="text-[#8E8799] text-xs hidden md:inline" aria-hidden="true">
                ·
              </span>
              <span className="text-xs text-[#9B94A6] hidden md:inline truncate max-w-[210px]">
                {statusLine}
              </span>
            </div>

            {/* Center: Calm Deck Look Switcher */}
            <div
              role="radiogroup"
              aria-label="Full screen deck look"
              className="inline-flex items-center p-1 rounded-full bg-white/[0.06] border border-white/[0.08] backdrop-blur-md shrink-0"
            >
              {DECK_OPTIONS.map(({ id, label, Icon }) => {
                const active = deckMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onChangeDeckMode(id)}
                    className={
                      active
                        ? "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#ECE6DC] text-[#141218] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ECE6DC]"
                        : "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-[#ABA4B6] hover:text-[#F1ECE4] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                    }
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden={true} />
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Right: Monitor Fullscreen / Night Comfort / Exit */}
            <div className="flex items-center gap-2 shrink-0">
              {!isNativeFullscreen && fullscreenBlockedByFrame && (
                <span
                  title="This preview pane sits inside a browser frame that blocks full-monitor mode. Press F11 or switch to the standalone POP Studio tab for true full screen."
                  className="hidden xl:inline text-[11px] text-[#9E97AA] whitespace-nowrap mr-1"
                >
                  Press F11 or open standalone tab for monitor view
                </span>
              )}

              {!isNativeFullscreen && !fullscreenBlockedByFrame && onRequestMonitorFullscreen && (
                <button
                  type="button"
                  onClick={onRequestMonitorFullscreen}
                  title="Expand across your full monitor"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.09] text-[#CFC8D8] hover:text-[#F1ECE4] text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                >
                  <Maximize2 className="w-3.5 h-3.5 shrink-0" aria-hidden={true} />
                  <span className="hidden sm:inline">Full Monitor</span>
                </button>
              )}

              <button
                type="button"
                aria-pressed={warmDim}
                onClick={handleToggleWarmDim}
                title={warmDim ? "Switch to Velvet Dark tone" : "Soften glare with Warm Night tint"}
                className={
                  warmDim
                    ? "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-300/18 border border-amber-200/30 text-amber-100 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200/70"
                    : "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.09] text-[#CFC8D8] hover:text-[#F1ECE4] text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                }
              >
                <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden={true} />
                <span className="hidden sm:inline">{warmDim ? "Warm Night" : "Soft Dim"}</span>
              </button>

              <button
                type="button"
                onClick={onExit}
                aria-label="Exit Full Screen mode (Escape)"
                title="Exit Full Screen (Esc / F)"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.12] text-[#F1ECE4] text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              >
                <Minimize2 className="w-3.5 h-3.5 shrink-0" aria-hidden={true} />
                <span>Exit</span>
              </button>
            </div>
          </header>

          {/* Balanced 3-Column Listening Lounge (Left Specs · Center Hero Deck · Right Up Next) */}
          <main
            className={`relative z-10 flex-1 w-full max-w-[1360px] mx-auto px-5 sm:px-8 py-2 flex items-center justify-center min-h-0 overflow-hidden transition-[filter] duration-500 ${
              warmDim ? "brightness-[0.9] sepia-[0.14]" : ""
            }`}
          >
            <div className="w-full grid grid-cols-1 lg:grid-cols-[224px_minmax(0,1fr)_224px] xl:grid-cols-[256px_minmax(0,1fr)_256px] items-center gap-6 xl:gap-12">
              {/* Left Wing: Quiet Pressing Specs & Studio Liner Notes */}
              <aside
                aria-label="Session details and liner notes"
                aria-hidden={controlsIdle}
                className={`hidden lg:flex flex-col text-left transition-opacity duration-700 ease-out ${
                  controlsIdle ? "opacity-0 pointer-events-none" : "opacity-90"
                }`}
              >
                <div className="space-y-3 border-t border-white/[0.08] pt-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[11px] text-[#7E778B]">Hardware</span>
                    <span className="text-xs font-medium text-[#DFD8CE] truncate text-right">
                      {hardwareLabel}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[11px] text-[#7E778B]">On Air</span>
                    <span className="text-xs font-medium text-[#DFD8CE] truncate text-right">
                      {hostsLabel}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[11px] text-[#7E778B]">Pacing</span>
                    <span className="text-xs text-[#B6AFC2] truncate text-right">
                      {pacingLabel}
                    </span>
                  </div>
                  {currentTrack?.genre && (
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[11px] text-[#7E778B]">Genre</span>
                      <span className="text-xs text-[#B6AFC2] truncate text-right">
                        {currentTrack.genre}
                      </span>
                    </div>
                  )}
                </div>

                {/* Quiet Host Liner Note */}
                <div className="mt-5 border-t border-white/[0.08] pt-4 space-y-2.5">
                  <p className="text-[11px] font-medium text-[#7E778B]">
                    {phase === "playing-break" ? "Studio Mic" : "Liner Notes"}
                  </p>
                  {recentHostTurns.length > 0 ? (
                    <div className="space-y-2">
                      {recentHostTurns.map(({ turn, idx }) => {
                        const isLive =
                          phase === "playing-break" && idx === activeTurnIndex;
                        const turnSlot =
                          turn.slot ?? (turn.host === hosts[1].name ? "B" : "A");
                        return (
                          <p
                            key={`${idx}-${turn.host}`}
                            className={`text-xs leading-relaxed line-clamp-3 transition-opacity duration-200 ${
                              isLive
                                ? "text-[#F1ECE4]"
                                : phase === "playing-break"
                                  ? "text-[#8B8498]/70"
                                  : "text-[#B6AFC2]/85"
                            }`}
                          >
                            <span
                              className={
                                turnSlot === "B"
                                  ? "font-semibold text-teal-300/90 mr-1.5"
                                  : "font-semibold text-amber-200/90 mr-1.5"
                              }
                            >
                              {turn.host}
                            </span>
                            <span>{turn.text}</span>
                          </p>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs leading-relaxed text-[#8E8799]">
                      {stationTagline.trim() ||
                        (banterMode === "chill"
                          ? "Uninterrupted vinyl room listening."
                          : "Host commentary appears here between records.")}
                    </p>
                  )}
                </div>
              </aside>

              {/* Centerpiece: Dominant Vinyl / Cassette / CD Hardware + Track Title */}
              <div className="relative flex flex-col items-center text-center min-w-0">
                {/* Soft Plinth Horizon Light Pool */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 top-[56%] -translate-x-1/2 -translate-y-1/2 w-[92%] max-w-[680px] h-[240px] rounded-full blur-[90px] opacity-28 transition-colors duration-700"
                  style={{ backgroundColor: glowColor }}
                />

                <PlayerDeckStage
                  variant="stage"
                  expanded={controlsIdle}
                  stageScale={stageScale}
                  stageHeightPx={stageHeightPx}
                  deckMode={deckMode}
                  onChangeDeckMode={onChangeDeckMode}
                  vinylColorMode={vinylColorMode}
                  discInfo={discInfo}
                  currentTrack={currentTrack}
                  tracks={tracks}
                  currentIndex={currentIndex}
                  hasArt={hasArt}
                  failedArtIds={failedArtIds}
                  onArtError={onArtError}
                  palette={palette}
                  glowColor={glowColor}
                  isPlaying={isPlaying}
                  isRecordSpinning={isRecordSpinning}
                  isDiscPulledOut={isDiscPulledOut}
                  phase={phase}
                  stationName={stationName}
                  stationFrequency={stationFrequency}
                  stationTagline={stationTagline}
                  hosts={hosts}
                  hostFormat={hostFormat}
                  activeHostSlot={activeHostSlot}
                  activeHostName={activeHostName}
                  turns={turns}
                  currentTime={currentTime}
                  duration={duration}
                  progressPercent={progressPercent}
                  prefersReducedMotion={prefersReducedMotion}
                  onTogglePlayPause={onTogglePlayPause}
                  onSkip={onSkip}
                  onJumpToTrack={onJumpToTrack}
                  onSeek={onSeek}
                  cassetteSide={cassetteSide}
                  isFlippingTape={isFlippingTape}
                  onOpenPressingPicker={onOpenPressingPicker}
                  onOpenJCard={onOpenJCard}
                />

                {/* Subtle hairline grounding plane below hardware */}
                <div
                  aria-hidden="true"
                  className="w-full max-w-[460px] h-px bg-gradient-to-r from-transparent via-white/[0.11] to-transparent mb-3.5"
                />

                {/* Calm Track Title, Unboxed Metadata & Always-Visible Groove Progress Rail */}
                <div className="w-full max-w-[540px] px-2">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={`fs-meta-${currentTrack?.id ?? "none"}`}
                      initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                      transition={{ duration: 0.24, ease: "easeOut" }}
                    >
                      <h2 className="font-display text-2xl sm:text-3xl lg:text-[34px] font-semibold tracking-tight text-[#F3EFE8] leading-tight [text-wrap:balance]">
                        {currentTrack?.title ?? displayStation}
                      </h2>
                      {subtitleParts && (
                        <p className="mt-1.5 text-sm sm:text-[15px] text-[#A9A2B5] truncate">
                          {subtitleParts}
                        </p>
                      )}
                    </motion.div>
                  </AnimatePresence>

                  {/* Always-visible Groove Progress Rail */}
                  <div className="mt-4 w-full max-w-[460px] mx-auto">
                    <div className="flex items-center gap-3.5">
                      <span className="text-[11px] font-mono tabular-nums text-[#C9C1D4] w-9 text-right shrink-0">
                        {formatSec(currentTime)}
                      </span>

                      <div className="group relative h-6 flex-1 flex items-center">
                        <div className="relative w-full h-[3px] group-hover:h-[5px] transition-[height] duration-200 rounded-full bg-white/[0.12]">
                          {/* Subtle vinyl band ticks */}
                          {[25, 50, 75].map((tick) => (
                            <span
                              key={tick}
                              aria-hidden="true"
                              className="pointer-events-none absolute top-1/2 -translate-y-1/2 w-px h-2 bg-white/18"
                              style={{ left: `${tick}%` }}
                            />
                          ))}

                          <div
                            className="h-full rounded-full transition-[width] duration-150"
                            style={{
                              width: `${safeProgress}%`,
                              backgroundImage: `linear-gradient(90deg, ${railFromColor}, ${railToColor})`,
                            }}
                          />

                          {/* Luminous stylus playhead bead */}
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-[#F8F5EE] transition-[left,transform] duration-150 group-hover:scale-125"
                            style={{
                              left: `${safeProgress}%`,
                              boxShadow: `0 0 10px ${railToColor}, 0 0 3px rgba(255,255,255,0.9)`,
                              opacity: safeProgress > 0 || isPlaying ? 1 : 0.45,
                            }}
                          />
                        </div>

                        {phase === "playing-track" && duration > 0 && (
                          <input
                            type="range"
                            min={0}
                            max={duration}
                            step={0.25}
                            value={Math.min(currentTime, duration)}
                            onChange={onSeek}
                            aria-label="Seek track position"
                            className="absolute inset-0 w-full opacity-0 cursor-pointer"
                          />
                        )}
                      </div>

                      <span className="text-[11px] font-mono tabular-nums text-[#8E8799] w-9 text-left shrink-0">
                        {formatSec(duration)}
                      </span>
                    </div>

                    <div className="mt-1 min-h-[18px] flex items-center justify-center">
                      <AnimatePresence mode="wait">
                        {activeTurn ? (
                          <motion.p
                            key={`fs-turn-${activeTurnIndex}`}
                            initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
                            transition={{ duration: 0.2 }}
                            className="lg:hidden text-xs text-[#DDD5C7] leading-relaxed line-clamp-2 max-w-md"
                          >
                            <span
                              className={
                                activeHostSlot === "B"
                                  ? "font-semibold text-teal-300 mr-1.5"
                                  : "font-semibold text-amber-200 mr-1.5"
                              }
                            >
                              {activeTurn.host}:
                            </span>
                            <span>{activeTurn.text}</span>
                          </motion.p>
                        ) : phase === "loading-break" ? (
                          <motion.p
                            key="fs-loading-break"
                            initial={prefersReducedMotion ? false : { opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={prefersReducedMotion ? undefined : { opacity: 0 }}
                            className="text-[11px] text-[#9B94A6]"
                          >
                            {statusLine}
                          </motion.p>
                        ) : (
                          <p className="text-[11px] font-mono tabular-nums text-[#7E778B]">
                            {tracks.length > 0
                              ? `Track ${currentIndex + 1} of ${tracks.length}${
                                  duration > 0 ? ` · -${formatSec(remainingSec)} left` : ""
                                }`
                              : displayFreq}
                          </p>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Wing: Quiet Up Next Queue */}
              <aside
                aria-label="Up next in crate"
                aria-hidden={controlsIdle}
                className={`hidden lg:flex flex-col text-left transition-opacity duration-700 ease-out ${
                  controlsIdle ? "opacity-0 pointer-events-none" : "opacity-90"
                }`}
              >
                <div className="border-t border-white/[0.08] pt-4">
                  <div className="flex items-baseline justify-between gap-2 mb-3">
                    <span className="text-[11px] font-medium text-[#7E778B]">
                      Up Next
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-[#7E778B]">
                      {String(currentIndex + 1).padStart(2, "0")} /{" "}
                      {String(Math.max(1, tracks.length)).padStart(2, "0")}
                    </span>
                  </div>

                  {upNextEntries.length > 0 ? (
                    <ul className="divide-y divide-white/[0.06]">
                      {upNextEntries.map(({ track, index }) => (
                        <li key={`${track.id}-${index}`}>
                          <button
                            type="button"
                            onClick={() => onJumpToTrack(index)}
                            className="group w-full py-2 px-1.5 -mx-1.5 rounded-lg flex items-baseline gap-2.5 text-left hover:bg-white/[0.04] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                          >
                            <span className="text-[11px] font-mono tabular-nums text-[#6E677B] group-hover:text-[#A9A2B5] shrink-0">
                              {String(index + 1).padStart(2, "0")}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium text-[#DED7CD] group-hover:text-[#F4EFE8] truncate transition-colors">
                                {track.title}
                              </p>
                              <p className="text-[11px] text-[#847D91] truncate">
                                {track.artist}
                              </p>
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs leading-relaxed text-[#8E8799]">
                      {autoDjEnabled
                        ? "Auto-DJ will spin the next wave automatically."
                        : loopEnabled
                          ? "Crate will loop back to the first record."
                          : "Final record in tonight's crate."}
                    </p>
                  )}
                </div>
              </aside>
            </div>
          </main>

          {/* Quiet Bottom Transport Dock (collapses smoothly so hardware owns the space) */}
          <footer
            aria-hidden={controlsIdle}
            className={`relative z-30 shrink-0 w-full max-w-[540px] mx-auto px-5 overflow-hidden transition-all duration-700 ease-out ${
              controlsIdle
                ? "max-h-0 pt-0 pb-0 opacity-0 pointer-events-none"
                : "max-h-24 pt-1.5 pb-4 sm:pb-6 opacity-100"
            }`}
          >
            {/* Calm Centered Transport */}
            <div className="flex items-center justify-center gap-5 sm:gap-7">
              <button
                type="button"
                onClick={onToggleMute}
                aria-pressed={isMuted}
                aria-label={isMuted ? "Unmute audio (M)" : "Mute audio (M)"}
                title={isMuted ? "Unmute (M)" : "Mute (M)"}
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#A9A2B5] hover:text-[#F1ECE4] hover:bg-white/[0.07] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                {isMuted ? (
                  <VolumeX className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                disabled={tracks.length === 0}
                onClick={onPreviousTrack}
                aria-label="Previous track"
                title="Previous track (←)"
                className="w-10 h-10 rounded-full flex items-center justify-center text-[#DFD8CE] hover:text-[#F6F2EC] hover:bg-white/[0.08] disabled:opacity-35 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <SkipBack className="w-5 h-5 fill-current" aria-hidden="true" />
              </button>

              <button
                type="button"
                disabled={tracks.length === 0 || phase === "loading-break"}
                onClick={onTogglePlayPause}
                aria-label={isPlaying ? "Pause playback (Space)" : "Play playback (Space)"}
                title={isPlaying ? "Pause (Space)" : "Play (Space)"}
                className="w-13 h-13 rounded-full bg-[#ECE6DC] hover:bg-[#F5F0E8] text-[#141218] flex items-center justify-center disabled:opacity-40 shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ECE6DC]"
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 fill-current" aria-hidden="true" />
                ) : (
                  <Play className="w-5 h-5 fill-current translate-x-0.5" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                disabled={tracks.length === 0}
                onClick={onSkip}
                aria-label="Next track"
                title="Next track (→)"
                className="w-10 h-10 rounded-full flex items-center justify-center text-[#DFD8CE] hover:text-[#F6F2EC] hover:bg-white/[0.08] disabled:opacity-35 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <SkipForward className="w-5 h-5 fill-current" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onExit}
                aria-label="Return to studio booth"
                title="Return to Studio Booth (Esc)"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#A9A2B5] hover:text-[#F1ECE4] hover:bg-white/[0.07] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <Minimize2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </footer>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
