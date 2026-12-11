import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import {
  ArrowDown,
  ArrowRight,
  CassetteTape,
  Disc,
  Disc3,
  Mic,
  Play,
  Radio,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import trailerHeroImg from "../assets/images/trailer_pastel_studio_hero_1796993747053.jpg";
import trailerCrateImg from "../assets/images/trailer_vinyl_crate_pastel_1796993746360.jpg";
import trailerBoothImg from "../assets/images/trailer_cohost_booth_pastel_1796993748524.jpg";
import trailerDecksImg from "../assets/images/trailer_five_decks_pastel_1796993747008.jpg";
import {
  trailerAudio,
  type TeaserPlaybackState,
  type TrailerChapterIndex,
} from "../lib/trailerAudio";
import type { HostDuo, StudioSettings } from "../types";

interface StartExperienceProps {
  studioSettings: StudioSettings;
  hosts: HostDuo;
  showName: string;
  prefersReducedMotion: boolean;
  onEnterStudio: () => void;
}

const CHAPTERS: Array<{
  index: TrailerChapterIndex;
  code: string;
  label: string;
}> = [
  { index: 0, code: "01", label: "Opening" },
  { index: 1, code: "02", label: "The Crate" },
  { index: 2, code: "03", label: "Co-Hosts" },
  { index: 3, code: "04", label: "Three Decks" },
];

const SAMPLE_CUE_SHEET = [
  { num: "01", artist: "Fleetwood Mac", title: "Dreams", length: "04:17" },
  {
    num: "02",
    artist: "Daft Punk",
    title: "Something About Us",
    length: "03:51",
  },
  { num: "03", artist: "Sade", title: "Kiss of Life", length: "05:50" },
  { num: "04", artist: "Tame Impala", title: "Borderline", length: "03:58" },
];

const DECK_VIGNETTES = [
  {
    num: "01",
    label: "Vinyl Turntable",
    detail: "33⅓ RPM · Tonearm cue",
    tileClass: "bento-amber",
    icon: Disc3,
  },
  {
    num: "02",
    label: "Cassette Deck",
    detail: "Chrome tape · Dual spool",
    tileClass: "bento-sky",
    icon: CassetteTape,
  },
  {
    num: "03",
    label: "CD Transport",
    detail: "Top-loading aluminum bay",
    tileClass: "bento-mint",
    icon: Disc,
  },
];

interface ParallaxMediaFrameProps {
  src: string;
  alt: string;
  failed: boolean;
  onError: () => void;
  fallbackIcon: ReactNode;
  fallbackCaption: string;
  sceneKicker: string;
  sceneTitle: string;
  prefersReducedMotion: boolean;
  aspectClassName?: string;
}

function ParallaxMediaFrame({
  src,
  alt,
  failed,
  onError,
  fallbackIcon,
  fallbackCaption,
  sceneKicker,
  sceneTitle,
  prefersReducedMotion,
  aspectClassName = "aspect-[16/9]",
}: ParallaxMediaFrameProps) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: frameRef,
    offset: ["start end", "end start"],
  });

  const scale = useTransform(scrollYProgress, [0, 0.5, 1], [1.06, 1.0, 1.03]);
  const y = useTransform(scrollYProgress, [0, 1], [-14, 14]);

  return (
    <div
      ref={frameRef}
      className={`relative w-full ${aspectClassName} rounded-[28px] overflow-hidden border border-[var(--ps-border)] bg-[#E4DEF9] shadow-[0_24px_56px_-24px_rgba(24,20,56,0.22)]`}
    >
      {!failed ? (
        <motion.img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={onError}
          style={prefersReducedMotion ? undefined : { scale, y }}
          className="w-full h-full object-cover will-change-transform"
        />
      ) : (
        <div className="w-full h-full bg-gradient-to-br from-[#DCD4FB] via-[#ECE8FC] to-[#F9DFB8] flex flex-col items-center justify-center gap-3 p-6 text-center text-[#111318]">
          <div className="w-14 h-14 rounded-2xl bg-white/80 flex items-center justify-center shadow-sm">
            {fallbackIcon}
          </div>
          <p className="font-display text-base font-semibold">{fallbackCaption}</p>
        </div>
      )}

      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent pointer-events-none"
      />
      <div className="absolute bottom-5 left-5 right-5 sm:bottom-7 sm:left-7 sm:right-7 text-white pointer-events-none">
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/80 tabular-nums">
          {sceneKicker}
        </p>
        <p className="mt-1 font-display text-lg sm:text-xl font-semibold leading-snug">
          {sceneTitle}
        </p>
      </div>
    </div>
  );
}

