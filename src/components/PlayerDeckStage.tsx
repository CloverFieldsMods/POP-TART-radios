import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Car,
  CassetteTape,
  Disc,
  Disc3,
  ListMusic,
  Mic,
  Pause,
  Play,
  Radio,
  RotateCcw,
  SkipForward,
  Wifi,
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
}

function formatClockTime(): string {
  const now = new Date();
  return now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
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

  return {
    baseColor: "#16121F",
    label: discInfo?.pressingFormat || "33⅓ RPM Vinyl",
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
  { id: "radio", label: "Radio LCD", Icon: Radio },
  { id: "carplay", label: "CarPlay", Icon: Car },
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
}: PlayerDeckStageProps) {
  const [carplayTab, setCarplayTab] = useState<"now" | "queue" | "booth">("now");
  const [discArtFailed, setDiscArtFailed] = useState(false);
  const [clockLabel, setClockLabel] = useState(formatClockTime);

  useEffect(() => {
    setDiscArtFailed(false);
  }, [currentTrack?.id, discInfo?.discArtUrl]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setClockLabel(formatClockTime());
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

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
  const tuningMhz = (88.5 + ((currentIndex % 12) * 1.6)).toFixed(1);
  const needlePercent = Math.min(
    94,
    Math.max(8, ((parseFloat(tuningMhz) - 88) / 20) * 100),
  );

  return (
    <div className="w-full flex flex-col items-center">
      {/* Player Deck Look Switcher */}
      <div className="w-full max-w-[440px] mb-5 flex flex-wrap items-center justify-between gap-2">
        <div
          role="radiogroup"
          aria-label="Player deck look"
          className="inline-flex items-center p-0.5 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] border border-[var(--ps-border)] overflow-x-auto"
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
                    ? "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg liquid-glass-control text-xs font-semibold text-[var(--ps-ink)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                    : "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                }
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden={true} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {deckMode === "vinyl" && (
          <span className="text-[11px] font-medium text-[var(--ps-muted)] truncate max-w-[160px]">
            {vinylAppearance.label}
            {discInfo?.source === "discogs" ? " · Discogs" : ""}
          </span>
        )}
        {deckMode === "cassette" && (
          <span className="text-[11px] font-mono tabular-nums text-[var(--ps-muted)]">
            TYPE II · SIDE A · {activeTrackNum}/{totalTrackNum}
          </span>
        )}
        {deckMode === "cd" && (
          <span className="text-[11px] font-mono tabular-nums text-[var(--ps-muted)]">
            CD-DA · {activeTrackNum}/{totalTrackNum}
            {discInfo?.source ? ` · ${discInfo.source === "discogs" ? "Discogs" : "Archive"}` : ""}
          </span>
        )}
      </div>

      {/* Deck Stage Viewport */}
      <AnimatePresence mode="wait">
        {deckMode === "vinyl" && (
          <motion.div
            key="deck-vinyl"
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            className="relative w-full max-w-[430px] h-[248px] sm:h-[300px] mb-6 flex items-center justify-center"
          >
            {/* Soft Album-Matched Ambient Aura Glow */}
            <motion.div
              aria-hidden="true"
              className="absolute inset-4 rounded-full blur-3xl pointer-events-none"
              animate={{
                backgroundColor: glowColor,
                opacity: isPlaying ? 0.95 : 0.48,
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
              </motion.div>

              {/* Realistic Brushed S-Curve Tonearm */}
              <motion.div
                aria-hidden="true"
                className="hidden sm:block absolute -top-2 -right-3 w-28 h-48 pointer-events-none z-20"
                style={{ transformOrigin: "82px 20px" }}
                animate={{
                  rotate: isRecordSpinning ? 25 : 2,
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
                    d="M82 24 C81 68 86 94 74 118 C64 136 53 142 47 154"
                    stroke="url(#tonearmMetal)"
                    strokeWidth="4.2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M44 156 L36 151"
                    stroke="#8C7CA8"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                  <rect
                    x="36"
                    y="150"
                    width="14"
                    height="24"
                    rx="3"
                    transform="rotate(28 43 162)"
                    fill="var(--ps-accent)"
                    stroke="#4D3E66"
                    strokeWidth="1.4"
                  />
                  <rect
                    x="38"
                    y="167"
                    width="6"
                    height="6"
                    rx="1"
                    transform="rotate(28 41 170)"
                    fill="#352A4B"
                  />
                  <circle cx="38" cy="173" r="2" fill="#EC4899" />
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

        {deckMode === "cassette" && (
          <motion.div
            key="deck-cassette"
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            className="relative w-full max-w-[448px] h-[258px] sm:h-[300px] mb-6 flex items-center justify-center"
          >
            {/* Ambient Album Glow Behind Deck */}
            <motion.div
              aria-hidden="true"
              className="absolute inset-6 rounded-3xl blur-3xl pointer-events-none"
              animate={{
                backgroundColor: glowColor,
                opacity: isPlaying ? 0.85 : 0.42,
              }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.5 }}
            />

            {/* Brushed Aluminum & Charcoal Analog Cassette Deck Chassis */}
            <div className="relative w-full max-w-[432px] rounded-2xl border border-white/50 bg-gradient-to-b from-[#2B2B32] via-[#1C1C22] to-[#131318] p-3.5 sm:p-4 shadow-[0_24px_48px_-14px_rgba(10,8,20,0.6),inset_0_1px_0_rgba(255,255,255,0.22)] text-left">
              {/* Top Deck Bezel & VU / Tape Counter Row */}
              <div className="flex items-center justify-between gap-2 mb-2.5 px-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono tracking-wider text-white/70">
                    STUDIO DECK · CrO₂
                  </span>
                </div>
                <div className="flex items-center gap-2.5 text-[10px] font-mono tabular-nums">
                  <span className="text-amber-300/90">
                    {phase === "playing-break"
                      ? "MIC"
                      : isRecordSpinning
                        ? "PLAY"
                        : "PAUSE"}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-black/55 border border-white/10 text-amber-200/90">
                    {formatSec(currentTime)} / {formatSec(duration)}
                  </span>
                </div>
              </div>

              {/* Translucent Acrylic Cassette Transport Well */}
              <div className="relative rounded-xl border border-white/15 bg-gradient-to-b from-[#0E0E13] to-[#17171F] p-3 sm:p-3.5 shadow-[inset_0_3px_14px_rgba(0,0,0,0.85)]">
                {/* Physical Cassette Shell */}
                <div
                  className="relative rounded-xl border border-white/25 overflow-hidden shadow-[0_10px_24px_rgba(0,0,0,0.65)]"
                  style={{
                    background:
                      "linear-gradient(165deg, #272730 0%, #191920 55%, #121218 100%)",
                  }}
                >
                  {/* Corner Cassette Screws */}
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 left-1.5 w-2 h-2 rounded-full bg-white/20 border border-black/50"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-white/20 border border-black/50"
                  />

                  {/* Printed Album / Show Label Strip */}
                  <div
                    className="mx-3 mt-2.5 rounded-lg border border-black/25 overflow-hidden shadow-inner"
                    style={{
                      background: `linear-gradient(135deg, ${palette.accent} 0%, ${palette.eqMid || palette.progressTo} 100%)`,
                    }}
                  >
                    <div className="bg-[#F6F2EA] text-[#1A181D] px-2.5 py-2 flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-md overflow-hidden border border-black/15 bg-black/10 shrink-0 flex items-center justify-center">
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
                            className="w-4 h-4 text-[#1A181D]/60"
                            aria-hidden="true"
                          />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[9px] font-mono font-bold tracking-wider text-[#1A181D]/65 uppercase">
                            SIDE A · {displayFreq}
                          </span>
                          <span className="text-[9px] font-mono font-semibold text-[#1A181D]/60 tabular-nums">
                            {activeTrackNum}/{totalTrackNum}
                          </span>
                        </div>
                        <p className="font-display text-xs sm:text-sm font-bold text-[#141216] truncate leading-tight">
                          {currentTrack?.title ?? displayStation}
                        </p>
                        <p className="text-[10px] font-medium text-[#1A181D]/70 truncate">
                          {phase === "playing-break" && activeHostName
                            ? `On Mic: ${activeHostName}`
                            : currentTrack?.artist ?? displayStation}
                        </p>
                      </div>
                    </div>
                    <div
                      aria-hidden="true"
                      className="h-1.5 w-full opacity-90"
                      style={{
                        background: `linear-gradient(90deg, ${palette.eqLow}, ${palette.eqMid}, ${palette.eqHigh})`,
                      }}
                    />
                  </div>

                  {/* Center Magnetic Tape Window with Dual Spoked Reels */}
                  <div className="mx-5 my-2.5 rounded-lg border border-white/15 bg-[#0A0A0E] px-4 py-2.5 flex items-center justify-between gap-3 relative overflow-hidden">
                    {/* Visible Magnetic Tape Bridge */}
                    <div
                      aria-hidden="true"
                      className="absolute inset-x-10 top-1/2 -translate-y-1/2 h-2.5 bg-[#1B1312] border-y border-white/10 opacity-85"
                    />

                    {/* Left Supply Reel (shrinks slightly as tape plays) */}
                    <div className="relative z-10 w-12 h-12 sm:w-14 sm:h-14 flex items-center justify-center shrink-0">
                      <div
                        aria-hidden="true"
                        className="absolute rounded-full bg-[#241816] border border-amber-900/50 transition-all duration-300"
                        style={{
                          width: `${Math.round(48 - (progressPercent / 100) * 10)}px`,
                          height: `${Math.round(48 - (progressPercent / 100) * 10)}px`,
                        }}
                      />
                      <div
                        className={`relative w-8 h-8 sm:w-9 sm:h-9 rounded-full border-2 border-[#E5E2DC] bg-[#18181E] flex items-center justify-center vinyl-rotor ${
                          isRecordSpinning ? "" : "is-paused"
                        }`}
                      >
                        {[0, 60, 120, 180, 240, 300].map((deg) => (
                          <span
                            key={deg}
                            aria-hidden="true"
                            className="absolute w-1 h-2 bg-[#E5E2DC]/90 rounded-xs"
                            style={{
                              transform: `rotate(${deg}deg) translateY(-10px)`,
                            }}
                          />
                        ))}
                        <span className="w-3 h-3 rounded-full bg-[#09090D] border border-white/40" />
                      </div>
                    </div>

                    {/* Center Tape Window Scale */}
                    <div className="relative z-10 flex-1 flex flex-col items-center justify-center">
                      <div className="w-full h-1 rounded-full bg-white/15 overflow-hidden">
                        <div
                          className="h-full bg-amber-400/90 transition-[width] duration-150"
                          style={{ width: `${progressPercent}%` }}
                        />
                      </div>
                      <span className="mt-1.5 text-[9px] font-mono tracking-widest text-white/50">
                        90 MIN · C-90
                      </span>
                    </div>

                    {/* Right Take-up Reel (grows slightly as tape plays) */}
                    <div className="relative z-10 w-12 h-12 sm:w-14 sm:h-14 flex items-center justify-center shrink-0">
                      <div
                        aria-hidden="true"
                        className="absolute rounded-full bg-[#241816] border border-amber-900/50 transition-all duration-300"
                        style={{
                          width: `${Math.round(38 + (progressPercent / 100) * 10)}px`,
                          height: `${Math.round(38 + (progressPercent / 100) * 10)}px`,
                        }}
                      />
                      <div
                        className={`relative w-8 h-8 sm:w-9 sm:h-9 rounded-full border-2 border-[#E5E2DC] bg-[#18181E] flex items-center justify-center vinyl-rotor ${
                          isRecordSpinning ? "" : "is-paused"
                        }`}
                      >
                        {[0, 60, 120, 180, 240, 300].map((deg) => (
                          <span
                            key={deg}
                            aria-hidden="true"
                            className="absolute w-1 h-2 bg-[#E5E2DC]/90 rounded-xs"
                            style={{
                              transform: `rotate(${deg}deg) translateY(-10px)`,
                            }}
                          />
                        ))}
                        <span className="w-3 h-3 rounded-full bg-[#09090D] border border-white/40" />
                      </div>
                    </div>
                  </div>

                  {/* Trapezoid Magnetic Head Bridge */}
                  <div className="mx-10 mb-2 h-4 rounded-t-md border border-b-0 border-white/15 bg-[#121217] flex items-center justify-around px-4">
                    <span className="w-1.5 h-1.5 rounded-full bg-zinc-400/70" />
                    <span
                      className={`w-6 h-1.5 rounded-xs transition-colors ${
                        isRecordSpinning
                          ? "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)]"
                          : "bg-zinc-600"
                      }`}
                    />
                    <span className="w-1.5 h-1.5 rounded-full bg-zinc-400/70" />
                  </div>
                </div>
              </div>

              {/* Mechanical Tactile Deck Transport Keys */}
              <div className="mt-2.5 flex items-center justify-between gap-2 px-1">
                <span className="text-[10px] font-mono text-white/55 truncate">
                  {displayStation}
                </span>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onJumpToTrack(Math.max(0, currentIndex - 1))
                    }
                    disabled={currentIndex === 0}
                    aria-label="Rewind to previous track"
                    className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/18 disabled:opacity-35 border border-white/15 text-[10px] font-mono font-semibold text-white/85 transition-colors"
                  >
                    REW
                  </button>
                  <button
                    type="button"
                    onClick={onTogglePlayPause}
                    disabled={phase === "loading-break"}
                    aria-label={isPlaying ? "Pause cassette" : "Play cassette"}
                    className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#161318] border border-amber-200/70 text-[10px] font-mono font-bold inline-flex items-center gap-1 transition-colors"
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="w-3 h-3 fill-current" aria-hidden="true" />
                        <span>PAUSE</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                        <span>PLAY</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onSkip}
                    aria-label="Fast-forward to next track"
                    className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/18 border border-white/15 text-[10px] font-mono font-semibold text-white/85 inline-flex items-center gap-1 transition-colors"
                  >
                    <span>FF</span>
                    <SkipForward className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {deckMode === "cd" && (
          <motion.div
            key="deck-cd"
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            className="relative w-full max-w-[440px] h-[248px] sm:h-[300px] mb-6 flex items-center justify-center"
          >
            {/* Ambient Glow */}
            <motion.div
              aria-hidden="true"
              className="absolute inset-6 rounded-full blur-3xl pointer-events-none"
              animate={{
                backgroundColor: glowColor,
                opacity: isPlaying ? 0.85 : 0.4,
              }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.5 }}
            />

            <div className="relative flex items-center justify-center w-[300px] sm:w-[376px] h-[220px] sm:h-[268px]">
              {/* Translucent Top-Loading Acrylic CD Deck Bay + Spinning Disc */}
              <motion.div
                aria-hidden="true"
                className="absolute right-0 sm:right-1 w-[204px] h-[204px] sm:w-[244px] sm:h-[244px] flex items-center justify-center"
                animate={{
                  x: isDiscPulledOut ? 14 : -42,
                }}
                transition={{
                  type: "spring",
                  stiffness: 180,
                  damping: 24,
                  duration: prefersReducedMotion ? 0 : undefined,
                }}
              >
                {/* Brushed Aluminum Transport Tray Ring */}
                <div className="absolute -inset-2 rounded-full border border-white/75 bg-gradient-to-br from-white/55 via-slate-200/45 to-slate-400/35 backdrop-blur-md shadow-[0_14px_34px_rgba(20,16,38,0.28)]" />

                {/* Optical Laser Pickup Sled Track */}
                <div
                  className="absolute bottom-5 right-7 w-16 h-2 rounded-full bg-slate-800/45 border border-white/40 rotate-[-32deg] z-0"
                />

                {/* Spinning Compact Disc with Discogs / Album Face Print */}
                <div
                  className={`relative w-full h-full rounded-full cd-disc-iridescent vinyl-rotor flex items-center justify-center ${
                    isRecordSpinning ? "" : "is-paused"
                  }`}
                >
                  {/* Printed CD Top Face Artwork Ring (cuts out clear polycarbonate center hub) */}
                  {effectiveDiscArt && (
                    <div
                      className="absolute inset-[10px] rounded-full overflow-hidden opacity-88 border border-white/45"
                      style={{
                        WebkitMaskImage:
                          "radial-gradient(circle at center, transparent 0 32%, black 33% 100%)",
                        maskImage:
                          "radial-gradient(circle at center, transparent 0 32%, black 33% 100%)",
                      }}
                    >
                      <img
                        src={effectiveDiscArt}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() => setDiscArtFailed(true)}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-tr from-white/20 via-transparent to-cyan-200/20 mix-blend-screen" />
                    </div>
                  )}

                  {/* Polycarbonate Clamping Ring + Mirror Inner Band + Center Hole */}
                  <div className="relative z-10 w-[70px] h-[70px] sm:w-[82px] sm:h-[82px] rounded-full border-2 border-white/85 bg-white/40 backdrop-blur-sm flex items-center justify-center shadow-[inset_0_0_0_5px_rgba(255,255,255,0.45)]">
                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-slate-500/40 bg-gradient-to-br from-slate-200 via-white to-slate-300 flex items-center justify-center shadow-inner">
                      <div className="w-4 h-4 rounded-full bg-[#1C162B]/85 border border-white/80" />
                    </div>
                  </div>
                </div>

                {/* Holographic Specular Glint */}
                <div className="pointer-events-none absolute inset-0 rounded-full vinyl-specular-overlay opacity-75" />
              </motion.div>

              {/* Jewel Case Booklet Cover (CD Spine + Acrylic Frame) */}
              <AnimatePresence mode="wait">
                <motion.div
                  key={`cd-${currentTrack?.id ?? "none"}`}
                  initial={
                    prefersReducedMotion
                      ? false
                      : { opacity: 0, x: -10, scale: 0.96 }
                  }
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={
                    prefersReducedMotion
                      ? undefined
                      : { opacity: 0, x: 8, scale: 0.96 }
                  }
                  transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
                  className="relative z-10 mr-auto w-[212px] h-[206px] sm:w-[252px] sm:h-[248px] rounded-xl overflow-hidden border border-white/80 bg-white/35 backdrop-blur-md shadow-[0_20px_42px_-8px_var(--ps-shadow)] flex"
                >
                  {/* Jewel Case Fluted Clear Spine */}
                  <div
                    aria-hidden="true"
                    className="w-4 h-full shrink-0 border-r border-white/55 bg-[repeating-linear-gradient(180deg,rgba(255,255,255,0.55)_0px,rgba(255,255,255,0.55)_2px,rgba(180,190,210,0.35)_2px,rgba(180,190,210,0.35)_4px)] flex items-center justify-center"
                  >
                    <span className="-rotate-90 text-[8px] font-mono tracking-widest text-slate-700/80 whitespace-nowrap uppercase">
                      COMPACT DISC
                    </span>
                  </div>

                  <div className="relative flex-1 h-full overflow-hidden">
                    {hasArt && currentTrack?.art ? (
                      <img
                        src={currentTrack.art}
                        alt={`${currentTrack.title} CD booklet cover`}
                        referrerPolicy="no-referrer"
                        onError={() => {
                          if (currentTrack) onArtError(currentTrack.id);
                        }}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-5 bg-gradient-to-br from-[var(--ps-accent)] via-[var(--ps-accent-2)] to-[var(--ps-progress-to)]">
                        <Disc
                          className="w-12 h-12 text-[var(--ps-accent-ink)]/70 mb-2"
                          aria-hidden="true"
                        />
                        <span className="font-display text-sm font-semibold text-[var(--ps-accent-ink)] line-clamp-2">
                          {currentTrack?.title}
                        </span>
                      </div>
                    )}
                    {/* Acrylic case diagonal reflection */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/25 via-transparent to-black/10"
                    />
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.div>
        )}

        {deckMode === "radio" && (
          <motion.div
            key="deck-radio"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="w-full max-w-[460px] mb-6"
          >
            {/* Dark Brushed Metallic Radio Head Unit */}
            <div className="rounded-2xl border border-white/60 bg-gradient-to-b from-[#2A2636] via-[#1C1826] to-[#13101B] p-3.5 sm:p-4 text-left shadow-[0_20px_42px_-12px_rgba(10,8,20,0.55),inset_0_1px_0_rgba(255,255,255,0.22)]">
              {/* Top Metallic Bezel Label */}
              <div className="flex items-center justify-between text-[10px] font-mono tracking-wider text-slate-300/80 mb-2.5 px-1">
                <span>FM-RDS STEREO RECEIVER</span>
                <span className="tabular-nums">
                  {displayFreq} · {displayStation}
                </span>
              </div>

              {/* Backlit Dot-Matrix LCD Screen */}
              <div className="relative rounded-xl border border-[#325E5B]/80 bg-gradient-to-b from-[#0A2221] via-[#0B2926] to-[#081C1B] p-3.5 lcd-dot-matrix shadow-[inset_0_2px_10px_rgba(0,0,0,0.75)] overflow-hidden">
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#6EE7B7]/85 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded-sm bg-[#6EE7B7]/15 border border-[#6EE7B7]/35 font-semibold">
                      {phase === "playing-break"
                        ? "MIC ON"
                        : isPlaying
                          ? "STEREO"
                          : "TUNER"}
                    </span>
                    <span className="tabular-nums">
                      CH {activeTrackNum}/{totalTrackNum}
                    </span>
                  </div>
                  <div className="flex items-end gap-0.5 h-3" aria-hidden="true">
                    {[0.35, 0.55, 0.78, 1].map((h, i) => (
                      <span
                        key={i}
                        className="w-1 rounded-xs bg-[#6EE7B7]"
                        style={{
                          height: `${Math.round(h * 100)}%`,
                          opacity: isPlaying || i < 3 ? 0.95 : 0.3,
                        }}
                      />
                    ))}
                  </div>
                </div>

                {/* Primary Song & Artist Readout */}
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-lg overflow-hidden border border-[#6EE7B7]/35 bg-[#0E312E] shrink-0 flex items-center justify-center">
                    {hasArt && currentTrack?.art ? (
                      <img
                        src={currentTrack.art}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() => {
                          if (currentTrack) onArtError(currentTrack.id);
                        }}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Radio className="w-5 h-5 text-[#6EE7B7]/75" aria-hidden="true" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-sm sm:text-base font-bold text-[#A7F3D0] truncate tracking-tight">
                      {currentTrack?.title ?? "NO DISC / TUNING"}
                    </p>
                    <p className="font-mono text-xs text-[#6EE7B7]/85 truncate mt-0.5">
                      {phase === "playing-break" && activeHostName
                        ? `DJ ${activeHostName.toUpperCase()} ON AIR`
                        : `${currentTrack?.artist ?? "Standby"}${
                            currentTrack?.album ? ` — ${currentTrack.album}` : ""
                          }`}
                    </p>
                  </div>
                </div>

                {/* Analog-Digital FM Frequency Scale */}
                <div className="mt-3 pt-2.5 border-t border-[#6EE7B7]/20">
                  <div className="relative h-4 flex items-center">
                    <div className="w-full h-0.5 bg-[#6EE7B7]/25 relative">
                      <div
                        className="absolute top-1/2 -translate-y-1/2 w-1 h-3.5 rounded-full bg-[#FBBF24] shadow-[0_0_8px_rgba(251,191,36,0.9)] transition-all duration-300"
                        style={{ left: `${needlePercent}%` }}
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[9px] font-mono tabular-nums text-[#6EE7B7]/70 mt-0.5">
                    <span>88</span>
                    <span>92</span>
                    <span className="text-[#A7F3D0] font-semibold">
                      {displayFreq}
                    </span>
                    <span>102</span>
                    <span>108 MHz</span>
                    <span className="text-[#A7F3D0]">
                      {formatSec(currentTime)}/{formatSec(duration)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Radio Faceplate Preset Buttons & Rotary Control */}
              <div className="mt-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {tracks.slice(0, 6).map((tr, idx) => {
                    const isActive = idx === currentIndex;
                    const disabled = !tr.preview;
                    return (
                      <button
                        key={tr.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => onJumpToTrack(idx)}
                        title={`${tr.title} — ${tr.artist}`}
                        className={
                          isActive
                            ? "w-8 h-8 rounded-lg bg-[#34D399]/25 border border-[#6EE7B7]/70 text-[#A7F3D0] font-mono text-xs font-bold tabular-nums shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]"
                            : "w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 border border-white/15 text-slate-300 font-mono text-xs tabular-nums disabled:opacity-35 transition-colors"
                        }
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={onTogglePlayPause}
                    aria-label={isPlaying ? "Pause radio" : "Play radio"}
                    className="w-9 h-9 rounded-full bg-gradient-to-b from-slate-200 to-slate-400 text-slate-900 border border-white/80 flex items-center justify-center shadow-md hover:brightness-105 active:scale-95 transition-transform"
                  >
                    {isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
                    ) : (
                      <Play className="w-4 h-4 fill-current translate-x-0.5" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onSkip}
                    aria-label="Tune next track"
                    className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/18 border border-white/20 text-[11px] font-mono font-semibold text-slate-100 inline-flex items-center gap-1 transition-colors"
                  >
                    <span>TUNE</span>
                    <SkipForward className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {deckMode === "carplay" && (
          <motion.div
            key="deck-carplay"
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            className="w-full max-w-[468px] mb-6"
          >
            {/* Automotive Touchscreen Bezel */}
            <div className="rounded-[26px] border border-white/55 bg-[#0C0B14] p-2 shadow-[0_22px_48px_-12px_rgba(8,6,18,0.65),inset_0_1px_0_rgba(255,255,255,0.24)]">
              <div className="relative rounded-[20px] overflow-hidden min-h-[252px] sm:min-h-[272px] bg-[#141122] text-white flex">
                {/* Blurred Album Art Ambient Backdrop inside CarPlay */}
                {hasArt && currentTrack?.art && (
                  <img
                    src={currentTrack.art}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover scale-125 blur-2xl opacity-45 pointer-events-none"
                  />
                )}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-br from-[#0F0E18]/75 via-[#141122]/78 to-[#09080F]/88 pointer-events-none"
                />

                {/* Left CarPlay Status & App Switcher Rail */}
                <div className="relative z-10 w-14 sm:w-16 shrink-0 border-r border-white/12 bg-black/35 backdrop-blur-md py-3 px-1.5 flex flex-col items-center justify-between">
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-[11px] font-semibold font-mono tabular-nums text-white/90">
                      {clockLabel}
                    </span>
                    <Wifi className="w-3 h-3 text-white/75" aria-hidden="true" />
                  </div>

                  <div className="flex flex-col items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCarplayTab("now")}
                      aria-label="CarPlay Now Playing"
                      className={
                        carplayTab === "now"
                          ? "w-9 h-9 rounded-xl bg-rose-500 text-white flex items-center justify-center shadow-md"
                          : "w-9 h-9 rounded-xl bg-white/12 text-white/75 hover:bg-white/20 flex items-center justify-center transition-colors"
                      }
                    >
                      <Disc3 className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setCarplayTab("queue")}
                      aria-label="CarPlay Crate Queue"
                      className={
                        carplayTab === "queue"
                          ? "w-9 h-9 rounded-xl bg-sky-500 text-white flex items-center justify-center shadow-md"
                          : "w-9 h-9 rounded-xl bg-white/12 text-white/75 hover:bg-white/20 flex items-center justify-center transition-colors"
                      }
                    >
                      <ListMusic className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setCarplayTab("booth")}
                      aria-label="CarPlay Studio Hosts"
                      className={
                        carplayTab === "booth"
                          ? "w-9 h-9 rounded-xl bg-emerald-500 text-white flex items-center justify-center shadow-md"
                          : "w-9 h-9 rounded-xl bg-white/12 text-white/75 hover:bg-white/20 flex items-center justify-center transition-colors"
                      }
                    >
                      <Mic className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>

                  <span className="text-[9px] font-mono text-white/55 tracking-tight">
                    {displayFreq}
                  </span>
                </div>

                {/* CarPlay Main Content Pane */}
                <div className="relative z-10 flex-1 min-w-0 p-4 flex flex-col justify-between text-left">
                  {carplayTab === "now" ? (
                    <>
                      <div className="flex items-center gap-3.5">
                        <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden border border-white/25 bg-white/10 shadow-xl shrink-0 flex items-center justify-center">
                          {hasArt && currentTrack?.art ? (
                            <img
                              src={currentTrack.art}
                              alt={`${currentTrack.title} album art`}
                              referrerPolicy="no-referrer"
                              onError={() => {
                                if (currentTrack) onArtError(currentTrack.id);
                              }}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Disc3 className="w-10 h-10 text-white/55" aria-hidden="true" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-medium text-white/70 truncate">
                            {displayStation} · {displayFreq}
                          </p>
                          <h3 className="font-display text-base sm:text-lg font-bold text-white leading-snug line-clamp-2 mt-0.5">
                            {currentTrack?.title ?? "Ready to Drive"}
                          </h3>
                          <p className="text-xs sm:text-sm text-white/80 truncate mt-0.5">
                            {currentTrack?.artist ?? "Select a track"}
                          </p>
                          {phase === "playing-break" && activeHostName && (
                            <p className="mt-1.5 text-[11px] font-semibold text-amber-300 truncate">
                              On Mic: {activeHostName}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* CarPlay Scrubber + Touch Transport */}
                      <div className="mt-4 space-y-3">
                        <div>
                          <div className="relative h-3 flex items-center">
                            <div className="w-full h-1.5 rounded-full bg-white/20 overflow-hidden">
                              <div
                                className="h-full bg-white rounded-full transition-[width] duration-150"
                                style={{ width: `${progressPercent}%` }}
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
                                aria-label="CarPlay track scrubber"
                                className="absolute inset-0 w-full opacity-0 cursor-pointer"
                              />
                            )}
                          </div>
                          <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-white/65 mt-1">
                            <span>{formatSec(currentTime)}</span>
                            <span>{formatSec(duration)}</span>
                          </div>
                        </div>

                        <div className="flex items-center justify-center gap-5">
                          <button
                            type="button"
                            onClick={() =>
                              onJumpToTrack(Math.max(0, currentIndex - 1))
                            }
                            disabled={currentIndex === 0}
                            aria-label="Previous track"
                            className="w-10 h-10 rounded-full bg-white/12 hover:bg-white/20 disabled:opacity-35 flex items-center justify-center transition-colors"
                          >
                            <RotateCcw className="w-4 h-4" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            onClick={onTogglePlayPause}
                            disabled={phase === "loading-break"}
                            aria-label={isPlaying ? "Pause" : "Play"}
                            className="w-12 h-12 rounded-full bg-white text-[#12101C] hover:bg-white/90 disabled:opacity-45 flex items-center justify-center shadow-lg transition-transform active:scale-95"
                          >
                            {isPlaying ? (
                              <Pause className="w-5 h-5 fill-current" aria-hidden="true" />
                            ) : (
                              <Play className="w-5 h-5 fill-current translate-x-0.5" aria-hidden="true" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={onSkip}
                            aria-label="Next track"
                            className="w-10 h-10 rounded-full bg-white/12 hover:bg-white/20 flex items-center justify-center transition-colors"
                          >
                            <SkipForward className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </>
                  ) : carplayTab === "queue" ? (
                    <div className="flex flex-col h-full">
                      <div className="flex items-center justify-between pb-2 border-b border-white/15">
                        <span className="text-xs font-semibold text-white">
                          Crate Queue
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-white/65">
                          {tracks.length} tracks
                        </span>
                      </div>
                      <div className="mt-2 space-y-1.5 max-h-[195px] overflow-y-auto studio-scroll pr-1">
                        {tracks.map((tr, idx) => {
                          const isCurrent = idx === currentIndex;
                          return (
                            <button
                              key={tr.id}
                              type="button"
                              disabled={!tr.preview}
                              onClick={() => {
                                onJumpToTrack(idx);
                                setCarplayTab("now");
                              }}
                              className={
                                isCurrent
                                  ? "w-full px-2.5 py-2 rounded-xl bg-white/22 text-left flex items-center gap-2.5"
                                  : "w-full px-2.5 py-2 rounded-xl hover:bg-white/12 disabled:opacity-40 text-left flex items-center gap-2.5 transition-colors"
                              }
                            >
                              <span className="text-[11px] font-mono tabular-nums text-white/65 w-5">
                                {String(idx + 1).padStart(2, "0")}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-white truncate">
                                  {tr.title}
                                </p>
                                <p className="text-[11px] text-white/70 truncate">
                                  {tr.artist}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col h-full">
                      <div className="flex items-center justify-between pb-2 border-b border-white/15">
                        <span className="text-xs font-semibold text-white">
                          {hostFormat === "solo"
                            ? hosts[0].name
                            : `${hosts[0].name} & ${hosts[1].name}`}
                        </span>
                        <span className="text-[11px] text-white/65 truncate max-w-[160px]">
                          {stationTagline || displayStation}
                        </span>
                      </div>
                      <div className="mt-2.5 space-y-2 max-h-[190px] overflow-y-auto studio-scroll pr-1">
                        {turns.length > 0 ? (
                          turns.map((turn, i) => (
                            <div key={`${i}-${turn.host}`} className="text-xs leading-relaxed">
                              <span className="font-semibold text-amber-300 mr-1.5">
                                {turn.host}:
                              </span>
                              <span className="text-white/90">{turn.text}</span>
                            </div>
                          ))
                        ) : (
                          <p className="text-xs text-white/65 py-6 text-center">
                            Host dialogue appears here during radio breaks.
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
