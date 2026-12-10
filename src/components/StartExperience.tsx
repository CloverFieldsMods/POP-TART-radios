import { useState } from "react";
import { motion } from "motion/react";
import {
  ArrowRight,
  Car,
  CassetteTape,
  ChevronRight,
  Disc,
  Disc3,
  Download,
  FolderOpen,
  ListMusic,
  Mic,
  Monitor,
  Play,
  Radio,
  SlidersHorizontal,
  Sparkles,
  Users,
} from "lucide-react";
import heroRadioStudioImg from "../assets/images/hero_radio_studio_1796914406386.jpg";
import showcaseCassetteDeckImg from "../assets/images/showcase_cassette_deck_1796914406447.jpg";
import showcaseVinylBoothImg from "../assets/images/showcase_vinyl_booth_1796914408123.jpg";
import type {
  HostDuo,
  PlayerDeckMode,
  StudioSettings,
  Track,
} from "../types";

interface ExeDownloadInfo {
  url: string;
  filename: string;
  sizeBytes?: number;
}

interface StartExperienceProps {
  isDesktopApp: boolean;
  exeDownload: ExeDownloadInfo | null;
  studioSettings: StudioSettings;
  hosts: HostDuo;
  tracks: Track[];
  showName: string;
  isBuildingPlaylist: boolean;
  prefersReducedMotion: boolean;
  onEnterStudio: () => void;
  onResumeCrate: () => void;
  onStartSampleShow: () => void;
  onSelectDeckMode: (mode: PlayerDeckMode) => void;
  onOpenHosts: () => void;
  onOpenCustomizer: () => void;
  onOpenConfigFolder?: () => void;
}

const DECK_CHOICES: Array<{
  id: PlayerDeckMode;
  label: string;
  caption: string;
  icon: typeof Disc3;
  tileClass: string;
}> = [
  {
    id: "vinyl",
    label: "Vinyl Turntable",
    caption: "Weighted tonearm & colored wax pressings",
    icon: Disc3,
    tileClass: "bento-amber",
  },
  {
    id: "cassette",
    label: "Cassette Deck",
    caption: "Type II chrome tape & dual spool transport",
    icon: CassetteTape,
    tileClass: "bento-sky",
  },
  {
    id: "cd",
    label: "CD Jewel Tray",
    caption: "Optical disc window & silver spinner",
    icon: Disc,
    tileClass: "bento-mint",
  },
  {
    id: "radio",
    label: "Radio LCD",
    caption: "High-contrast studio tuner display",
    icon: Radio,
    tileClass: "bento-pink",
  },
  {
    id: "carplay",
    label: "CarPlay Head Unit",
    caption: "Widescreen dashboard now-playing console",
    icon: Car,
    tileClass: "bento-lavender",
  },
];

