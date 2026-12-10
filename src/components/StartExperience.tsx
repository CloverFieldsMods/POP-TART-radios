import { useState } from "react";
import { motion } from "motion/react";
import {
  ArrowRight,
  Car,
  CassetteTape,
  Disc,
  Disc3,
  Download,
  FolderOpen,
  ListMusic,
  Monitor,
  Play,
  Radio,
  SlidersHorizontal,
  Sparkles,
  Users,
} from "lucide-react";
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
}> = [
  {
    id: "vinyl",
    label: "Vinyl Turntable",
    caption: "Weighted tonearm & colored wax pressings",
    icon: Disc3,
  },
  {
    id: "cassette",
    label: "Cassette Deck",
    caption: "Type II chrome tape & dual spool transport",
    icon: CassetteTape,
  },
  {
    id: "cd",
    label: "CD Jewel Tray",
    caption: "Optical disc window & silver spinner",
    icon: Disc,
  },
  {
    id: "radio",
    label: "Radio LCD",
    caption: "High-contrast studio tuner display",
    icon: Radio,
  },
  {
    id: "carplay",
    label: "CarPlay Head Unit",
    caption: "Widescreen dashboard now-playing console",
    icon: Car,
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
      ? `${hosts[0].name} (Solo Host)`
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
        ? "/src/assets/images/showcase_cassette_deck_1796914406447.jpg"
        : "/src/assets/images/showcase_vinyl_booth_1796914408123.jpg";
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
        <div className="relative overflow-hidden rounded-3xl border border-[var(--ps-border)] shadow-2xl bg-[#111114] text-[#F5F5F7]">
          {/* Subtle architectural studio background */}
          {!heroImgFailed && (
            <img
              src="/src/assets/images/hero_radio_studio_1796914406386.jpg"
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover opacity-25 scale-105 blur-[2px] pointer-events-none"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-[#0F0F13]/95 via-[#131319]/88 to-[#17121A]/94 pointer-events-none"
          />

          <div className="relative z-10 p-6 sm:p-9 lg:p-11 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            {/* Left Launcher Column */}
            <div className="lg:col-span-7 flex flex-col justify-between gap-7">
              <div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-white/60">
                  <span>{isDesktopApp ? "DESKTOP STUDIO" : "EXE START MENU PREVIEW"}</span>
                  <span aria-hidden="true">·</span>
                  <span>{studioSettings.stationFrequency || "98.4 FM"}</span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[240px]">{hostLine}</span>
                </div>

                <h1 className="mt-3 font-display text-3xl sm:text-4xl lg:text-[42px] font-semibold tracking-tight text-white leading-[1.08] [text-wrap:balance]">
                  {effectiveStationName}
                </h1>
                <p className="mt-2.5 text-sm sm:text-base text-white/70 max-w-xl leading-relaxed">
                  {studioSettings.stationTagline.trim() ||
                    "Queue tracks or drop local audio folders, pick your deck hardware, and launch straight into a live hosted broadcast."}
                </p>
              </div>

              {/* Primary Launcher Commands */}
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={onEnterStudio}
                    className="group flex items-center justify-between gap-3 px-5 py-4 rounded-2xl bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] text-left transition-colors shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold">
                        New Broadcast
                      </div>
                      <div className="text-xs opacity-85 truncate">
                        Build crate from songs, links, or audio files
                      </div>
                    </div>
                    <ArrowRight
                      className="w-4 h-4 shrink-0 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </button>

                  <button
                    type="button"
                    disabled={isBuildingPlaylist}
                    onClick={onStartSampleShow}
                    className="group flex items-center justify-between gap-3 px-5 py-4 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-left transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold">
                        {isBuildingPlaylist ? "Loading Show…" : "Spin Sample Show"}
                      </div>
                      <div className="text-xs text-white/65 truncate">
                        Launch with a curated 6-track rotation
                      </div>
                    </div>
                    <Play className="w-4 h-4 shrink-0 text-white/80" aria-hidden="true" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  {tracks.length > 0 && (
                    <button
                      type="button"
                      onClick={onResumeCrate}
                      className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/12 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                    >
                      <ListMusic className="w-4 h-4 text-white/75 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white whitespace-nowrap">
                          Resume Crate
                        </div>
                        <div className="text-[11px] text-white/55 font-mono tabular-nums">
                          {tracks.length} tracks ready
                        </div>
                      </div>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onOpenHosts}
                    className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/12 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                  >
                    <Users className="w-4 h-4 text-white/75 shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white whitespace-nowrap">
                        Co-Host Booth
                      </div>
                      <div className="text-[11px] text-white/55 truncate">
                        {hostLine}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenCustomizer}
                    className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/12 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                  >
                    <SlidersHorizontal className="w-4 h-4 text-white/75 shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white whitespace-nowrap">
                        Station Setup
                      </div>
                      <div className="text-[11px] text-white/55 truncate">
                        {activeDeckChoice.label}
                      </div>
                    </div>
                  </button>

                  {tracks.length === 0 && (
                    <button
                      type="button"
                      onClick={handleChooseConfigFolder}
                      className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/12 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                    >
                      <FolderOpen className="w-4 h-4 text-white/75 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white whitespace-nowrap">
                          Config Folder
                        </div>
                        <div className="text-[11px] text-white/55 truncate">
                          Open studio .env keys
                        </div>
                      </div>
                    </button>
                  )}
                </div>

                {tracks.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      onClick={handleChooseConfigFolder}
                      className="inline-flex items-center gap-1.5 text-xs text-white/65 hover:text-white transition-colors"
                    >
                      <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Open Desktop Config Folder (.env)</span>
                    </button>
                  </div>
                )}

                {desktopNotice && (
                  <p className="text-xs text-amber-300/90 pt-1">{desktopNotice}</p>
                )}
              </div>

              {!isDesktopApp && (
                <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setDesktopNotice(null);
                      setPreviewMode("website");
                    }}
                    className="text-xs font-medium text-white/70 hover:text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    ← Back to Website Landing
                  </button>

                  {exeDownload && (
                    <a
                      href={exeDownload.url}
                      download={exeDownload.filename}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/85 hover:text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Download Windows .EXE</span>
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* Right Hardware Bay Selector */}
            <div className="lg:col-span-5 flex flex-col justify-between gap-4 rounded-2xl bg-black/35 border border-white/12 p-4 sm:p-5 backdrop-blur-md">
              <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden bg-black/50 border border-white/10">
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
                  <div className="w-full h-full flex items-center justify-center text-white/40">
                    <activeDeckChoice.icon className="w-12 h-12" aria-hidden="true" />
                  </div>
                )}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent"
                />
                <div className="absolute bottom-3.5 left-4 right-4">
                  <div className="text-[11px] font-mono text-white/65">
                    ACTIVE DECK HARDWARE
                  </div>
                  <div className="mt-0.5 font-display text-lg font-semibold text-white">
                    {activeDeckChoice.label}
                  </div>
                  <div className="text-xs text-white/70">
                    {activeDeckChoice.caption}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-white/60 mb-2">
                  Select Player Hardware
                </div>
                <div className="grid grid-cols-5 gap-1.5">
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
                            ? "flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl bg-white text-[#111114] text-[11px] font-semibold transition-colors"
                            : "flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white/75 text-[11px] font-medium transition-colors"
                        }
                      >
                        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className="truncate max-w-full">
                          {deck.id === "carplay"
                            ? "CarPlay"
                            : deck.id === "radio"
                              ? "Radio"
                              : deck.id === "cd"
                                ? "CD"
                                : deck.id === "cassette"
                                  ? "Cassette"
                                  : "Vinyl"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </motion.section>
    );
  }

  /* Cinematic Website Experience (Browser Default) */
  return (
    <motion.section
      key="cinematic-website"
      aria-label="POP Studio broadcast landing"
      initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={prefersReducedMotion ? undefined : { opacity: 0, y: -8 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-10 sm:space-y-12"
    >
      {/* 1. Widescreen Studio Hero */}
      <div className="relative rounded-3xl overflow-hidden border border-[var(--ps-border)] shadow-2xl bg-[#121216] text-white">
        <div className="relative aspect-[16/10] sm:aspect-[16/8.6] w-full">
          {!heroImgFailed ? (
            <img
              src="/src/assets/images/hero_radio_studio_1796914406386.jpg"
              alt="Analog broadcast console, turntable, and studio microphones under warm lamp light"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-[#1C1624] via-[#12131A] to-[#1D1216]" />
          )}

          {/* High-contrast editorial scrim */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/50 to-black/20"
          />

          <div className="relative z-10 h-full flex flex-col justify-end p-6 sm:p-10 lg:p-14 max-w-3xl">
            <p className="text-xs font-mono tracking-wide text-white/75">
              {studioSettings.stationFrequency || "98.4 FM"} · LIVE CO-HOST BOOTH · VINYL, CASSETTE & CD DECKS
            </p>
            <h1 className="mt-3 font-display text-3xl sm:text-5xl lg:text-[54px] font-semibold tracking-tight text-white leading-[1.06] [text-wrap:balance]">
              Turn any song list into a live broadcast.
            </h1>
            <p className="mt-4 text-sm sm:text-base lg:text-lg text-white/80 max-w-xl leading-relaxed">
              Drop in track titles, Spotify or Apple Music links, or your own audio files.{" "}
              {studioSettings.hostFormat === "solo"
                ? `${hosts[0].name} spins the crate`
                : `${hosts[0].name} and ${hosts[1].name} spin the crate`}{" "}
              with spoken liner notes, smooth crossfades, and tactile player hardware.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <motion.button
                type="button"
                whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                onClick={onEnterStudio}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] text-sm font-semibold shadow-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <span>{tracks.length > 0 ? "Open Studio Crate" : "Enter the Studio"}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </motion.button>

              <button
                type="button"
                disabled={isBuildingPlaylist}
                onClick={onStartSampleShow}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/14 hover:bg-white/22 border border-white/20 backdrop-blur-md text-white text-sm font-medium transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isBuildingPlaylist ? "Loading Show…" : "Spin Sample Show"}</span>
              </button>

              {tracks.length > 0 && (
                <button
                  type="button"
                  onClick={onResumeCrate}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-black/35 hover:bg-black/50 border border-white/15 text-white/90 text-sm font-medium transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Resume ({tracks.length})</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Asymmetric Hardware & Deck Showcase */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Vinyl Showcase */}
        <div className="lg:col-span-6 liquid-glass-surface rounded-3xl overflow-hidden flex flex-col">
          <div className="relative aspect-[4/3] w-full bg-black/10 overflow-hidden">
            {!vinylImgFailed ? (
              <img
                src="/src/assets/images/showcase_vinyl_booth_1796914408123.jpg"
                alt="Colored vinyl record spinning on a precision studio turntable"
                referrerPolicy="no-referrer"
                onError={() => setVinylImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[var(--ps-muted)]">
                <Disc3 className="w-12 h-12" aria-hidden="true" />
              </div>
            )}
          </div>
          <div className="p-6 flex-1 flex flex-col justify-between gap-4">
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-semibold text-[var(--ps-ink)] tracking-tight">
                Colored Wax & Tonearm Physics
              </h2>
              <p className="mt-1.5 text-sm text-[var(--ps-muted)] leading-relaxed">
                Automatic Discogs pressing lookups, album-matched ambient washes, and subtle needle-drop transitions between breaks.
              </p>
            </div>
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--ps-border)]">
              <span className="text-xs font-mono text-[var(--ps-muted)]">
                VINYL TURNTABLE · CD JEWEL · RADIO LCD
              </span>
              <button
                type="button"
                onClick={() => {
                  onSelectDeckMode("vinyl");
                  onEnterStudio();
                }}
                className="text-xs font-semibold text-[var(--ps-accent)] hover:underline whitespace-nowrap shrink-0"
              >
                Use Vinyl Deck →
              </button>
            </div>
          </div>
        </div>

        {/* Cassette Showcase */}
        <div className="lg:col-span-6 liquid-glass-surface rounded-3xl overflow-hidden flex flex-col">
          <div className="relative aspect-[4/3] w-full bg-black/10 overflow-hidden">
            {!cassetteImgFailed ? (
              <img
                src="/src/assets/images/showcase_cassette_deck_1796914406447.jpg"
                alt="Analog brushed-aluminum stereo cassette deck with visible magnetic tape reels"
                referrerPolicy="no-referrer"
                onError={() => setCassetteImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[var(--ps-muted)]">
                <CassetteTape className="w-12 h-12" aria-hidden="true" />
              </div>
            )}
          </div>
          <div className="p-6 flex-1 flex flex-col justify-between gap-4">
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-semibold text-[var(--ps-ink)] tracking-tight">
                Analog Type II Cassette Deck
              </h2>
              <p className="mt-1.5 text-sm text-[var(--ps-muted)] leading-relaxed">
                Switch into tape transport mode with dual spinning reels that spool live across every track, custom paper cassette labels, and transport keys.
              </p>
            </div>
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--ps-border)]">
              <span className="text-xs font-mono text-[var(--ps-muted)]">
                CHROME TYPE II · DUAL SPOOL TRANSPORT
              </span>
              <button
                type="button"
                onClick={() => {
                  onSelectDeckMode("cassette");
                  onEnterStudio();
                }}
                className="text-xs font-semibold text-[var(--ps-accent)] hover:underline whitespace-nowrap shrink-0"
              >
                Use Cassette Deck →
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Five Hardware Modes + Editorial Capabilities */}
      <div className="liquid-glass-surface rounded-3xl p-6 sm:p-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--ps-border)] pb-6">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--ps-ink)] [text-wrap:balance]">
              Five player decks, one live booth.
            </h2>
            <p className="mt-1.5 text-sm text-[var(--ps-muted)]">
              Pick the player look you want to broadcast on, or switch live while a track is spinning.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCustomizer}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl liquid-glass-control text-xs font-semibold text-[var(--ps-ink)] whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--ps-muted)]" aria-hidden="true" />
            <span>Open Studio Setup</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {DECK_CHOICES.map((deck) => {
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
                className={
                  active
                    ? "text-left p-4 rounded-2xl border-2 border-[var(--ps-accent)] bg-black/[0.04] dark:bg-white/[0.07] transition-all"
                    : "text-left p-4 rounded-2xl border border-[var(--ps-border)] hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-all"
                }
              >
                <Icon
                  className={
                    active
                      ? "w-5 h-5 text-[var(--ps-accent)]"
                      : "w-5 h-5 text-[var(--ps-muted)]"
                  }
                  aria-hidden="true"
                />
                <div className="mt-3 text-sm font-semibold text-[var(--ps-ink)]">
                  {deck.label}
                </div>
                <div className="mt-1 text-xs text-[var(--ps-muted)] leading-snug">
                  {deck.caption}
                </div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2 border-t border-[var(--ps-border)]">
          <div>
            <div className="text-xs font-mono text-[var(--ps-muted)]">01.</div>
            <h3 className="mt-1.5 font-display text-lg font-semibold text-[var(--ps-ink)]">
              Flexible Song Matching
            </h3>
            <p className="mt-1.5 text-sm text-[var(--ps-muted)] leading-relaxed">
              Type tracks in any natural order—Song - Artist, Artist - Song, Song by Artist, or Spotify and Apple links—and queue them into a show.
            </p>
          </div>
          <div>
            <div className="text-xs font-mono text-[var(--ps-muted)]">02.</div>
            <h3 className="mt-1.5 font-display text-lg font-semibold text-[var(--ps-ink)]">
              Consistent Spoken Co-Hosts
            </h3>
            <p className="mt-1.5 text-sm text-[var(--ps-muted)] leading-relaxed">
              Pick solo or duo radio personalities with locked voices across every break, sharing track stories, intros, and station sign-offs.
            </p>
          </div>
          <div>
            <div className="text-xs font-mono text-[var(--ps-muted)]">03.</div>
            <h3 className="mt-1.5 font-display text-lg font-semibold text-[var(--ps-ink)]">
              Full Audio & Mix Export
            </h3>
            <p className="mt-1.5 text-sm text-[var(--ps-muted)] leading-relaxed">
              Drop local MP3, M4A, WAV, or FLAC files for full-length spins, then export your complete hosted radio broadcast as an audio mix.
            </p>
          </div>
        </div>
      </div>

      {/* 4. Windows Desktop App & EXE Launcher Bar */}
      <div className="liquid-glass-surface rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="max-w-xl">
          <div className="inline-flex items-center gap-2 text-xs font-mono text-[var(--ps-muted)]">
            <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
            <span>WINDOWS DESKTOP APP · EXE START MENU</span>
          </div>
          <h2 className="mt-2 font-display text-xl sm:text-2xl font-semibold tracking-tight text-[var(--ps-ink)]">
            Run POP Studio as a dedicated desktop booth.
          </h2>
          <p className="mt-1.5 text-sm text-[var(--ps-muted)] leading-relaxed">
            The Windows app opens straight into the EXE Start Menu for instant crate launching, local .env API key access, and standalone playback.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setPreviewMode("exe")}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl liquid-glass-control text-xs sm:text-sm font-semibold text-[var(--ps-ink)] whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-4 h-4 text-[var(--ps-muted)]" aria-hidden="true" />
            <span>Preview EXE Start Menu</span>
          </button>

          {exeDownload && (
            <a
              href={exeDownload.url}
              download={exeDownload.filename}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 shadow-sm"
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
    </motion.section>
  );
}