export default function StartExperience({
  studioSettings,
  hosts,
  showName,
  prefersReducedMotion,
  onEnterStudio,
}: StartExperienceProps) {
  const [activeChapter, setActiveChapter] = useState<TrailerChapterIndex>(0);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [teaserState, setTeaserState] = useState<TeaserPlaybackState>("idle");
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [crateImgFailed, setCrateImgFailed] = useState(false);
  const [boothImgFailed, setBoothImgFailed] = useState(false);
  const [decksImgFailed, setDecksImgFailed] = useState(false);

  const act0Ref = useRef<HTMLElement | null>(null);
  const act1Ref = useRef<HTMLElement | null>(null);
  const act2Ref = useRef<HTMLElement | null>(null);
  const act3Ref = useRef<HTMLElement | null>(null);
  const playedAutoTeaserRef = useRef(false);
  const lastCuedChapterRef = useRef<TrailerChapterIndex | null>(null);

  const effectiveStationName = studioSettings.stationName.trim() || showName;
  const stationFrequency = studioSettings.stationFrequency || "98.4 FM";
  const hostLine =
    studioSettings.hostFormat === "solo"
      ? hosts[0].name
      : `${hosts[0].name} & ${hosts[1].name}`;

  useEffect(() => {
    trailerAudio.setTeaserStateListener(setTeaserState);
    return () => {
      trailerAudio.setTeaserStateListener(null);
      trailerAudio.disableSound();
    };
  }, []);

  useEffect(() => {
    const refs: Array<{ idx: TrailerChapterIndex; el: HTMLElement | null }> = [
      { idx: 0, el: act0Ref.current },
      { idx: 1, el: act1Ref.current },
      { idx: 2, el: act2Ref.current },
      { idx: 3, el: act3Ref.current },
    ];

    const observer = new IntersectionObserver(
      (entries) => {
        let bestIdx: TrailerChapterIndex | null = null;
        let bestRatio = 0;

        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const attr = entry.target.getAttribute("data-chapter");
          const parsed = Number(attr);
          if (
            (parsed === 0 || parsed === 1 || parsed === 2 || parsed === 3) &&
            entry.intersectionRatio >= bestRatio
          ) {
            bestRatio = entry.intersectionRatio;
            bestIdx = parsed;
          }
        }

        if (bestIdx !== null) {
          setActiveChapter(bestIdx);
        }
      },
      {
        rootMargin: "-18% 0px -32% 0px",
        threshold: [0.15, 0.35, 0.6],
      },
    );

    for (const item of refs) {
      if (item.el) observer.observe(item.el);
    }

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!soundEnabled) {
      lastCuedChapterRef.current = null;
      return;
    }

    if (lastCuedChapterRef.current !== activeChapter) {
      lastCuedChapterRef.current = activeChapter;
      trailerAudio.playChapterCue(activeChapter);

      if (activeChapter === 2 && !playedAutoTeaserRef.current) {
        playedAutoTeaserRef.current = true;
        void trailerAudio.playHostTeaser(hosts, effectiveStationName);
      }
    }
  }, [activeChapter, effectiveStationName, hosts, soundEnabled]);

  const handleToggleSound = () => {
    if (soundEnabled) {
      setSoundEnabled(false);
      playedAutoTeaserRef.current = false;
      trailerAudio.disableSound();
      return;
    }

    const ok = trailerAudio.enableSound(activeChapter);
    if (ok) {
      lastCuedChapterRef.current = activeChapter;
      setSoundEnabled(true);
      if (activeChapter === 2 && !playedAutoTeaserRef.current) {
        playedAutoTeaserRef.current = true;
        void trailerAudio.playHostTeaser(hosts, effectiveStationName);
      }
    }
  };

  const handlePlayHostTeaser = () => {
    if (teaserState === "playing" || teaserState === "loading") {
      trailerAudio.stopHostTeaser();
      return;
    }

    if (!soundEnabled) {
      const ok = trailerAudio.enableSound(2);
      if (!ok) return;
      lastCuedChapterRef.current = 2;
      setSoundEnabled(true);
    }
    playedAutoTeaserRef.current = true;
    void trailerAudio.playHostTeaser(hosts, effectiveStationName);
  };

  const handleJumpToChapter = (chapter: TrailerChapterIndex) => {
    const map = [
      act0Ref.current,
      act1Ref.current,
      act2Ref.current,
      act3Ref.current,
    ];
    map[chapter]?.scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      block: "start",
    });
  };

  const handleEnterStudioClean = () => {
    trailerAudio.disableSound();
    setSoundEnabled(false);
    onEnterStudio();
  };

  const activeChapterInfo = CHAPTERS[activeChapter];

  return (
    <motion.section
      key="editorial-cinematic-trailer"
      aria-label="POP Studio cinematic trailer"
      initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={prefersReducedMotion ? undefined : { opacity: 0, y: -8 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className="relative space-y-16 sm:space-y-24 pb-16"
    >
      {/* Compact Editorial Trailer Bar (inline on mobile to respect sticky cap, sticky on sm+) */}
      <div className="relative sm:sticky sm:top-20 z-10 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-2xl sm:rounded-full liquid-glass-bar border">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-mono text-xs font-medium tabular-nums text-[var(--ps-ink)] whitespace-nowrap shrink-0">
            {activeChapterInfo.code} / 04
          </span>
          <span aria-hidden="true" className="text-[var(--ps-muted)] text-xs">
            ·
          </span>
          <span className="text-xs font-medium text-[var(--ps-muted)] truncate">
            {activeChapterInfo.label}
          </span>
          <div
            className="hidden md:flex items-center gap-1 pl-2 border-l border-[var(--ps-border)]"
            role="navigation"
            aria-label="Trailer chapters"
          >
            {CHAPTERS.map((chap) => {
              const isCurrent = chap.index === activeChapter;
              return (
                <button
                  key={chap.code}
                  type="button"
                  onClick={() => handleJumpToChapter(chap.index)}
                  aria-label={`Jump to chapter ${chap.code}: ${chap.label}`}
                  className={
                    isCurrent
                      ? "px-2.5 py-1 rounded-full bg-[#111318] text-white font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap shrink-0 transition-colors"
                      : "px-2.5 py-1 rounded-full text-[var(--ps-muted)] hover:text-[var(--ps-ink)] font-mono text-[11px] font-medium tabular-nums whitespace-nowrap shrink-0 transition-colors"
                  }
                >
                  {chap.code}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 ml-auto">
          <button
            type="button"
            onClick={handleToggleSound}
            aria-pressed={soundEnabled}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-full liquid-glass-control text-xs font-semibold text-[var(--ps-ink)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
          >
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5 text-[var(--ps-ink)]" aria-hidden="true" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-[var(--ps-muted)]" aria-hidden="true" />
            )}
            <span>{soundEnabled ? "Sound On" : "Sound Off"}</span>
            {soundEnabled && !prefersReducedMotion && (
              <span className="inline-flex items-end gap-0.5 h-3" aria-hidden="true">
                <span className="w-0.5 h-2 bg-[#111318] dark:bg-white rounded-full animate-bounce" />
                <span
                  className="w-0.5 h-3 bg-[#111318] dark:bg-white rounded-full animate-bounce"
                  style={{ animationDelay: "120ms" }}
                />
                <span
                  className="w-0.5 h-1.5 bg-[#111318] dark:bg-white rounded-full animate-bounce"
                  style={{ animationDelay: "240ms" }}
                />
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={handleEnterStudioClean}
            className="inline-flex items-center gap-2 min-h-[40px] px-5 py-2 rounded-full bg-[#111318] hover:bg-[#232734] text-white text-xs font-semibold shadow-sm transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
          >
            <span>Enter Studio</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* ACT I: Opening Title Frame */}
      <article
        ref={act0Ref}
        data-chapter="0"
        className="scroll-mt-36 space-y-8 sm:space-y-10"
      >
        <div className="max-w-4xl space-y-4">
          <p className="text-xs sm:text-sm font-medium text-[var(--ps-muted)]">
            {effectiveStationName}
            <span aria-hidden="true" className="mx-2">·</span>
            <span className="font-mono tabular-nums">{stationFrequency}</span>
            <span aria-hidden="true" className="mx-2">·</span>
            <span>Hosted Broadcast Trailer</span>
          </p>

          <h1 className="font-display text-[clamp(2.5rem,5.5vw,4.35rem)] font-bold tracking-tight leading-[1.03] text-[var(--ps-ink)] [text-wrap:balance]">
            Any song list, spun live on air.
          </h1>

          <p className="text-base sm:text-lg text-[var(--ps-muted)] max-w-[62ch] leading-relaxed">
            Drop in track titles, streaming links, or local audio files.{" "}
            {studioSettings.hostFormat === "solo"
              ? `${hosts[0].name} steps into the booth`
              : `${hosts[0].name} and ${hosts[1].name} step into the booth`}{" "}
            with spoken liner notes, smooth crossfades, and five tactile decks.
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={handleEnterStudioClean}
              className="inline-flex items-center gap-2.5 min-h-[44px] px-7 py-3 rounded-full bg-[#111318] hover:bg-[#232734] text-white text-sm font-semibold shadow-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
            >
              <span>Enter Studio</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => handleJumpToChapter(1)}
              className="inline-flex items-center gap-2 min-h-[44px] px-2 text-xs sm:text-sm font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] transition-colors whitespace-nowrap shrink-0"
            >
              <span>Scroll the reel</span>
              <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <ParallaxMediaFrame
          src={trailerHeroImg}
          alt="Sunlit minimalist broadcast studio with pastel lavender walls, analog turntable, and dual microphones"
          failed={heroImgFailed}
          onError={() => setHeroImgFailed(true)}
          fallbackIcon={<Radio className="w-6 h-6 text-[#111318]" aria-hidden="true" />}
          fallbackCaption={`${effectiveStationName} · Studio Booth`}
          sceneKicker="Scene 01 · Morning Broadcast Booth"
          sceneTitle="Analog warmth meets live AI co-hosting"
          prefersReducedMotion={prefersReducedMotion}
        />
      </article>

      {/* ACT II: The Crate & Song Matching */}
      <article
        ref={act1Ref}
        data-chapter="1"
        className="scroll-mt-36 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch pt-4 border-t border-[var(--ps-border)]"
      >
        <div className="lg:col-span-5 flex flex-col justify-between gap-8 py-2">
          <div className="space-y-3">
            <p className="font-mono text-xs font-medium tabular-nums text-[var(--ps-muted)]">
              02 · Crate &amp; Song Matching
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight leading-[1.1] text-[var(--ps-ink)] [text-wrap:balance]">
              Type songs in any order. We pull the pressing.
            </h2>
            <p className="text-sm sm:text-base text-[var(--ps-muted)] leading-relaxed max-w-[54ch]">
              Paste plain track names, Apple Music or Spotify links, or drag local MP3, WAV, and FLAC files directly into the crate. Artwork, release years, and playable streams align automatically.
            </p>
          </div>

          <div className="liquid-glass-surface rounded-[24px] p-5 sm:p-6 space-y-1">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--ps-border)] text-xs text-[var(--ps-muted)]">
              <span className="font-medium text-[var(--ps-ink)]">Sample Broadcast Cue Sheet</span>
              <span className="font-mono tabular-nums">4 tracks</span>
            </div>
            <div className="divide-y divide-[var(--ps-border)]">
              {SAMPLE_CUE_SHEET.map((row, idx) => (
                <motion.div
                  key={row.num}
                  initial={prefersReducedMotion ? false : { opacity: 0, x: -10 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, amount: 0.4 }}
                  transition={{
                    duration: 0.35,
                    delay: prefersReducedMotion ? 0 : idx * 0.06,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="py-3 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="flex items-baseline gap-3 min-w-0">
                    <span className="font-mono text-xs tabular-nums text-[var(--ps-muted)] shrink-0">
                      {row.num}
                    </span>
                    <div className="min-w-0 truncate text-sm">
                      <span className="font-semibold text-[var(--ps-ink)]">
                        {row.title}
                      </span>
                      <span aria-hidden="true" className="mx-1.5 text-[var(--ps-muted)]">
                        ·
                      </span>
                      <span className="text-[var(--ps-muted)]">{row.artist}</span>
                    </div>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-[var(--ps-muted)] shrink-0">
                    {row.length}
                  </span>
                </motion.div>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 flex">
          <ParallaxMediaFrame
            src={trailerCrateImg}
            alt="Pastel lavender, butter-yellow, and sky-blue vinyl sleeves arranged beside a white turntable and handwritten tracklist"
            failed={crateImgFailed}
            onError={() => setCrateImgFailed(true)}
            fallbackIcon={<Disc3 className="w-6 h-6 text-[#111318]" aria-hidden="true" />}
            fallbackCaption="Vinyl Crate & Track Matching"
            sceneKicker="Scene 02 · The Record Crate"
            sceneTitle="Sleeve art, Discogs pressings, and local audio files"
            prefersReducedMotion={prefersReducedMotion}
            aspectClassName="aspect-[16/9] lg:aspect-auto lg:h-full lg:min-h-[440px]"
          />
        </div>
      </article>

      {/* ACT III: The Co-Host Booth */}
      <article
        ref={act2Ref}
        data-chapter="2"
        className="scroll-mt-36 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch pt-4 border-t border-[var(--ps-border)]"
      >
        <div className="lg:col-span-7 flex order-2 lg:order-1">
          <ParallaxMediaFrame
            src={trailerBoothImg}
            alt="Two studio radio hosts conversing across a sunlit white desk with broadcast microphones and pastel curtains"
            failed={boothImgFailed}
            onError={() => setBoothImgFailed(true)}
            fallbackIcon={<Mic className="w-6 h-6 text-[#111318]" aria-hidden="true" />}
            fallbackCaption={`${hostLine} · On Air`}
            sceneKicker={`Scene 03 · ${hostLine}`}
            sceneTitle="Consistent host voices across every break"
            prefersReducedMotion={prefersReducedMotion}
            aspectClassName="aspect-[16/9] lg:aspect-auto lg:h-full lg:min-h-[440px]"
          />
        </div>

        <div className="lg:col-span-5 order-1 lg:order-2 bento-lavender rounded-[28px] p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <p className="font-mono text-xs font-medium tabular-nums opacity-75">
              03 · Spoken Liner Notes · {hostLine}
            </p>
            <h2 className="font-display text-3xl font-bold tracking-tight leading-[1.1] [text-wrap:balance]">
              Voices that carry the room between records.
            </h2>
            <p className="text-sm opacity-85 leading-relaxed">
              Choose a solo presenter or a co-host duo with locked voices, pacing, and studio humor—introducing songs, sharing backstory, and fading smoothly back into the music.
            </p>
          </div>

          <div className="rounded-2xl bg-white/80 dark:bg-black/25 p-4 sm:p-5 space-y-3 border border-black/5">
            <div className="space-y-1">
              <div className="text-[11px] font-mono font-semibold opacity-70">
                {hosts[0].name}
              </div>
              <p className="text-xs sm:text-sm leading-relaxed">
                “Spinning up your evening crate on {effectiveStationName}—starting with warm analog keys before the needle drops.”
              </p>
            </div>
            {studioSettings.hostFormat === "duo" && (
              <div className="pt-3 border-t border-black/10 space-y-1">
                <div className="text-[11px] font-mono font-semibold opacity-70">
                  {hosts[1].name}
                </div>
                <p className="text-xs sm:text-sm leading-relaxed">
                  “Volume’s up, fade’s set. Drop your tracklist anytime and we’ll keep the booth running.”
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={handlePlayHostTeaser}
              className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2.5 rounded-full bg-[#111318] hover:bg-[#232734] text-white text-xs font-semibold shadow-sm transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111318]"
            >
              {teaserState === "playing" || teaserState === "loading" ? (
                <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              )}
              <span>
                {teaserState === "loading"
                  ? "Loading Voice…"
                  : teaserState === "playing"
                    ? "Stop Host Teaser"
                    : "Play Host Teaser"}
              </span>
            </button>

            <div
              className="flex items-end gap-1 h-5 px-2"
              aria-hidden="true"
            >
              {[10, 16, 12, 18, 14, 17, 9, 15].map((heightPx, idx) => (
                <span
                  key={idx}
                  className={
                    teaserState === "playing" && !prefersReducedMotion
                      ? "w-1 rounded-full bg-current opacity-85 animate-pulse"
                      : "w-1 rounded-full bg-current opacity-30"
                  }
                  style={{
                    height: `${teaserState === "playing" ? heightPx : 6}px`,
                    animationDelay: `${idx * 90}ms`,
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </article>

      {/* ACT IV: Three Tactile Decks */}
      <article
        ref={act3Ref}
        data-chapter="3"
        className="scroll-mt-36 space-y-8 pt-4 border-t border-[var(--ps-border)]"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <p className="font-mono text-xs font-medium tabular-nums text-[var(--ps-muted)]">
              04 · Broadcast Hardware
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight leading-[1.1] text-[var(--ps-ink)] [text-wrap:balance]">
              Three tactile decks. Switch mid-song.
            </h2>
          </div>
          <p className="text-sm text-[var(--ps-muted)] max-w-md leading-relaxed">
            Move seamlessly between colored wax vinyl, dual-spool clear cassette, and brushed top-loading CD transport.
          </p>
        </div>

        <ParallaxMediaFrame
          src={trailerDecksImg}
          alt="Overhead studio arrangement of a translucent lavender vinyl turntable, clear cassette shell, and brushed silver CD transport"
          failed={decksImgFailed}
          onError={() => setDecksImgFailed(true)}
          fallbackIcon={<CassetteTape className="w-6 h-6 text-[#111318]" aria-hidden="true" />}
          fallbackCaption="Three Hardware Broadcast Decks"
          sceneKicker="Scene 04 · Tactile Hardware"
          sceneTitle="Vinyl, Cassette, and Top-Loading CD"
          prefersReducedMotion={prefersReducedMotion}
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {DECK_VIGNETTES.map((deck, idx) => {
            const Icon = deck.icon;
            return (
              <motion.div
                key={deck.num}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{
                  duration: 0.35,
                  delay: prefersReducedMotion ? 0 : idx * 0.05,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className={`${deck.tileClass} rounded-[22px] p-4 sm:p-5 flex flex-col justify-between gap-4`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-medium tabular-nums opacity-70">
                    {deck.num}
                  </span>
                  <Icon className="w-4 h-4 opacity-80" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold leading-snug">
                    {deck.label}
                  </h3>
                  <p className="text-xs opacity-80 mt-0.5">{deck.detail}</p>
                </div>
              </motion.div>
            );
          })}
        </div>
      </article>

      {/* Finale Curtain Call */}
      <footer className="liquid-glass-surface rounded-[32px] px-6 py-14 sm:py-20 text-center space-y-6">
        <p className="text-xs font-medium text-[var(--ps-muted)]">
          {effectiveStationName}
          <span aria-hidden="true" className="mx-2">·</span>
          <span className="font-mono tabular-nums">{stationFrequency}</span>
        </p>

        <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[var(--ps-ink)] [text-wrap:balance]">
          Your booth is waiting.
        </h2>

        <p className="text-sm sm:text-base text-[var(--ps-muted)] max-w-lg mx-auto leading-relaxed">
          Queue a tracklist, drop your local audio folder, or let the studio curate a broadcast in seconds.
        </p>

        <div className="pt-2">
          <button
            type="button"
            onClick={handleEnterStudioClean}
            className="inline-flex items-center gap-2.5 min-h-[48px] px-8 py-3.5 rounded-full bg-[#111318] hover:bg-[#232734] text-white text-sm sm:text-base font-semibold shadow-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
          >
            <span>Enter Studio</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <p className="pt-4 text-xs text-[var(--ps-muted)]">
          Hosted Audio
          <span aria-hidden="true" className="mx-2">·</span>
          Vinyl Physics
          <span aria-hidden="true" className="mx-2">·</span>
          WAV Mix Export
        </p>
      </footer>
    </motion.section>
  );
}
