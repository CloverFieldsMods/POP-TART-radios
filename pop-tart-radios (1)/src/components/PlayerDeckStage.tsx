import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  CassetteTape,
  Disc,
  Disc3,
  Maximize2,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  SkipForward,
} from "lucide-react";
import type { AlbumPalette } from "../lib/albumPalette";
import type {
  BanterTurn,
  HostDuo,
  HostFormat,
  PlaybackPhase,
  PlayerDeckMode,
  Track,
  VinylColorMode,
} from "../types";

export interface DiscArtInfo {
  discArtUrl: string | null;
  vinylColorHex: string | null;
  vinylColorLabel: string | null;
  pressingFormat: string | null;
  source: "discogs" | "musicbrainz" | null;
}

interface PlayerDeckStageProps {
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
  activeHostSlot: "A" | "B" | null;
  activeHostName: string | null;
  turns: BanterTurn[];
  currentTime: number;
  duration: number;
  progressPercent: number;
  prefersReducedMotion: boolean;
  onTogglePlayPause: () => void;
  onSkip: () => void;
  onJumpToTrack: (index: number) => void;
  onSeek: (event: React.ChangeEvent<HTMLInputElement>) => void;
  isDetached?: boolean;
  onToggleDetach?: () => void;
  variant?: "default" | "stage";
  expanded?: boolean;
  stageScale?: number;
  stageHeightPx?: number;
  onEnterFullscreen?: () => void;
}