export default function StartExperience({
  isDesktopApp,
  exeDownload,
  studioSettings,
  hosts,
  tracks,
  showName,
  isBuildingPlaylist,
  prefersReducedMotion,
  onEnterStudio,
  onResumeCrate,
  onStartSampleShow,
  onSelectDeckMode,
  onOpenHosts,
  onOpenCustomizer,
  onOpenConfigFolder,
}: StartExperienceProps) {
  const [previewMode, setPreviewMode] = useState<"auto" | "website" | "exe">(
    "auto",
  );
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [vinylImgFailed, setVinylImgFailed] = useState(false);
  const [cassetteImgFailed, setCassetteImgFailed] = useState(false);
  const [desktopNotice, setDesktopNotice] = useState<string | null>(null);

  const showExeStartMenu =
    previewMode === "exe" || (previewMode === "auto" && isDesktopApp);

  const effectiveStationName = studioSettings.stationName.trim() || showName;
  const hostLine =
    studioSettings.hostFormat === "solo"
      ? `${hosts[0].name} (Solo)`
      : `${hosts[0].name} & ${hosts[1].name}`;

  const activeDeckChoice =
    DECK_CHOICES.find((d) => d.id === studioSettings.deckMode) ?? DECK_CHOICES[0];

  const handleChooseConfigFolder = () => {
    if (onOpenConfigFolder) {
      onOpenConfigFolder();
      return;
    }
    setDesktopNotice(
      "Config folder access is available inside the Windows desktop app.",
    );
  };

  if (showExeStartMenu) {
    const hardwareImageSrc =
      studioSettings.deckMode === "cassette"
        ? showcaseCassetteDeckImg
        : showcaseVinylBoothImg;
    const hardwareImageFailed =
      studioSettings.deckMode === "cassette"
        ? cassetteImgFailed
        : vinylImgFailed;

    return (
      <motion.section
        key="exe-start-menu"
        aria-label="Desktop Studio Start Menu"
        initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={prefersReducedMotion ? undefined : { opacity: 0, y: -8 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="pt-2 sm:pt-4"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Launcher Bento Card */}
          <div className="lg:col-span-7 bento-lavender rounded-[28px] p-6 sm:p-9 flex flex-col justify-between gap-7">
            <div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium opacity-75">
                <span>{isDesktopApp ? "Desktop Studio" : "Desktop Launcher Preview"}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {studioSettings.stationFrequency || "98.4 FM"}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[220px]">{hostLine}</span>
              </div>

              <h1 className="mt-3 font-display text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight leading-[1.06] [text-wrap:balance]">
                {effectiveStationName}
              </h1>
              <p className="mt-2.5 text-sm sm:text-base opacity-80 max-w-xl leading-relaxed">
                {studioSettings.stationTagline.trim() ||
                  "Queue tracks or drop local audio folders, pick your deck hardware, and launch straight into a live hosted broadcast."}
              </p>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={onEnterStudio}
                  className="group flex items-center justify-between gap-3 px-5 py-4 rounded-[22px] bg-[#111318] hover:bg-[#232734] text-white text-left transition-colors shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111318]"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">New Broadcast</div>
                    <div className="text-xs text-white/70 truncate">
                      Build crate from songs or files
                    </div>
                  </div>
                  <span className="w-8 h-8 rounded-full bg-white text-[#111318] flex items-center justify-center shrink-0 transition-transform group-hover:translate-x-0.5">
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isBuildingPlaylist}
                  onClick={onStartSampleShow}
                  className="group flex items-center justify-between gap-3 px-5 py-4 rounded-[22px] bg-white/90 hover:bg-white text-[#111318] text-left transition-colors shadow-sm disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111318]"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">
                      {isBuildingPlaylist ? "Loading Show…" : "Spin Sample Show"}
                    </div>
                    <div className="text-xs text-[#6B6D7C] truncate">
                      Launch a curated 6-track mix
                    </div>
                  </div>
                  <span className="w-8 h-8 rounded-full bg-[#111318]/8 text-[#111318] flex items-center justify-center shrink-0">
                    <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {tracks.length > 0 && (
                  <button
                    type="button"
                    onClick={onResumeCrate}
                    className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-white/75 hover:bg-white text-[#111318] text-left transition-colors"
                  >
                    <ListMusic className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold whitespace-nowrap">
                        Resume Crate
                      </div>
                      <div className="text-[11px] text-[#6B6D7C] font-mono tabular-nums">
                        {tracks.length} tracks
                      </div>
                    </div>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onOpenHosts}
                  className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-white/75 hover:bg-white text-[#111318] text-left transition-colors"
                >
                  <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold whitespace-nowrap">
                      Co-Host Booth
                    </div>
                    <div className="text-[11px] text-[#6B6D7C] truncate">
                      {hostLine}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={onOpenCustomizer}
                  className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-white/75 hover:bg-white text-[#111318] text-left transition-colors"
                >
                  <SlidersHorizontal className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold whitespace-nowrap">
                      Station Setup
                    </div>
                    <div className="text-[11px] text-[#6B6D7C] truncate">
                      {activeDeckChoice.label}
                    </div>
                  </div>
                </button>

                {tracks.length === 0 && (
                  <button
                    type="button"
                    onClick={handleChooseConfigFolder}
                    className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-white/75 hover:bg-white text-[#111318] text-left transition-colors"
                  >
                    <FolderOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold whitespace-nowrap">
                        Config Folder
                      </div>
                      <div className="text-[11px] text-[#6B6D7C] truncate">
                        Open studio .env
                      </div>
                    </div>
                  </button>
                )}
              </div>

              {tracks.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={handleChooseConfigFolder}
                    className="inline-flex items-center gap-1.5 text-xs font-medium opacity-80 hover:opacity-100 transition-opacity"
                  >
                    <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Open Desktop Config Folder (.env)</span>
                  </button>
                </div>
              )}

              {desktopNotice && (
                <p className="text-xs font-medium opacity-90">{desktopNotice}</p>
              )}

              {!isDesktopApp && (
                <div className="pt-3 border-t border-black/10 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setDesktopNotice(null);
                      setPreviewMode("website");
                    }}
                    className="text-xs font-semibold opacity-80 hover:opacity-100 transition-opacity whitespace-nowrap shrink-0"
                  >
                    ← Back to Studio Home
                  </button>

                  {exeDownload && (
                    <a
                      href={exeDownload.url}
                      download={exeDownload.filename}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white text-[#111318] text-xs font-semibold shadow-sm whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Download Windows .EXE</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Photo-Top + White Sheet Hardware Bay */}
          <div className="lg:col-span-5 liquid-glass-surface rounded-[28px] overflow-hidden flex flex-col">
            <div className="relative h-52 sm:h-60 w-full bg-black/10 overflow-hidden">
              {!hardwareImageFailed ? (
                <img
                  src={hardwareImageSrc}
                  alt={
                    studioSettings.deckMode === "cassette"
                      ? "Brushed aluminum cassette deck in studio lighting"
                      : "Analog vinyl turntable and record crate"
                  }
                  referrerPolicy="no-referrer"
                  onError={() => {
                    if (studioSettings.deckMode === "cassette") {
                      setCassetteImgFailed(true);
                    } else {
                      setVinylImgFailed(true);
                    }
                  }}
                  className="w-full h-full object-cover transition-transform duration-500"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-[var(--ps-muted)]">
                  <activeDeckChoice.icon className="w-12 h-12" aria-hidden="true" />
                </div>
              )}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent"
              />
              <div className="absolute bottom-7 left-5 right-5 text-white">
                <div className="text-lg font-display font-semibold">
                  {activeDeckChoice.label}
                </div>
                <div className="text-xs text-white/80">
                  {activeDeckChoice.caption}
                </div>
              </div>
            </div>

            <div className="relative z-10 -mt-5 rounded-t-[24px] bg-[var(--ps-canvas)]/0 liquid-glass-surface border-0 shadow-none p-5 sm:p-6 flex-1 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-sm font-display font-semibold text-[var(--ps-ink)]">
                    Select player deck
                  </span>
                  <span className="text-xs font-mono tabular-nums text-[var(--ps-muted)]">
                    5 modes
                  </span>
                </div>

                <div className="obsidian-dock rounded-full p-1.5 grid grid-cols-5 gap-1">
                  {DECK_CHOICES.map((deck) => {
                    const Icon = deck.icon;
                    const selected = studioSettings.deckMode === deck.id;
                    return (
                      <button
                        key={deck.id}
                        type="button"
                        onClick={() => onSelectDeckMode(deck.id)}
                        title={deck.label}
                        className={
                          selected
                            ? "flex flex-col items-center justify-center gap-0.5 py-2 px-1 rounded-full bg-white text-[#111318] text-[10px] font-semibold transition-colors"
                            : "flex flex-col items-center justify-center gap-0.5 py-2 px-1 rounded-full text-white/70 hover:text-white text-[10px] font-medium transition-colors"
                        }
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate max-w-full">
                          {deck.id === "carplay"
                            ? "CarPlay"
                            : deck.id === "radio"
                              ? "Radio"
                              : deck.id === "cd"
                                ? "CD"
                                : deck.id === "cassette"
                                  ? "Tape"
                                  : "Vinyl"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 border-t border-[var(--ps-border)] flex items-center justify-between gap-3 text-xs text-[var(--ps-muted)]">
                <span>Press New Broadcast to queue tracks</span>
                <button
                  type="button"
                  onClick={onEnterStudio}
                  className="font-semibold text-[var(--ps-ink)] hover:underline whitespace-nowrap shrink-0"
                >
                  Open Crate →
                </button>
              </div>
            </div>
          </div>
        </div>
      </motion.section>
    );
  }

  /* Pastel Bento Studio Home (Browser Default) */
  return (
    <motion.section
      key="cinematic-website"
      aria-label="POP Studio broadcast landing"
      initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={prefersReducedMotion ? undefined : { opacity: 0, y: -8 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-8 sm:space-y-10"
    >
      {/* 1. Top Bento Split: Lavender Featured Broadcast Card + Photo-Sheet Preview Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Lavender Featured Hero */}
        <div className="lg:col-span-7 bento-lavender rounded-[28px] p-6 sm:p-9 lg:p-10 flex flex-col justify-between gap-7">
          <div>
            <p className="text-xs font-medium opacity-80">
              {studioSettings.stationFrequency || "98.4 FM"} · {hostLine} · 5 Hardware Decks
            </p>
            <h1 className="mt-3 font-display text-3xl sm:text-5xl lg:text-[48px] font-bold tracking-tight leading-[1.06] [text-wrap:balance]">
              Turn any song list into a live broadcast.
            </h1>
            <p className="mt-4 text-sm sm:text-base opacity-85 max-w-xl leading-relaxed">
              Drop in track titles, Spotify or Apple Music links, or your own audio files.{" "}
              {studioSettings.hostFormat === "solo"
                ? `${hosts[0].name} spins the crate`
                : `${hosts[0].name} and ${hosts[1].name} spin the crate`}{" "}
              with spoken liner notes, smooth fades, and tactile player decks.
            </p>
          </div>

          <div className="space-y-5">
            {/* Avatar / Host Lineup Preview Strip */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex -space-x-2" aria-hidden="true">
                <span className="w-9 h-9 rounded-full bg-white text-[#111318] border-2 border-[#C7BCFD] flex items-center justify-center text-xs font-bold shadow-sm">
                  {hosts[0].name.slice(0, 1).toUpperCase()}
                </span>
                {studioSettings.hostFormat === "duo" && (
                  <span className="w-9 h-9 rounded-full bg-[#FFD482] text-[#111318] border-2 border-[#C7BCFD] flex items-center justify-center text-xs font-bold shadow-sm">
                    {hosts[1].name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="w-9 h-9 rounded-full bg-[#111318] text-white border-2 border-[#C7BCFD] flex items-center justify-center text-[11px] font-semibold shadow-sm">
                  5+
                </span>
              </div>
              <div className="text-xs font-medium opacity-85">
                Ready in booth · {effectiveStationName}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <motion.button
                type="button"
                whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                onClick={onEnterStudio}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#111318] hover:bg-[#232734] text-white text-sm font-semibold shadow-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111318]"
              >
                <span>{tracks.length > 0 ? "Open Studio Crate" : "Enter the Studio"}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </motion.button>

              <button
                type="button"
                disabled={isBuildingPlaylist}
                onClick={onStartSampleShow}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-white/90 hover:bg-white text-[#111318] text-sm font-semibold shadow-sm transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111318]"
              >
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span>{isBuildingPlaylist ? "Loading Show…" : "Spin Sample Show"}</span>
              </button>

              {tracks.length > 0 && (
                <button
                  type="button"
                  onClick={onResumeCrate}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-full bg-white/60 hover:bg-white/85 text-[#111318] text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Resume ({tracks.length})</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right: Photo-Top + Rising White Sheet Card */}
        <div className="lg:col-span-5 liquid-glass-surface rounded-[28px] overflow-hidden flex flex-col">
          <div className="relative h-56 sm:h-64 w-full bg-[#191624] overflow-hidden">
            {!heroImgFailed ? (
              <img
                src={heroRadioStudioImg}
                alt="Analog broadcast console, turntable, and studio microphones under warm lamp light"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#2B2542] to-[#171422]" />
            )}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent"
            />
            <div className="absolute top-4 right-4">
              <button
                type="button"
                onClick={onOpenCustomizer}
                aria-label="Open Studio Setup"
                className="w-9 h-9 rounded-full bg-white/90 hover:bg-white text-[#111318] flex items-center justify-center shadow-md transition-colors"
              >
                <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="absolute bottom-7 left-5 right-5 text-white">
              <p className="font-display text-xl font-semibold leading-tight">
                {effectiveStationName}
              </p>
              <p className="text-xs text-white/80 mt-0.5">
                Hosts: {hostLine}
              </p>
            </div>
          </div>

          <div className="relative z-10 -mt-5 rounded-t-[26px] bg-white dark:bg-[#18181E] p-5 sm:p-6 flex-1 flex flex-col justify-between gap-4">
            <div className="w-9 h-1 rounded-full bg-black/10 dark:bg-white/15 mx-auto -mt-2 mb-1" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-display font-semibold text-[var(--ps-ink)]">
                Booth Quick Start
              </span>
              <span className="text-xs font-mono tabular-nums text-[var(--ps-muted)]">
                {studioSettings.stationFrequency || "98.4 FM"}
              </span>
            </div>

            <div className="divide-y divide-[var(--ps-border)]">
              <button
                type="button"
                onClick={onEnterStudio}
                className="w-full py-2.5 flex items-center gap-3 text-left group"
              >
                <span className="w-10 h-10 rounded-xl bento-lavender flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-[var(--ps-ink)] truncate">
                    Play Aurora Sound Quiz
                  </span>
                  <span className="block text-xs text-[var(--ps-muted)] truncate">
                    Pick 3 anthems &amp; mood · auto-curates your crate
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--ps-muted)] group-hover:translate-x-0.5 transition-transform shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onOpenHosts}
                className="w-full py-2.5 flex items-center gap-3 text-left group"
              >
                <span className="w-10 h-10 rounded-xl bento-amber flex items-center justify-center shrink-0">
                  <Mic className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-[var(--ps-ink)] truncate">
                    Choose Co-Hosts &amp; Voices
                  </span>
                  <span className="block text-xs text-[var(--ps-muted)] truncate">
                    {hostLine} · preview &amp; tune cadence
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--ps-muted)] group-hover:translate-x-0.5 transition-transform shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 2. "Your Studio Plan" Pastel Bento Hardware Grid */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ps-ink)]">
              Your studio decks
            </h2>
            <p className="text-sm text-[var(--ps-muted)]">
              Pick the player look you want to broadcast on, or switch live while a track is spinning.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCustomizer}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full liquid-glass-control text-xs font-semibold text-[var(--ps-ink)] whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--ps-muted)]" aria-hidden="true" />
            <span>Open Studio Setup</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Warm Amber Vinyl Card */}
          <div className="lg:col-span-5 bento-amber rounded-[28px] overflow-hidden flex flex-col justify-between">
            <div className="p-6 pb-4 space-y-2">
              <div className="text-xs font-medium opacity-75">
                33⅓ RPM · Colored Wax
              </div>
              <h3 className="font-display text-2xl font-bold tracking-tight">
                Vinyl Turntable
              </h3>
              <p className="text-sm opacity-85 leading-relaxed">
                Automatic Discogs pressing lookups, album-matched ambient washes, and subtle needle-drop transitions.
              </p>
            </div>

            <div className="px-6">
              <div className="relative aspect-[16/9] rounded-2xl overflow-hidden bg-black/10">
                {!vinylImgFailed ? (
                  <img
                    src={showcaseVinylBoothImg}
                    alt="Colored vinyl record spinning on a precision studio turntable"
                    referrerPolicy="no-referrer"
                    onError={() => setVinylImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center opacity-50">
                    <Disc3 className="w-10 h-10" aria-hidden="true" />
                  </div>
                )}
              </div>
            </div>

            <div className="p-6 pt-4 flex items-center justify-between gap-3">
              <span className="text-xs font-medium opacity-80">
                Tonearm physics
              </span>
              <button
                type="button"
                onClick={() => {
                  onSelectDeckMode("vinyl");
                  onEnterStudio();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#111318] text-white text-xs font-semibold hover:bg-[#232734] transition-colors whitespace-nowrap shrink-0"
              >
                <span>Use Vinyl</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Sky Blue Cassette Card */}
          <div className="lg:col-span-4 bento-sky rounded-[28px] overflow-hidden flex flex-col justify-between">
            <div className="p-6 pb-4 space-y-2">
              <div className="text-xs font-medium opacity-75">
                Type II Chrome · Dual Spool
              </div>
              <h3 className="font-display text-2xl font-bold tracking-tight">
                Cassette Deck
              </h3>
              <p className="text-sm opacity-85 leading-relaxed">
                Live spinning magnetic tape reels, paper J-card track labels, and tactile deck transport keys.
              </p>
            </div>

            <div className="px-6">
              <div className="relative aspect-[16/9] rounded-2xl overflow-hidden bg-black/10">
                {!cassetteImgFailed ? (
                  <img
                    src={showcaseCassetteDeckImg}
                    alt="Analog brushed-aluminum stereo cassette deck with visible magnetic tape reels"
                    referrerPolicy="no-referrer"
                    onError={() => setCassetteImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center opacity-50">
                    <CassetteTape className="w-10 h-10" aria-hidden="true" />
                  </div>
                )}
              </div>
            </div>

            <div className="p-6 pt-4 flex items-center justify-between gap-3">
              <span className="text-xs font-medium opacity-80">
                C-90 analog mode
              </span>
              <button
                type="button"
                onClick={() => {
                  onSelectDeckMode("cassette");
                  onEnterStudio();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#111318] text-white text-xs font-semibold hover:bg-[#232734] transition-colors whitespace-nowrap shrink-0"
              >
                <span>Use Tape</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Right Stack: Mint + Pink + Lavender Compact Deck Tiles */}
          <div className="lg:col-span-3 flex flex-col gap-4">
            {DECK_CHOICES.slice(2).map((deck) => {
              const Icon = deck.icon;
              const active = studioSettings.deckMode === deck.id;
              return (
                <button
                  key={deck.id}
                  type="button"
                  onClick={() => {
                    onSelectDeckMode(deck.id);
                    onEnterStudio();
                  }}
                  className={`${deck.tileClass} rounded-[24px] p-5 text-left flex-1 flex items-center justify-between gap-3 transition-transform active:scale-[0.98] ${
                    active ? "ring-2 ring-[#111318]" : ""
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-display text-lg font-bold leading-tight">
                      {deck.label}
                    </div>
                    <div className="text-xs opacity-80 mt-0.5 leading-snug">
                      {deck.caption}
                    </div>
                  </div>
                  <span className="w-10 h-10 rounded-full bg-white/85 text-[#111318] flex items-center justify-center shrink-0 shadow-sm">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3. White Profile-Style Capabilities & Desktop App Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Clean White Card with 3 Pastel Metric Tiles + Hairline Feature Rows */}
        <div className="lg:col-span-7 liquid-glass-surface rounded-[28px] p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="grid grid-cols-3 gap-3">
            <div className="bento-mint rounded-2xl p-4">
              <div className="text-xs font-medium opacity-75">Player Decks</div>
              <div className="mt-1 font-display text-2xl sm:text-3xl font-bold tabular-nums">
                5
              </div>
            </div>
            <div className="bento-sky rounded-2xl p-4">
              <div className="text-xs font-medium opacity-75">Co-Hosts</div>
              <div className="mt-1 font-display text-2xl sm:text-3xl font-bold tabular-nums">
                {studioSettings.hostFormat === "solo" ? "Solo" : "Duo"}
              </div>
            </div>
            <div className="bento-amber rounded-2xl p-4">
              <div className="text-xs font-medium opacity-75">Mix Export</div>
              <div className="mt-1 font-display text-2xl sm:text-3xl font-bold">
                WAV
              </div>
            </div>
          </div>

          <div className="divide-y divide-[var(--ps-border)]">
            <div className="py-3.5 first:pt-0 flex items-start gap-3.5">
              <span className="w-9 h-9 rounded-full liquid-glass-subtle flex items-center justify-center text-xs font-mono font-semibold text-[var(--ps-ink)] shrink-0">
                01
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-base font-semibold text-[var(--ps-ink)]">
                  Flexible Song Matching
                </h3>
                <p className="text-xs sm:text-sm text-[var(--ps-muted)] mt-0.5 leading-relaxed">
                  Type tracks in any natural order—Song - Artist, Artist - Song, or Spotify and Apple links—and queue them into a show.
                </p>
              </div>
            </div>

            <div className="py-3.5 flex items-start gap-3.5">
              <span className="w-9 h-9 rounded-full liquid-glass-subtle flex items-center justify-center text-xs font-mono font-semibold text-[var(--ps-ink)] shrink-0">
                02
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-base font-semibold text-[var(--ps-ink)]">
                  Consistent Spoken Co-Hosts
                </h3>
                <p className="text-xs sm:text-sm text-[var(--ps-muted)] mt-0.5 leading-relaxed">
                  Pick solo or duo radio personalities with locked voices across every break, sharing track stories and station sign-offs.
                </p>
              </div>
            </div>

            <div className="py-3.5 last:pb-0 flex items-start gap-3.5">
              <span className="w-9 h-9 rounded-full liquid-glass-subtle flex items-center justify-center text-xs font-mono font-semibold text-[var(--ps-ink)] shrink-0">
                03
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-base font-semibold text-[var(--ps-ink)]">
                  Full Audio &amp; Mix Export
                </h3>
                <p className="text-xs sm:text-sm text-[var(--ps-muted)] mt-0.5 leading-relaxed">
                  Drop local MP3, M4A, WAV, or FLAC files for full-length spins, then export your hosted radio broadcast as a WAV mix.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Windows Desktop Booth Card */}
        <div className="lg:col-span-5 liquid-glass-surface rounded-[28px] p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div>
            <div className="w-11 h-11 rounded-2xl bento-pink flex items-center justify-center mb-4">
              <Monitor className="w-5 h-5" aria-hidden="true" />
            </div>
            <p className="text-xs font-medium text-[var(--ps-muted)]">
              Windows Desktop App · Standalone Booth
            </p>
            <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-[var(--ps-ink)]">
              Run POP Studio as a dedicated desktop booth.
            </h2>
            <p className="mt-2 text-sm text-[var(--ps-muted)] leading-relaxed">
              Opens straight into the desktop launcher for instant crate spinning, local .env key access, and standalone playback.
            </p>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-[var(--ps-border)]">
            <button
              type="button"
              onClick={() => setPreviewMode("exe")}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full liquid-glass-control text-xs sm:text-sm font-semibold text-[var(--ps-ink)] whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4 text-[var(--ps-muted)]" aria-hidden="true" />
              <span>Preview Desktop Launcher</span>
            </button>

            {exeDownload && (
              <a
                href={exeDownload.url}
                download={exeDownload.filename}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-[#111318] hover:bg-[#232734] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shadow-sm"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>
                  Download {exeDownload.filename}
                  {exeDownload.sizeBytes
                    ? ` (${Math.round(exeDownload.sizeBytes / (1024 * 1024))} MB)`
                    : ""}
                </span>
              </a>
            )}
          </div>
        </div>
      </div>
    </motion.section>
  );
}