function formatSec(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function isLightHexColor(hex: string): boolean {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return false;
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance >= 165;
}

function resolveVinylAppearance(
  mode: VinylColorMode,
  discInfo: DiscArtInfo | null,
  palette: AlbumPalette,
): {
  baseColor: string;
  label: string;
  isLight: boolean;
  isClear: boolean;
} {
  if (mode === "black") {
    return {
      baseColor: "#16121F",
      label: "Classic Black 180g",
      isLight: false,
      isClear: false,
    };
  }
  if (mode === "album") {
    const baseColor = palette.eqMid || "#8B5CF6";
    return {
      baseColor,
      label: "Album-Matched Pressing",
      isLight: isLightHexColor(baseColor),
      isClear: false,
    };
  }
  if (mode === "ruby") {
    return { baseColor: "#9F1239", label: "Ruby Red Vinyl", isLight: false, isClear: false };
  }
  if (mode === "cobalt") {
    return { baseColor: "#1D4ED8", label: "Cobalt Blue Vinyl", isLight: false, isClear: false };
  }
  if (mode === "mint") {
    return { baseColor: "#0F766E", label: "Emerald Mint Vinyl", isLight: false, isClear: false };
  }
  if (mode === "amber") {
    return { baseColor: "#B45309", label: "Gold Amber Vinyl", isLight: false, isClear: false };
  }
  if (mode === "cream") {
    return { baseColor: "#EAE0CC", label: "Bone Cream Vinyl", isLight: true, isClear: false };
  }
  if (mode === "clear") {
    return { baseColor: "#CFE2F4", label: "Crystal Clear Vinyl", isLight: true, isClear: true };
  }

  // "auto": prioritize colored pressing from Discogs / MusicBrainz whenever available, else classic black
  if (discInfo?.vinylColorHex) {
    const hex = discInfo.vinylColorHex.toUpperCase();
    const isClear = hex === "#C9DDF2";
    const isLight = isClear || isLightHexColor(hex);
    return {
      baseColor: hex,
      label: discInfo.vinylColorLabel || "Colored Pressing",
      isLight,
      isClear,
    };
  }

  const rawPressing = discInfo?.pressingFormat?.trim() || "";
  const safeVinylPressing =
    rawPressing && !/\b(cd|compact\s*disc|cassette|tape)\b/i.test(rawPressing)
      ? rawPressing
      : "33⅓ RPM Vinyl";

  return {
    baseColor: "#16121F",
    label: safeVinylPressing,
    isLight: false,
    isClear: false,
  };
}

const DECK_OPTIONS: Array<{
  id: PlayerDeckMode;
  label: string;
  Icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}> = [
  { id: "vinyl", label: "Vinyl", Icon: Disc3 },
  { id: "cassette", label: "Cassette", Icon: CassetteTape },
  { id: "cd", label: "CD", Icon: Disc },
];

export default function PlayerDeckStage({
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
  activeHostSlot,
  activeHostName,
  turns,
  currentTime,
  duration,
  progressPercent,
  prefersReducedMotion,
  onTogglePlayPause,
  onSkip,
  onJumpToTrack,
  onSeek,
  isDetached = false,
  onToggleDetach,
  variant = "default",
  expanded = false,
  stageScale,
  stageHeightPx,
  onEnterFullscreen,
}: PlayerDeckStageProps) {
  const isStage = variant === "stage";
  const safeProgress = Number.isFinite(progressPercent)
    ? Math.max(0, Math.min(100, progressPercent))
    : 0;
  const stageProgressAccent =
    activeHostSlot === "A"
      ? "#FBBF24"
      : activeHostSlot === "B"
        ? "#2DD4BF"
        : palette.progressFrom || palette.accent || "#ECE6DC";
  const vinylArcTheta = -Math.PI / 2 + (safeProgress / 100) * Math.PI;
  const vinylArcDotX = (136 + 131 * Math.cos(vinylArcTheta)).toFixed(2);
  const vinylArcDotY = (136 + 131 * Math.sin(vinylArcTheta)).toFixed(2);
  const vinylTonearmDeg = isRecordSpinning
    ? phase === "playing-track"
      ? 7.5 + (safeProgress / 100) * 14
      : 8.5
    : -10;
  const [discArtFailed, setDiscArtFailed] = useState(false);

  useEffect(() => {
    setDiscArtFailed(false);
  }, [currentTrack?.id, discInfo?.discArtUrl]);

  const vinylAppearance = useMemo(
    () => resolveVinylAppearance(vinylColorMode, discInfo, palette),
    [vinylColorMode, discInfo, palette],
  );

  const effectiveDiscArt =
    !discArtFailed && discInfo?.discArtUrl
      ? discInfo.discArtUrl
      : hasArt && currentTrack?.art
        ? currentTrack.art
        : null;

  const isColoredVinyl =
    vinylAppearance.baseColor !== "#16121F";

  const vinylSurfaceStyle: React.CSSProperties | undefined = isColoredVinyl
    ? {
        background: `
          radial-gradient(
            circle at center,
            rgba(0,0,0,0.16) 36%,
            rgba(255,255,255,0.14) 39%,
            rgba(0,0,0,0.22) 41.5%,
            transparent 42%,
            transparent 56%,
            rgba(0,0,0,0.18) 56.8%,
            transparent 57.6%,
            transparent 74%,
            rgba(0,0,0,0.18) 74.8%,
            transparent 75.6%,
            transparent 93.5%,
            rgba(0,0,0,0.25) 95.5%,
            rgba(255,255,255,0.28) 98.5%,
            rgba(0,0,0,0.32) 100%
          ),
          repeating-radial-gradient(
            circle at center,
            ${vinylAppearance.isLight ? "rgba(40,32,56,0.08)" : "rgba(255,255,255,0.09)"} 0px,
            ${vinylAppearance.isLight ? "rgba(40,32,56,0.08)" : "rgba(255,255,255,0.09)"} 0.7px,
            transparent 0.7px,
            transparent 2.2px
          ),
          ${vinylAppearance.isClear ? "rgba(210, 230, 248, 0.62)" : vinylAppearance.baseColor}
        `,
        backdropFilter: vinylAppearance.isClear ? "blur(6px)" : undefined,
      }
    : undefined;

  const displayStation = stationName.trim() || "POP Studio";
  const displayFreq = stationFrequency.trim() || "98.4 FM";
  const activeTrackNum = String(currentIndex + 1).padStart(2, "0");
  const totalTrackNum = String(Math.max(1, tracks.length)).padStart(2, "0");

  return (
    <div className="w-full flex flex-col items-center">
      {/* Player Deck Look Switcher */}
      {!isStage && (
        <div className="w-full max-w-[440px] mb-5 flex flex-wrap items-center justify-between gap-2">
          <div
            role="radiogroup"
            aria-label="Player deck look"
            className="inline-flex items-center p-1 rounded-full obsidian-dock overflow-x-auto max-w-full"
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
                      ? "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white text-[#111318] shadow-sm text-xs font-semibold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                      : "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-white/75 hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                  }
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden={true} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 min-w-0">
            {deckMode === "vinyl" && (
              <span className="text-[11px] font-medium text-[var(--ps-muted)] truncate max-w-[96px]">
                {vinylAppearance.label}
                {discInfo?.source === "discogs" ? " · Discogs" : ""}
              </span>
            )}
            {deckMode === "cassette" && (
              <span className="text-[11px] font-mono tabular-nums text-[var(--ps-muted)] truncate">
                TYPE II · {activeTrackNum}/{totalTrackNum}
              </span>
            )}
            {deckMode === "cd" && (
              <span className="text-[11px] font-mono tabular-nums text-[var(--ps-muted)] truncate">
                CD-DA · {activeTrackNum}/{totalTrackNum}
              </span>
            )}
            {onToggleDetach && (
              <button
                type="button"
                onClick={onToggleDetach}
                aria-pressed={isDetached}
                title={
                  isDetached
                    ? "Re-attach mini player back into POP Studio"
                    : "Pop out floating mini deck so you can write in another window"
                }
                className={
                  isDetached
                    ? "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[var(--ps-accent)] text-[var(--ps-accent-ink)] text-xs font-semibold shadow-xs whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                    : "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                }
              >
                <PictureInPicture2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{isDetached ? "Detached" : "Detach"}</span>
              </button>
            )}
            {onEnterFullscreen && (
              <button
                type="button"
                onClick={onEnterFullscreen}
                aria-label="Enter Full Screen mode (F)"
                title="Full Screen Showcase Mode (F)"
                className="w-8 h-8 rounded-full liquid-glass-control inline-flex items-center justify-center text-[var(--ps-ink)] shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
              >
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Deck Stage Viewport */}
      <div
        className={
          isStage
            ? "w-full flex items-center justify-center overflow-visible transition-[height] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]"
            : "w-full flex justify-center"
        }
        style={
          isStage && typeof stageHeightPx === "number"
            ? { height: `${stageHeightPx}px` }
            : undefined
        }
      >
        <div
          className={
            isStage
              ? `w-full max-w-[440px] flex justify-center transform-gpu origin-center transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  typeof stageScale === "number"
                    ? ""
                    : expanded
                      ? prefersReducedMotion
                        ? "scale-[1.12] sm:scale-[1.30] lg:scale-[1.40] xl:scale-[1.48]"
                        : "scale-[1.15] sm:scale-[1.36] lg:scale-[1.48] xl:scale-[1.62]"
                      : "scale-[1.06] sm:scale-[1.24] lg:scale-[1.32] xl:scale-[1.40]"
                }`
              : "w-full flex justify-center"
          }
          style={
            isStage && typeof stageScale === "number"
              ? { transform: `scale(${stageScale})` }
              : undefined
          }
        >
      <AnimatePresence mode="wait">
        {deckMode === "vinyl" && (
          <motion.div
            key="deck-vinyl"
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            className={
              isStage
                ? "relative w-full max-w-[430px] h-[248px] sm:h-[300px] flex items-center justify-center"
                : "relative w-full max-w-[430px] h-[248px] sm:h-[300px] mb-6 flex items-center justify-center"
            }
          >
            {/* Soft Album-Matched Ambient Aura Glow */}
            <motion.div
              aria-hidden="true"
              className="absolute inset-4 rounded-full blur-3xl pointer-events-none"
              animate={{
                backgroundColor: glowColor,
                opacity: isStage
                  ? isPlaying
                    ? 0.52
                    : 0.28
                  : isPlaying
                    ? 0.95
                    : 0.48,
                scale: isRecordSpinning ? [1, 1.07, 1] : 1,
              }}
              transition={{
                scale: isRecordSpinning
                  ? { duration: 3.4, repeat: Infinity, ease: "easeInOut" }
                  : { duration: 0.4 },
                backgroundColor: {
                  duration: prefersReducedMotion ? 0 : 0.65,
                },
                opacity: { duration: prefersReducedMotion ? 0 : 0.45 },
              }}
            />

            <div className="relative flex items-center justify-center w-[290px] sm:w-[366px] h-[220px] sm:h-[272px]">
              {/* Peeking 12-inch Vinyl Disc on Machined Strobe Platter */}
              <motion.div
                aria-hidden="true"
                className="absolute right-0 sm:right-2 w-[206px] h-[206px] sm:w-[254px] sm:h-[254px] flex items-center justify-center"
                animate={{
                  x: isDiscPulledOut ? 14 : -48,
                }}
                transition={{
                  type: "spring",
                  stiffness: 170,
                  damping: 24,
                  duration: prefersReducedMotion ? 0 : undefined,
                }}
              >
                <div className="absolute -inset-1 rounded-full turntable-platter-rim opacity-90 border border-white/75 shadow-md" />

                <div
                  style={vinylSurfaceStyle}
                  className={`relative w-full h-full rounded-full vinyl-disc-realistic vinyl-rotor flex items-center justify-center ${
                    isRecordSpinning ? "" : "is-paused"
                  }`}
                >
                  <div className="w-[78px] h-[78px] sm:w-[96px] sm:h-[96px] rounded-full border-[3px] border-white/85 overflow-hidden bg-gradient-to-br from-[var(--ps-accent)] via-[var(--ps-accent-2)] to-[var(--ps-progress-to)] flex items-center justify-center relative shadow-[inset_0_0_0_1px_rgba(33,25,48,0.25)]">
                    {effectiveDiscArt && (
                      <img
                        src={effectiveDiscArt}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() => setDiscArtFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    )}
                    <div className="absolute inset-0 rounded-full ring-1 ring-inset ring-black/15 pointer-events-none" />
                    <div className="absolute w-7 h-7 sm:w-8 sm:h-8 rounded-full border border-white/60 bg-white/25 pointer-events-none" />
                    <div className="absolute w-3.5 h-3.5 rounded-full bg-gradient-to-br from-[#FFFFFF] via-[#D8CEE8] to-[#8C7CA8] border border-[#43345D]/40 shadow-sm" />
                  </div>
                </div>

                <div className="pointer-events-none absolute inset-0 rounded-full vinyl-specular-overlay" />

                {isStage && (
                  <svg
                    viewBox="0 0 272 272"
                    fill="none"
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-[9px] w-[calc(100%+18px)] h-[calc(100%+18px)] z-20"
                  >
                    <path
                      d="M 136 5 A 131 131 0 0 1 136 267"
                      stroke="rgba(255,255,255,0.11)"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                    {[-Math.PI / 4, 0, Math.PI / 4].map((angle, idx) => {
                      const x1 = (136 + 127.5 * Math.cos(angle)).toFixed(1);
                      const y1 = (136 + 127.5 * Math.sin(angle)).toFixed(1);
                      const x2 = (136 + 134.5 * Math.cos(angle)).toFixed(1);
                      const y2 = (136 + 134.5 * Math.sin(angle)).toFixed(1);
                      return (
                        <line
                          key={idx}
                          x1={x1}
                          y1={y1}
                          x2={x2}
                          y2={y2}
                          stroke="rgba(255,255,255,0.22)"
                          strokeWidth="1"
                        />
                      );
                    })}
                    <path
                      d="M 136 5 A 131 131 0 0 1 136 267"
                      pathLength={100}
                      stroke={stageProgressAccent}
                      strokeWidth="2.8"
                      strokeLinecap="round"
                      strokeDasharray={100}
                      strokeDashoffset={100 - safeProgress}
                      style={{
                        transition: prefersReducedMotion ? "none" : "stroke-dashoffset 180ms linear",
                        filter: `drop-shadow(0 0 6px ${stageProgressAccent})`,
                      }}
                    />
                    <circle
                      cx={vinylArcDotX}
                      cy={vinylArcDotY}
                      r="5.5"
                      fill={stageProgressAccent}
                      opacity={safeProgress > 0 ? 0.32 : 0}
                    />
                    <circle
                      cx={vinylArcDotX}
                      cy={vinylArcDotY}
                      r="2.8"
                      fill="#F8F5EE"
                      stroke={stageProgressAccent}
                      strokeWidth="1.5"
                      opacity={safeProgress > 0 || isPlaying ? 1 : 0.45}
                    />
                  </svg>
                )}
              </motion.div>

              {/* Realistic Brushed S-Curve Tonearm */}
              <motion.div
                aria-hidden="true"
                className="hidden sm:block absolute -top-3 -right-7 w-28 h-48 pointer-events-none z-20"
                style={{ transformOrigin: "82px 20px" }}
                animate={{
                  rotate: vinylTonearmDeg,
                }}
                transition={{
                  type: "spring",
                  stiffness: 120,
                  damping: 20,
                  duration: prefersReducedMotion ? 0 : undefined,
                }}
              >
                <svg
                  viewBox="0 0 112 192"
                  fill="none"
                  className="w-full h-full drop-shadow-[0_6px_10px_rgba(18,12,28,0.34)]"
                >
                  <defs>
                    <linearGradient id="tonearmMetal" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#FFFFFF" />
                      <stop offset="50%" stopColor="#D6CEE6" />
                      <stop offset="100%" stopColor="#8A7BA6" />
                    </linearGradient>
                  </defs>
                  <rect
                    x="74"
                    y="3"
                    width="16"
                    height="10"
                    rx="2.5"
                    fill="#6E5F8A"
                    stroke="#4B3E63"
                    strokeWidth="1"
                  />
                  <circle
                    cx="82"
                    cy="20"
                    r="13"
                    fill="#F8F5FD"
                    stroke="#C8BCDF"
                    strokeWidth="1.5"
                  />
                  <circle
                    cx="82"
                    cy="20"
                    r="7"
                    fill="url(#tonearmMetal)"
                    stroke="#6C5E82"
                    strokeWidth="1"
                  />
                  <path
                    d="M82 24 C83 68 89 96 84 118 C80 134 76 142 74 152"
                    stroke="url(#tonearmMetal)"
                    strokeWidth="4.2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M71 155 L63 151"
                    stroke="#8C7CA8"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                  <rect
                    x="65"
                    y="150"
                    width="13"
                    height="23"
                    rx="3"
                    transform="rotate(8 71.5 161.5)"
                    fill="var(--ps-accent)"
                    stroke="#4D3E66"
                    strokeWidth="1.4"
                  />
                  <rect
                    x="67"
                    y="166"
                    width="6"
                    height="6"
                    rx="1"
                    transform="rotate(8 70 169)"
                    fill="#352A4B"
                  />
                  <circle cx="67.5" cy="172.5" r="2" fill="#EC4899" />
                </svg>
              </motion.div>

              {/* Square Album Sleeve */}
              <AnimatePresence mode="wait">
                <motion.div
                  key={currentTrack?.id ?? "empty-sleeve"}
                  initial={
                    prefersReducedMotion
                      ? false
                      : { opacity: 0, x: -12, rotate: -1.5, scale: 0.96 }
                  }
                  animate={{ opacity: 1, x: 0, rotate: 0, scale: 1 }}
                  exit={
                    prefersReducedMotion
                      ? undefined
                      : { opacity: 0, x: 8, scale: 0.96 }
                  }
                  transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                  className="relative z-10 mr-auto w-[212px] h-[212px] sm:w-[260px] sm:h-[260px] rounded-2xl overflow-hidden border border-white/65 bg-white/30 backdrop-blur-md shadow-[0_20px_44px_-8px_var(--ps-shadow)] flex items-center justify-center"
                >
                  <div
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 w-2 bg-gradient-to-r from-white/50 to-transparent pointer-events-none z-10"
                  />

                  {hasArt && currentTrack?.art ? (
                    <img
                      src={currentTrack.art}
                      alt={`${currentTrack.title} by ${currentTrack.artist} cover art`}
                      referrerPolicy="no-referrer"
                      onError={() => {
                        if (currentTrack) onArtError(currentTrack.id);
                      }}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-gradient-to-br from-[var(--ps-accent)] via-[var(--ps-accent-2)] to-[var(--ps-progress-to)]">
                      <Disc3
                        className="w-14 h-14 text-[var(--ps-accent-ink)]/70 mb-3"
                        aria-hidden="true"
                      />
                      <span className="font-display text-base sm:text-lg font-semibold text-[var(--ps-accent-ink)] line-clamp-2">
                        {currentTrack?.title}
                      </span>
                      <span className="text-xs sm:text-sm text-[var(--ps-accent-ink)]/80 mt-1">
                        {currentTrack?.artist}
                      </span>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.div>
        )}

        {deckMode === "cassette" && (() => {
          const safeTapeProgress = Number.isFinite(progressPercent)
            ? Math.max(0, Math.min(100, progressPercent))
            : 0;
          const leftTapeRadius = 52 - (safeTapeProgress / 100) * 23;
          const rightTapeRadius = 29 + (safeTapeProgress / 100) * 23;
          const leftExitX = (116 - leftTapeRadius * 0.96).toFixed(1);
          const leftExitY = (112 - leftTapeRadius * 0.24).toFixed(1);
          const rightEntryX = (264 + rightTapeRadius * 0.96).toFixed(1);
          const rightEntryY = (112 + rightTapeRadius * 0.16).toFixed(1);
          const shellTint = palette.accent || "#F48FB1";

          return (
            <motion.div
              key="deck-cassette"
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.2 }}
              className={
                isStage
                  ? "relative w-full max-w-[430px] h-[248px] sm:h-[300px] flex items-center justify-center"
                  : "relative w-full max-w-[430px] h-[248px] sm:h-[300px] mb-6 flex items-center justify-center"
              }
            >
              {/* Ambient Album Glow Behind Cassette */}
              <motion.div
                aria-hidden="true"
                className="absolute inset-4 rounded-full blur-3xl pointer-events-none"
                animate={{
                  backgroundColor: glowColor,
                  opacity: isStage
                    ? isPlaying
                      ? 0.5
                      : 0.26
                    : isPlaying
                      ? 0.92
                      : 0.45,
                }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.5 }}
              />

              {/* Realistic 1.58:1 Translucent Polycarbonate Cassette Shell */}
              <div
                className="relative w-full max-w-[408px] aspect-[380/236] rounded-[14px] overflow-hidden shadow-[0_22px_46px_-10px_rgba(16,12,28,0.42),inset_0_1px_1px_rgba(255,255,255,0.88),inset_0_-2px_4px_rgba(0,0,0,0.18)] border text-left"
                style={{
                  borderColor: `color-mix(in srgb, ${shellTint} 55%, rgba(255,255,255,0.8))`,
                  background: `linear-gradient(155deg, color-mix(in srgb, ${shellTint} 26%, rgba(255,255,255,0.78)) 0%, color-mix(in srgb, ${shellTint} 16%, rgba(244,240,248,0.62)) 52%, color-mix(in srgb, ${shellTint} 28%, rgba(226,220,236,0.72)) 100%)`,
                }}
              >
                    {/* Internal Molded Acrylic Ribs, Tape Pancakes, Guide Rollers & Tape Ribbon */}
                    <svg
                      viewBox="0 0 380 236"
                      fill="none"
                      aria-hidden="true"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    >
                      <defs>
                        <radialGradient id="tapeSpoolGrad" cx="50%" cy="50%" r="50%">
                          <stop offset="38%" stopColor="#1A1113" />
                          <stop offset="68%" stopColor="#2E2023" />
                          <stop offset="88%" stopColor="#231618" />
                          <stop offset="100%" stopColor="#140D0E" />
                        </radialGradient>
                        <linearGradient id="cassetteRib" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="rgba(255,255,255,0.65)" />
                          <stop offset="100%" stopColor="rgba(40,28,48,0.22)" />
                        </linearGradient>
                      </defs>

                      {/* Inner Molded Clear Shell Perimeter Frame */}
                      <rect
                        x="8"
                        y="8"
                        width="364"
                        height="220"
                        rx="8"
                        stroke="rgba(255,255,255,0.55)"
                        strokeWidth="1.2"
                      />
                      <rect
                        x="14"
                        y="18"
                        width="352"
                        height="156"
                        rx="6"
                        stroke="rgba(48,32,56,0.16)"
                        strokeWidth="1"
                        fill="rgba(255,255,255,0.1)"
                      />
                      {/* Top Molded Alignment Notch */}
                      <path
                        d="M178 18 L190 31 L202 18"
                        fill="rgba(255,255,255,0.42)"
                        stroke="rgba(48,32,56,0.16)"
                        strokeWidth="1"
                      />

                      {/* Left & Right Magnetic Tape Pancakes with Concentric Oxide Grooves */}
                      <g>
                        <circle
                          cx="116"
                          cy="112"
                          r={leftTapeRadius}
                          fill="url(#tapeSpoolGrad)"
                          stroke="rgba(20,12,15,0.85)"
                          strokeWidth="1.2"
                        />
                        <circle
                          cx="116"
                          cy="112"
                          r={Math.max(25, leftTapeRadius - 6)}
                          stroke="rgba(255,255,255,0.08)"
                          strokeWidth="0.9"
                        />
                        <circle
                          cx="116"
                          cy="112"
                          r={Math.max(25, leftTapeRadius - 13)}
                          stroke="rgba(255,255,255,0.07)"
                          strokeWidth="0.9"
                        />
                      </g>

                      <g>
                        <circle
                          cx="264"
                          cy="112"
                          r={rightTapeRadius}
                          fill="url(#tapeSpoolGrad)"
                          stroke="rgba(20,12,15,0.85)"
                          strokeWidth="1.2"
                        />
                        <circle
                          cx="264"
                          cy="112"
                          r={Math.max(25, rightTapeRadius - 6)}
                          stroke="rgba(255,255,255,0.08)"
                          strokeWidth="0.9"
                        />
                        <circle
                          cx="264"
                          cy="112"
                          r={Math.max(25, rightTapeRadius - 12)}
                          stroke="rgba(255,255,255,0.07)"
                          strokeWidth="0.9"
                        />
                      </g>

                      {/* Continuous Magnetic Tape Ribbon Path */}
                      <path
                        d={`M ${leftExitX} ${leftExitY} Q 34 132 28 196 A 10 10 0 0 0 38 208 L 106 214 L 274 214 L 342 208 A 10 10 0 0 0 352 196 Q 348 152 ${rightEntryX} ${rightEntryY}`}
                        stroke="#26181A"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                        opacity="0.88"
                      />

                      {/* Corner Translucent Guide Rollers */}
                      {[34, 346].map((gx) => (
                        <g key={gx}>
                          <circle
                            cx={gx}
                            cy="198"
                            r="12"
                            fill="rgba(255,255,255,0.34)"
                            stroke="rgba(60,40,65,0.22)"
                            strokeWidth="1"
                          />
                          <circle
                            cx={gx}
                            cy="198"
                            r="6.5"
                            fill="rgba(255,255,255,0.68)"
                            stroke="rgba(60,40,65,0.28)"
                            strokeWidth="1"
                          />
                          <circle cx={gx} cy="198" r="2.2" fill="#5A4B63" />
                        </g>
                      ))}

                      {/* Bottom Trapezoid Magnetic Head Bridge */}
                      <path
                        d="M94 236 L108 188 L272 188 L286 236 Z"
                        fill="rgba(255,255,255,0.3)"
                        stroke="rgba(50,34,58,0.28)"
                        strokeWidth="1.2"
                      />
                      <path
                        d="M114 236 L124 202 L256 202 L266 236"
                        stroke="rgba(255,255,255,0.72)"
                        strokeWidth="1.2"
                      />

                      {/* Capstan Guide Holes & Locator Pins */}
                      <circle
                        cx="144"
                        cy="218"
                        r="6.5"
                        fill="#1E1A22"
                        stroke="rgba(255,255,255,0.55)"
                        strokeWidth="1.2"
                      />
                      <circle
                        cx="236"
                        cy="218"
                        r="6.5"
                        fill="#1E1A22"
                        stroke="rgba(255,255,255,0.55)"
                        strokeWidth="1.2"
                      />
                      <circle cx="164" cy="222" r="3" fill="#2A2430" />
                      <circle cx="216" cy="222" r="3" fill="#2A2430" />

                      {/* Copper Spring & Felt Pressure Pad + Active Magnetic Head */}
                      <rect
                        x="178"
                        y="224"
                        width="24"
                        height="5"
                        rx="1"
                        fill="#B8734B"
                      />
                      <rect
                        x="183"
                        y="219"
                        width="14"
                        height="5"
                        rx="1"
                        fill={isRecordSpinning ? "var(--ps-progress-from)" : "#4A4352"}
                      />

                      {/* 5 Dark Phillips Shell Screws (4 Corners + Center Head Bridge) */}
                      {[
                        [18, 18],
                        [362, 18],
                        [18, 218],
                        [362, 218],
                        [190, 204],
                      ].map(([sx, sy], idx) => (
                        <g key={idx}>
                          <circle
                            cx={sx}
                            cy={sy}
                            r="5.2"
                            fill="#19161D"
                            stroke="rgba(255,255,255,0.45)"
                            strokeWidth="0.9"
                          />
                          <path
                            d={`M ${sx - 2.6} ${sy} L ${sx + 2.6} ${sy} M ${sx} ${sy - 2.6} L ${sx} ${sy + 2.6}`}
                            stroke="#4B4454"
                            strokeWidth="1.1"
                            strokeLinecap="round"
                          />
                        </g>
                      ))}
                    </svg>

                    {/* Top Recessed Translucent Track Label Strip (keeps reels & tape path visible) */}
                    <div className="relative z-10 mx-7 mt-2.5 rounded-lg border border-black/15 bg-white/84 backdrop-blur-sm px-2.5 py-1.5 flex items-center gap-2.5 shadow-sm">
                      <div className="w-8 h-8 rounded-md overflow-hidden border border-black/15 bg-black/10 shrink-0 flex items-center justify-center">
                        {hasArt && currentTrack?.art ? (
                          <img
                            src={currentTrack.art}
                            alt={`${currentTrack.title} cassette label art`}
                            referrerPolicy="no-referrer"
                            onError={() => {
                              if (currentTrack) onArtError(currentTrack.id);
                            }}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <CassetteTape
                            className="w-4 h-4 text-[#1A181D]/65"
                            aria-hidden="true"
                          />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 text-[9px] font-mono text-[#1A181D]/65">
                          <span className="font-bold tracking-wider uppercase truncate">
                            SIDE A · {displayFreq}
                          </span>
                          <span className="font-semibold tabular-nums shrink-0">
                            C-90 · {activeTrackNum}/{totalTrackNum}
                          </span>
                        </div>
                        <p className="font-display text-xs font-bold text-[#141216] truncate leading-tight">
                          {currentTrack?.title ?? displayStation}
                        </p>
                        <p className="text-[10px] font-medium text-[#1A181D]/70 truncate leading-tight">
                          {phase === "playing-break" && activeHostName
                            ? `On Mic: ${activeHostName}`
                            : currentTrack?.artist ?? displayStation}
                        </p>
                      </div>
                    </div>

                    {isStage && (
                      <div
                        aria-hidden="true"
                        className="relative z-10 mx-7 mt-1.5 h-[2.5px] rounded-full bg-black/15 overflow-hidden"
                      >
                        <div
                          className="h-full rounded-full transition-[width] duration-150"
                          style={{
                            width: `${safeProgress}%`,
                            backgroundColor: stageProgressAccent,
                            boxShadow: `0 0 8px ${stageProgressAccent}`,
                          }}
                        />
                      </div>
                    )}

                    {/* Dual Precision 6-Tooth Rotating Drive Hubs (positioned directly over SVG tape pancakes) */}
                    {[
                      { leftPct: "30.5%", label: "supply" },
                      { leftPct: "69.5%", label: "takeup" },
                    ].map((hub) => (
                      <div
                        key={hub.label}
                        aria-hidden="true"
                        style={{ left: hub.leftPct, top: "47.5%" }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-[50px] h-[50px] sm:w-[56px] sm:h-[56px] flex items-center justify-center pointer-events-none z-10"
                      >
                        <div
                          className={`relative w-full h-full rounded-full border-[3px] border-white/90 bg-white/18 shadow-[inset_0_0_0_2px_rgba(40,26,48,0.22),0_1px_4px_rgba(0,0,0,0.3)] flex items-center justify-center vinyl-rotor ${
                            isRecordSpinning ? "" : "is-paused"
                          }`}
                        >
                          {/* Index Notch on Outer Hub Collar */}
                          <span className="absolute -right-1 top-1/2 -translate-y-1/2 w-1.5 h-3 rounded-xs bg-white/85 border border-black/25" />

                          {/* 6 Inner Drive Spline Teeth */}
                          {[0, 60, 120, 180, 240, 300].map((deg) => (
                            <span
                              key={deg}
                              className="absolute w-1.5 h-2.5 bg-[#19151E] rounded-[1px]"
                              style={{
                                transform: `rotate(${deg}deg) translateY(-13px)`,
                              }}
                            />
                          ))}

                          {/* Precision Center Spindle Bore */}
                          <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-[#C7C2CE]/90 border border-black/25 shadow-inner flex items-center justify-center">
                            <span className="w-2.5 h-2.5 rounded-full bg-[#19151E]/85" />
                          </span>
                        </div>
                      </div>
                    ))}

                    {/* Clear Polycarbonate Specular Glass Reflection */}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 pointer-events-none z-20"
                      style={{
                        background:
                          "linear-gradient(122deg, rgba(255,255,255,0.26) 0%, rgba(255,255,255,0.04) 36%, transparent 40%, rgba(255,255,255,0.1) 68%, transparent 74%)",
                      }}
                    />
                  </div>
            </motion.div>
          );
        })()}

        {deckMode === "cd" && (() => {
          const safeProgress = Number.isFinite(progressPercent)
            ? Math.max(0, Math.min(100, progressPercent))
            : 0;
          const cdAccent = palette.progressFrom || palette.accent || "#7C66F5";

          return (
            <motion.div
              key="deck-cd"
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.2 }}
              className={
                isStage
                  ? "relative w-full max-w-[440px] h-[248px] sm:h-[300px] flex items-center justify-center"
                  : "relative w-full max-w-[440px] h-[248px] sm:h-[300px] mb-6 flex items-center justify-center"
              }
            >
              {/* Soft Album-Matched Ambient Aura */}
              <motion.div
                aria-hidden="true"
                className="absolute inset-5 rounded-full blur-3xl pointer-events-none"
                animate={{
                  backgroundColor: glowColor,
                  opacity: isStage
                    ? isPlaying
                      ? 0.5
                      : 0.26
                    : isPlaying
                      ? 0.9
                      : 0.44,
                }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.5 }}
              />

              {/* Anodized Aluminum & Smoked-Acrylic Top-Loading CD Player */}
              <div
                className="relative w-full max-w-[426px] rounded-[22px] p-3 sm:p-3.5 shadow-[0_24px_48px_-12px_rgba(16,12,28,0.42),inset_0_1px_0_rgba(255,255,255,0.9),inset_0_-2px_4px_rgba(0,0,0,0.14)] border border-white/75 text-left"
                style={{
                  background:
                    "linear-gradient(155deg, #F6F7FA 0%, #E5E8F0 46%, #D6DBE6 100%)",
                }}
              >
                {/* Brushed Aluminum Micro-Grain Texture */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-[22px] opacity-35"
                  style={{
                    backgroundImage:
                      "repeating-linear-gradient(90deg, rgba(255,255,255,0.18) 0px, rgba(255,255,255,0.18) 1px, rgba(0,0,0,0.025) 1px, rgba(0,0,0,0.025) 2px)",
                  }}
                />

                {/* Recessed Smoked-Acrylic Lid + Control Console Split */}
                <div className="relative z-10 flex items-stretch gap-3 sm:gap-3.5">
                  {/* Left: Recessed Circular Top-Loading Optical Disc Bay */}
                  <div className="relative w-[178px] h-[178px] sm:w-[218px] sm:h-[218px] shrink-0 rounded-[18px] border border-black/15 bg-gradient-to-br from-[#1C1E26] via-[#12141B] to-[#0B0D12] p-2 sm:p-2.5 shadow-[inset_0_4px_14px_rgba(0,0,0,0.75),0_1px_0_rgba(255,255,255,0.7)] flex items-center justify-center overflow-hidden">
                    {/* Optical Well Machined Floor Ring */}
                    <div
                      aria-hidden="true"
                      className="absolute inset-2.5 rounded-full border border-white/10 bg-[radial-gradient(circle_at_center,#1D202A_0%,#0E1016_72%,#08090D_100%)]"
                    />

                    {isStage && (
                      <svg
                        viewBox="0 0 220 220"
                        fill="none"
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-1.5 w-[calc(100%-12px)] h-[calc(100%-12px)] z-20 -rotate-90"
                      >
                        <circle
                          cx="110"
                          cy="110"
                          r="103"
                          stroke="rgba(255,255,255,0.08)"
                          strokeWidth="2.2"
                        />
                        <circle
                          cx="110"
                          cy="110"
                          r="103"
                          pathLength={100}
                          stroke={stageProgressAccent}
                          strokeWidth="2.6"
                          strokeLinecap="round"
                          strokeDasharray={100}
                          strokeDashoffset={100 - safeProgress}
                          style={{
                            transition: prefersReducedMotion ? "none" : "stroke-dashoffset 180ms linear",
                            filter: `drop-shadow(0 0 5px ${stageProgressAccent})`,
                          }}
                        />
                      </svg>
                    )}

                    {/* Exposed Optical Laser Pickup Sled & Glow */}
                    <div
                      aria-hidden="true"
                      className="absolute bottom-7 right-5 w-14 h-2.5 rounded-full bg-[#242834] border border-white/15 flex items-center justify-start px-1.5 z-0 transition-transform duration-200"
                      style={{
                        transform: `rotate(-38deg) translateX(${((safeProgress / 100) * 7).toFixed(1)}px)`,
                      }}
                    >
                      <span
                        className="w-2 h-2 rounded-full transition-all duration-300"
                        style={{
                          backgroundColor: isRecordSpinning ? cdAccent : "#4B5563",
                          boxShadow: isRecordSpinning
                            ? `0 0 10px ${cdAccent}, 0 0 4px #FFFFFF`
                            : "none",
                        }}
                      />
                    </div>

                    {/* Spinning 120mm Compact Disc */}
                    <motion.div
                      aria-hidden="true"
                      animate={{
                        scale: isDiscPulledOut ? 1.02 : 0.96,
                        y: isDiscPulledOut ? 0 : 3,
                      }}
                      transition={{
                        type: "spring",
                        stiffness: 190,
                        damping: 22,
                        duration: prefersReducedMotion ? 0 : undefined,
                      }}
                      className="relative w-[154px] h-[154px] sm:w-[190px] sm:h-[190px] flex items-center justify-center z-10"
                    >
                      <div
                        className={`relative w-full h-full rounded-full cd-disc-iridescent vinyl-rotor flex items-center justify-center ${
                          isRecordSpinning ? "" : "is-paused"
                        }`}
                      >
                        {/* Silk-Screened Top Disc Label (keeps polycarbonate inner clamping ring clear) */}
                        {effectiveDiscArt && (
                          <div
                            className="absolute inset-[8px] rounded-full overflow-hidden opacity-90 border border-white/55"
                            style={{
                              WebkitMaskImage:
                                "radial-gradient(circle at center, transparent 0 31%, black 32% 100%)",
                              maskImage:
                                "radial-gradient(circle at center, transparent 0 31%, black 32% 100%)",
                            }}
                          >
                            <img
                              src={effectiveDiscArt}
                              alt=""
                              referrerPolicy="no-referrer"
                              onError={() => setDiscArtFailed(true)}
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute inset-0 bg-gradient-to-tr from-white/15 via-transparent to-white/20 mix-blend-screen" />
                          </div>
                        )}

                        {/* Mirror Matrix Ring & Etched Polycarbonate Clamping Band */}
                        <div className="relative z-10 w-[58px] h-[58px] sm:w-[68px] sm:h-[68px] rounded-full border border-white/80 bg-white/30 backdrop-blur-[2px] flex items-center justify-center shadow-[inset_0_0_0_4px_rgba(255,255,255,0.42)]">
                          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-slate-500/45 bg-gradient-to-br from-[#F8FAFC] via-[#D8DEE8] to-[#94A3B8] flex items-center justify-center shadow-[0_2px_6px_rgba(0,0,0,0.45)]">
                            {/* Magnetic Center Spindle Puck */}
                            <div className="w-4 h-4 rounded-full bg-[#181A22] border border-white/75 shadow-inner flex items-center justify-center">
                              <span
                                className="w-1.5 h-1.5 rounded-full"
                                style={{
                                  backgroundColor: isRecordSpinning ? cdAccent : "#64748B",
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Rotating Anisotropic CD Prism Glint */}
                      <div className="pointer-events-none absolute inset-0 rounded-full vinyl-specular-overlay opacity-75" />
                    </motion.div>

                    {/* Hinged Smoked-Clear Acrylic Dust Cover Reflection */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-[18px] z-20"
                      style={{
                        background:
                          "linear-gradient(126deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.03) 34%, transparent 38%, rgba(255,255,255,0.09) 70%, transparent 75%)",
                        boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.22)",
                      }}
                    />

                    {/* Top Acrylic Hinge Pins */}
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 left-4 w-4 h-1 rounded-full bg-white/35 z-20"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-4 w-4 h-1 rounded-full bg-white/35 z-20"
                    />
                  </div>

                  {/* Right: Brushed Aluminum Faceplate, OLED Readout & Tactile Transport */}
                  <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                    {/* Etched Chassis Header */}
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <span className="font-mono text-[10px] font-semibold tracking-wider text-[#2B303C]/80 uppercase truncate">
                        {displayStation}
                      </span>
                      <span className="font-mono text-[10px] tabular-nums text-[#4E5566]">
                        44.1 kHz
                      </span>
                    </div>

                    {/* Dark Smoked-Glass OLED Readout */}
                    <div className="my-2 rounded-xl border border-black/25 bg-gradient-to-b from-[#131620] to-[#0B0D14] p-2.5 sm:p-3 shadow-[inset_0_2px_8px_rgba(0,0,0,0.8),0_1px_0_rgba(255,255,255,0.75)] flex flex-col justify-between flex-1">
                      <div className="flex items-center justify-between gap-2 font-mono text-[10px] tabular-nums">
                        <span
                          className="font-semibold tracking-wide"
                          style={{ color: cdAccent }}
                        >
                          {phase === "playing-break"
                            ? "ON MIC"
                            : isPlaying
                              ? "PLAYING"
                              : "STANDBY"}
                        </span>
                        <span className="text-white/65">
                          TRK {activeTrackNum}/{totalTrackNum}
                        </span>
                      </div>

                      <div className="my-1.5 min-w-0">
                        <p className="font-display text-xs sm:text-sm font-bold text-white leading-snug line-clamp-2">
                          {currentTrack?.title ?? displayStation}
                        </p>
                        <p className="text-[11px] text-white/68 truncate mt-0.5">
                          {phase === "playing-break" && activeHostName
                            ? activeHostName
                            : currentTrack?.artist ?? "Load disc"}
                        </p>
                      </div>

                      {/* Scrubber & Time Readout */}
                      <div className="pt-1">
                        <div className="relative h-2 flex items-center">
                          <div className="w-full h-1 rounded-full bg-white/15 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-[width] duration-150"
                              style={{
                                width: `${safeProgress}%`,
                                backgroundColor: cdAccent,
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
                              aria-label="CD track scrubber"
                              className="absolute inset-0 w-full opacity-0 cursor-pointer"
                            />
                          )}
                        </div>
                        <div className="mt-1 flex items-center justify-between font-mono text-[10px] tabular-nums text-white/60">
                          <span>{formatSec(currentTime)}</span>
                          <span>{formatSec(duration)}</span>
                        </div>
                      </div>
                    </div>

                    {/* Milled Aluminum Transport Keys */}
                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => onJumpToTrack(Math.max(0, currentIndex - 1))}
                        disabled={currentIndex === 0}
                        aria-label="Previous CD track"
                        className="h-9 flex-1 rounded-xl border border-black/15 bg-gradient-to-b from-white to-[#DDE1EA] hover:brightness-102 active:translate-y-px disabled:opacity-40 text-[#1A1D24] flex items-center justify-center shadow-[0_2px_4px_rgba(15,18,28,0.14),inset_0_1px_0_rgba(255,255,255,0.9)] transition-all"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        onClick={onTogglePlayPause}
                        disabled={phase === "loading-break"}
                        aria-label={isPlaying ? "Pause CD" : "Play CD"}
                        className="h-9 flex-[1.4] rounded-xl border border-black/20 font-semibold text-xs flex items-center justify-center gap-1.5 shadow-[0_3px_8px_rgba(15,18,28,0.22),inset_0_1px_0_rgba(255,255,255,0.25)] active:translate-y-px disabled:opacity-45 transition-all"
                        style={{
                          backgroundColor: "var(--ps-accent)",
                          color: "var(--ps-accent-ink)",
                        }}
                      >
                        {isPlaying ? (
                          <Pause className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current translate-x-0.5" aria-hidden="true" />
                        )}
                        <span>{isPlaying ? "Pause" : "Play"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={onSkip}
                        aria-label="Next CD track"
                        className="h-9 flex-1 rounded-xl border border-black/15 bg-gradient-to-b from-white to-[#DDE1EA] hover:brightness-102 active:translate-y-px text-[#1A1D24] flex items-center justify-center shadow-[0_2px_4px_rgba(15,18,28,0.14),inset_0_1px_0_rgba(255,255,255,0.9)] transition-all"
                      >
                        <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          );
        })()}
      </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
