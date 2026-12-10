import React, { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Compass,
  Disc3,
  Flame,
  Headphones,
  ListPlus,
  Moon,
  Play,
  Plus,
  RefreshCw,
  Search,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { vinylSfx } from "../lib/sfx";
import type { Track } from "../types";

export type OrbMatchPillar = "age" | "artist" | "genre" | "sound" | "tempo";
export type OrbTempoEnergy = "match" | "slow" | "mid" | "upbeat" | "high";
export type OrbArtistDiscovery = "close" | "balanced" | "discover";

interface CrateOrbAssistantProps {
  stationName: string;
  prefersReducedMotion: boolean;
  rundownSeeds?: string[];
  onApplyTracks: (
    tracks: Track[],
    meta: { note: string; stationTitle: string },
  ) => void;
  onAppendToRundown: (linesText: string, note: string) => void;
}

type OrbStep = 1 | 2 | 3 | 4 | 5 | "results";
type OrbVisualState = "idle" | "react" | "analyzing" | "ready";

interface PickedFavorite {
  key: string;
  query: string;
  title: string;
  artist: string;
  art: string | null;
}

interface OrbDnaSummary {
  ageLabel: string;
  artistLabel: string;
  genreLabel: string;
  soundLabel: string;
  tempoLabel?: string;
}

interface OrbCurateApiResponse {
  tracks: Track[];
  note: string;
  stationTitle: string;
  usedAi?: boolean;
  dnaSummary?: OrbDnaSummary;
  error?: string;
}

const ROUND_LABELS: Array<{ round: 1 | 2 | 3 | 4 | 5; name: string }> = [
  { round: 1, name: "3 Anthems" },
  { round: 2, name: "Scene" },
  { round: 3, name: "Pace" },
  { round: 4, name: "Wildcard" },
  { round: 5, name: "Set Size" },
];

const QUICK_FAVORITE_SETS: Array<
  Array<{ query: string; title: string; artist: string }>
> = [
  [
    { query: "Dua Lipa - Illusion", title: "Illusion", artist: "Dua Lipa" },
    { query: "Ellie Goulding - Close To Me", title: "Close To Me", artist: "Ellie Goulding" },
    { query: "Lola Young - Conceited", title: "Conceited", artist: "Lola Young" },
    { query: "Sabrina Carpenter - Espresso", title: "Espresso", artist: "Sabrina Carpenter" },
    { query: "RAYE - Escapism.", title: "Escapism.", artist: "RAYE" },
    { query: "Chappell Roan - Good Luck, Babe!", title: "Good Luck, Babe!", artist: "Chappell Roan" },
  ],
  [
    { query: "Daft Punk - Get Lucky", title: "Get Lucky", artist: "Daft Punk" },
    { query: "Sade - Smooth Operator", title: "Smooth Operator", artist: "Sade" },
    { query: "Fleetwood Mac - Dreams", title: "Dreams", artist: "Fleetwood Mac" },
    { query: "Frank Ocean - Pink + White", title: "Pink + White", artist: "Frank Ocean" },
    { query: "Tame Impala - The Less I Know the Better", title: "The Less I Know the Better", artist: "Tame Impala" },
    { query: "Jungle - Back On 74", title: "Back On 74", artist: "Jungle" },
  ],
  [
    { query: "Stevie Wonder - Sir Duke", title: "Sir Duke", artist: "Stevie Wonder" },
    { query: "Beach House - Space Song", title: "Space Song", artist: "Beach House" },
    { query: "Men I Trust - Show Me How", title: "Show Me How", artist: "Men I Trust" },
    { query: "SZA - Snooze", title: "Snooze", artist: "SZA" },
    { query: "Olivia Dean - Dive", title: "Dive", artist: "Olivia Dean" },
    { query: "Kaytranada - 10%", title: "10%", artist: "Kaytranada" },
  ],
];

const SCENE_CARDS = [
  {
    id: "Main Character / Baddie",
    title: "Main Character",
    prompt: "Walking in like you own the room",
    icon: Flame,
  },
  {
    id: "Upbeat & Sunny",
    title: "Windows Down",
    prompt: "Bright skies & zero stress",
    icon: Sun,
  },
  {
    id: "Getting Ready / Nail Salon",
    title: "Getting Ready",
    prompt: "Mirror check, nails & confidence",
    icon: Sparkles,
  },
  {
    id: "Chill & Cozy",
    title: "Cozy Recharge",
    prompt: "Warm drink, soft lighting",
    icon: Headphones,
  },
  {
    id: "Late-Night Focus",
    title: "Midnight Drive",
    prompt: "Neon streets & locked-in groove",
    icon: Moon,
  },
  {
    id: "Moody / Heartbreak",
    title: "Heartbreak Arc",
    prompt: "Feelings turned all the way up",
    icon: Disc3,
  },
];

const TEMPO_CARDS: Array<{
  id: OrbTempoEnergy;
  title: string;
  hint: string;
  bars: number;
}> = [
  { id: "match", title: "Match My Songs", hint: "Read my 3 picks", bars: 3 },
  { id: "slow", title: "Slow Sway", hint: "60–95 BPM · mellow", bars: 1 },
  { id: "mid", title: "Easy Strut", hint: "95–116 BPM · steady", bars: 2 },
  { id: "upbeat", title: "Upbeat Bounce", hint: "114–134 BPM · pop pulse", bars: 3 },
  { id: "high", title: "Full Rush", hint: "128+ BPM · dance floor", bars: 4 },
];

const STYLE_CARDS = [
  {
    id: "Same Sound & Scene",
    title: "Clone the Vibe",
    hint: "Stay tight to my 3 picks",
  },
  {
    id: "Fresh & Modern",
    title: "2020s Wave",
    hint: "Current hits & rising stars",
  },
  {
    id: "Hidden Gems",
    title: "Deep Crate Gems",
    hint: "Under-the-radar finds",
  },
  {
    id: "Smooth R&B / Soul",
    title: "Velvet R&B / Soul",
    hint: "Warm bass & smooth vocals",
  },
];

const DISCOVERY_OPTIONS: Array<{ id: OrbArtistDiscovery; label: string }> = [
  { id: "close", label: "More of my artists" },
  { id: "balanced", label: "Balanced blend" },
  { id: "discover", label: "Surprise me (new)" },
];

const PILLAR_OPTIONS: Array<{ id: OrbMatchPillar; label: string }> = [
  { id: "age", label: "Track Age" },
  { id: "artist", label: "Artist" },
  { id: "genre", label: "Genre" },
  { id: "tempo", label: "Tempo" },
  { id: "sound", label: "Sound" },
];

const SET_SIZE_CARDS = [
  { count: 5, label: "5 tracks", hint: "Quick spin · ~17m" },
  { count: 8, label: "8 tracks", hint: "Coffee break · ~27m" },
  { count: 12, label: "12 tracks", hint: "Mini broadcast · ~40m" },
  { count: 16, label: "16 tracks", hint: "Deep session · ~54m" },
  { count: 20, label: "20 tracks", hint: "Full headliner · ~68m" },
];

const ANALYSIS_STAGES = [
  "Reading original release years & BPM…",
  "Mapping related artists & scene neighbors…",
  "Scanning live mood playlists & genres…",
  "Locking your 3 picks & sequencing the show…",
];

function AuroraOrbGlyph({
  size = 46,
  orbState = "idle",
  pulseKey = 0,
  reducedMotion = false,
}: {
  size?: number;
  orbState?: OrbVisualState;
  pulseKey?: number;
  reducedMotion?: boolean;
}) {
  const clipId = useId();
  const cyanGradId = useId();
  const violetGradId = useId();
  const roseGradId = useId();
  const aquaWispyId = useId();
  const coreGradId = useId();
  const rimGradId = useId();

  const busy = orbState === "analyzing";
  const reacting = orbState === "react";
  const speedClass = busy
    ? "aurora-orb-curtain-busy"
    : reacting
      ? "aurora-orb-reacting"
      : "";

  return (
    <motion.div
      className="relative shrink-0 flex items-center justify-center select-none"
      style={{ width: size, height: size }}
      animate={
        reducedMotion
          ? undefined
          : busy
            ? { scale: [1, 1.07, 0.99, 1.05, 1] }
            : reacting
              ? { scale: [1, 1.17, 0.97, 1] }
              : { scale: 1 }
      }
      transition={
        busy
          ? { duration: 2.0, repeat: Infinity, ease: "easeInOut" }
          : { duration: 0.55, ease: "easeOut" }
      }
      aria-hidden="true"
    >
      {!reducedMotion && pulseKey > 0 && (
        <>
          <motion.span
            key={`r1-${pulseKey}`}
            initial={{ opacity: 0.8, scale: 0.85 }}
            animate={{ opacity: 0, scale: 1.75 }}
            transition={{ duration: 0.72, ease: "easeOut" }}
            className="pointer-events-none absolute inset-0 rounded-full border border-cyan-300/75"
          />
          <motion.span
            key={`r2-${pulseKey}`}
            initial={{ opacity: 0.65, scale: 0.88 }}
            animate={{ opacity: 0, scale: 1.95 }}
            transition={{ duration: 0.9, delay: 0.08, ease: "easeOut" }}
            className="pointer-events-none absolute inset-0 rounded-full border border-pink-400/60"
          />
        </>
      )}

      {!reducedMotion && busy && (
        <>
          <motion.span
            animate={{ rotate: 360 }}
            transition={{ duration: 4.2, repeat: Infinity, ease: "linear" }}
            className="pointer-events-none absolute -inset-2 rounded-full border border-dashed border-cyan-300/60"
          >
            <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.95)]" />
          </motion.span>
          <motion.span
            animate={{ rotate: -360 }}
            transition={{ duration: 6.4, repeat: Infinity, ease: "linear" }}
            className="pointer-events-none absolute -inset-3.5 rounded-full border border-dotted border-pink-400/50"
          >
            <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-pink-400 shadow-[0_0_8px_rgba(244,114,182,0.95)]" />
          </motion.span>
        </>
      )}

      <span
        className={`pointer-events-none absolute -inset-1.5 rounded-full blur-md ${
          !reducedMotion ? "aurora-orb-halo" : ""
        }`}
        style={{
          opacity: busy || orbState === "ready" ? 0.95 : 0.68,
          background:
            "radial-gradient(circle at 30% 25%, rgba(0,229,255,0.45), transparent 55%), radial-gradient(circle at 75% 35%, rgba(168,85,247,0.45), transparent 55%), radial-gradient(circle at 40% 80%, rgba(255,59,127,0.45), transparent 60%)",
        }}
      />

      <div
        className="relative rounded-full overflow-hidden"
        style={{
          width: size,
          height: size,
          background:
            "radial-gradient(circle at 22% 18%, #073245 0%, #09132E 44%, #1A0E33 72%, #470B25 100%)",
          boxShadow:
            "inset 0 1px 2px rgba(255,255,255,0.34), inset 0 -5px 10px rgba(4,4,16,0.75), 0 6px 18px -4px rgba(10,16,42,0.5)",
        }}
      >
        <div
          className={`absolute -inset-[20%] rounded-full blur-[6px] opacity-60 mix-blend-screen ${
            !reducedMotion ? "aurora-orb-curtain-a" : ""
          } ${!reducedMotion ? speedClass : ""}`}
          style={{
            background:
              "conic-gradient(from 210deg, rgba(0,240,255,0.55) 0deg, rgba(139,92,246,0.5) 115deg, rgba(255,59,127,0.6) 235deg, rgba(0,240,255,0.55) 360deg)",
          }}
        />

        <svg
          width={size}
          height={size}
          viewBox="0 0 100 100"
          fill="none"
          className="relative z-10 w-full h-full"
        >
          <defs>
            <clipPath id={clipId}>
              <circle cx="50" cy="50" r="49" />
            </clipPath>

            <linearGradient
              id={cyanGradId}
              x1="15"
              y1="20"
              x2="85"
              y2="78"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#00FFF0" stopOpacity="0.95" />
              <stop offset="50%" stopColor="#00B4FF" stopOpacity="0.82" />
              <stop offset="100%" stopColor="#2EE6A6" stopOpacity="0.55" />
            </linearGradient>

            <linearGradient
              id={violetGradId}
              x1="25"
              y1="15"
              x2="78"
              y2="82"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#C084FC" stopOpacity="0.88" />
              <stop offset="55%" stopColor="#6366F1" stopOpacity="0.82" />
              <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.72" />
            </linearGradient>

            <linearGradient
              id={roseGradId}
              x1="20"
              y1="80"
              x2="78"
              y2="25"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#FF2E6E" stopOpacity="0.92" />
              <stop offset="55%" stopColor="#FB7185" stopOpacity="0.8" />
              <stop offset="100%" stopColor="#F472B6" stopOpacity="0.45" />
            </linearGradient>

            <linearGradient
              id={aquaWispyId}
              x1="8"
              y1="52"
              x2="92"
              y2="46"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#2EE6A6" stopOpacity="0.55" />
              <stop offset="50%" stopColor="#7DD3FC" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#A78BFA" stopOpacity="0.55" />
            </linearGradient>

            <radialGradient id={coreGradId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
              <stop offset="28%" stopColor="#FFFFFF" stopOpacity="0.96" />
              <stop offset="55%" stopColor="#E0F2FE" stopOpacity="0.62" />
              <stop offset="78%" stopColor="#F472B6" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </radialGradient>

            <radialGradient id={rimGradId} cx="50%" cy="50%" r="50%">
              <stop offset="58%" stopColor="#030712" stopOpacity="0" />
              <stop offset="86%" stopColor="#030712" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#020617" stopOpacity="0.72" />
            </radialGradient>
          </defs>

          <g clipPath={`url(#${clipId})`}>
            <g style={{ mixBlendMode: "screen" }}>
              <g
                className={`${!reducedMotion ? "aurora-petal-c" : ""} ${
                  !reducedMotion ? speedClass : ""
                }`}
              >
                <path
                  d="M50 48 C24 38, 12 66, 36 80 C58 92, 80 72, 50 48 Z"
                  fill={`url(#${roseGradId})`}
                  opacity="0.9"
                />
                <path
                  d="M48 50 C30 56, 20 82, 46 84 C68 85, 74 62, 48 50 Z"
                  fill="#FF4D8D"
                  opacity="0.45"
                />
              </g>

              <g
                className={`${!reducedMotion ? "aurora-petal-b" : ""} ${
                  !reducedMotion ? speedClass : ""
                }`}
              >
                <path
                  d="M48 50 C52 16, 86 24, 84 54 C82 78, 56 76, 48 50 Z"
                  fill={`url(#${violetGradId})`}
                  opacity="0.88"
                />
                <path
                  d="M50 50 C34 22, 68 12, 74 42 C78 62, 60 66, 50 50 Z"
                  fill="#818CF8"
                  opacity="0.52"
                />
              </g>

              <g
                className={`${!reducedMotion ? "aurora-petal-a" : ""} ${
                  !reducedMotion ? speedClass : ""
                }`}
              >
                <path
                  d="M52 52 C20 12, 10 38, 28 58 C42 74, 72 86, 84 62 C92 46, 70 46, 52 52 Z"
                  fill={`url(#${cyanGradId})`}
                  opacity="0.92"
                />
              </g>

              <g
                className={`${!reducedMotion ? "aurora-petal-b" : ""} ${
                  !reducedMotion ? speedClass : ""
                }`}
              >
                <path
                  d="M10 54 C28 34, 48 44, 52 50 C62 60, 78 66, 90 44 C76 58, 58 50, 48 46 C34 40, 22 44, 10 54 Z"
                  fill={`url(#${aquaWispyId})`}
                  opacity="0.72"
                />
              </g>
            </g>

            <circle
              cx="50"
              cy="50"
              r={busy ? 31 : 27}
              fill={`url(#${coreGradId})`}
              className={`${!reducedMotion ? "aurora-core-pulse" : ""} ${
                !reducedMotion && busy ? "aurora-core-busy" : ""
              }`}
            />

            <circle cx="50" cy="50" r="50" fill={`url(#${rimGradId})`} />
            <circle
              cx="50"
              cy="50"
              r="49"
              stroke="#FFFFFF"
              strokeOpacity="0.18"
              strokeWidth="1"
            />
          </g>
        </svg>
      </div>
    </motion.div>
  );
}

export default function CrateOrbAssistant({
  stationName,
  prefersReducedMotion,
  rundownSeeds = [],
  onApplyTracks,
  onAppendToRundown,
}: CrateOrbAssistantProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [step, setStep] = useState<OrbStep>(1);

  // Round 1: 3 Anthem Slots
  const [selectedFavorites, setSelectedFavorites] = useState<PickedFavorite[]>([]);
  const [favSearchQuery, setFavSearchQuery] = useState("");
  const [favSearchResults, setFavSearchResults] = useState<Track[]>([]);
  const [isSearchingFavs, setIsSearchingFavs] = useState(false);
  const [favDropdownOpen, setFavDropdownOpen] = useState(false);
  const [quickSetIndex, setQuickSetIndex] = useState(0);
  const favSearchBoxRef = useRef<HTMLDivElement | null>(null);

  // Round 2: Scene / Vibe
  const [selectedMood, setSelectedMood] = useState<string>("Upbeat & Sunny");
  const [customMood, setCustomMood] = useState<string>("");

  // Round 3: Pace / Tempo
  const [tempoEnergy, setTempoEnergy] = useState<OrbTempoEnergy>("match");

  // Round 4: Crate Strategy & Artist Wildcard
  const [selectedFlavor, setSelectedFlavor] = useState<string>("Same Sound & Scene");
  const [customFlavor, setCustomFlavor] = useState<string>("");
  const [artistDiscovery, setArtistDiscovery] =
    useState<OrbArtistDiscovery>("balanced");

  // Round 5: Set Size & optional DNA tuning
  const [trackCount, setTrackCount] = useState<number>(8);
  const [showTuning, setShowTuning] = useState(false);
  const [matchPillars, setMatchPillars] = useState<OrbMatchPillar[]>([
    "age",
    "artist",
    "genre",
    "tempo",
    "sound",
  ]);

  // Orb reaction & auto-advance timer
  const [orbPulseKey, setOrbPulseKey] = useState(0);
  const [isReacting, setIsReacting] = useState(false);
  const [analysisStageIndex, setAnalysisStageIndex] = useState(0);
  const autoAdvanceRef = useRef<number | null>(null);

  // Results
  const [isCurating, setIsCurating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [curatedTracks, setCuratedTracks] = useState<Track[]>([]);
  const [curatedNote, setCuratedNote] = useState<string>("");
  const [curatedTitle, setCuratedTitle] = useState<string>("");
  const [curatedDna, setCuratedDna] = useState<OrbDnaSummary | null>(null);
  const [failedArtIds, setFailedArtIds] = useState<Record<string, boolean>>({});
  const [appendedNotice, setAppendedNotice] = useState(false);
  const [excludedHistory, setExcludedHistory] = useState<string[]>([]);

  const effectiveMood = customMood.trim() || selectedMood || "Easygoing mix";
  const effectiveFlavor =
    customFlavor.trim() || selectedFlavor || "Same Sound & Scene";
  const quickSuggestions =
    QUICK_FAVORITE_SETS[quickSetIndex % QUICK_FAVORITE_SETS.length];

  const clearPendingAdvance = () => {
    if (autoAdvanceRef.current !== null) {
      window.clearTimeout(autoAdvanceRef.current);
      autoAdvanceRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearPendingAdvance();
  }, []);

  const triggerOrbReact = (roundStepIndex?: number) => {
    setOrbPulseKey((k) => k + 1);
    setIsReacting(true);
    if (typeof roundStepIndex === "number") {
      vinylSfx.playQuizTap(roundStepIndex);
    } else {
      vinylSfx.playSoftSwitch();
    }
  };

  const advanceToRound = (nextRound: OrbStep, delayMs = 240) => {
    clearPendingAdvance();
    if (delayMs <= 0 || prefersReducedMotion) {
      setStep(nextRound);
      return;
    }
    autoAdvanceRef.current = window.setTimeout(() => {
      autoAdvanceRef.current = null;
      setStep(nextRound);
    }, delayMs);
  };

  useEffect(() => {
    if (!isReacting) return;
    const timer = window.setTimeout(() => setIsReacting(false), 620);
    return () => window.clearTimeout(timer);
  }, [isReacting, orbPulseKey]);

  useEffect(() => {
    if (!isCurating) {
      setAnalysisStageIndex(0);
      return;
    }
    const interval = window.setInterval(() => {
      setAnalysisStageIndex((prev) => (prev + 1) % ANALYSIS_STAGES.length);
    }, 1150);
    return () => window.clearInterval(interval);
  }, [isCurating]);

  useEffect(() => {
    const query = favSearchQuery.trim();
    if (!isOpen || step !== 1 || query.length < 2) {
      setFavSearchResults([]);
      setIsSearchingFavs(false);
      return;
    }

    const controller = new AbortController();
    setIsSearchingFavs(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch("/api/search-songs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query, limit: 6 }),
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("Search failed");
        const data = (await res.json()) as { tracks?: Track[] };
        if (!controller.signal.aborted) {
          setFavSearchResults(Array.isArray(data.tracks) ? data.tracks : []);
          setFavDropdownOpen(true);
        }
      } catch {
        if (!controller.signal.aborted) {
          setFavSearchResults([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingFavs(false);
        }
      }
    }, 220);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [favSearchQuery, isOpen, step]);

  useEffect(() => {
    if (!favDropdownOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        favSearchBoxRef.current &&
        !favSearchBoxRef.current.contains(e.target as Node)
      ) {
        setFavDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [favDropdownOpen]);

  const orbState: OrbVisualState = isCurating
    ? "analyzing"
    : isReacting
      ? "react"
      : step === "results"
        ? "ready"
        : "idle";

  const getOrbHostLine = (): string => {
    if (isCurating) return ANALYSIS_STAGES[analysisStageIndex];
    if (step === "results") {
      return `Ready — your ${curatedTracks.length}-track set is locked in with all your picks.`;
    }
    if (step === 1) {
      if (selectedFavorites.length === 0) {
        return "Round 1: Drop up to 3 anthems you never skip right now.";
      }
      if (selectedFavorites.length === 1) {
        return `Nice start with ${selectedFavorites[0].title}. Pick 2 more or jump straight in!`;
      }
      if (selectedFavorites.length === 2) {
        return `${selectedFavorites[0].title} + ${selectedFavorites[1].title} — room for 1 more wildcard.`;
      }
      return "All 3 slots locked! Ready for the scene round.";
    }
    if (step === 2) {
      return customMood.trim()
        ? `Got it — "${customMood.trim()}" energy. Hit Next when ready.`
        : "Round 2: Tap a scene card and I'll jump straight to tempo.";
    }
    if (step === 3) {
      return "Round 3: Tap how fast the room should move.";
    }
    if (step === 4) {
      return "Round 4: Pick your crate direction and how adventurous to get.";
    }
    return "Final round: Choose your show length and press Build Mix.";
  };

  const addPickedFavorite = (fav: PickedFavorite) => {
    const nextLength = selectedFavorites.some((item) => item.key === fav.key)
      ? selectedFavorites.length - 1
      : Math.min(3, selectedFavorites.length + 1);
    triggerOrbReact(Math.max(0, nextLength - 1));
    setSelectedFavorites((prev) => {
      const existing = prev.find((item) => item.key === fav.key);
      if (existing) {
        return prev.filter((item) => item.key !== fav.key);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), fav];
      }
      return [...prev, fav];
    });
  };

  const handleSelectSearchTrack = (track: Track) => {
    const key = `${track.title.toLowerCase()}::${track.artist.toLowerCase()}`;
    addPickedFavorite({
      key,
      query: `${track.artist} - ${track.title}`,
      title: track.title,
      artist: track.artist,
      art: track.art,
    });
    setFavSearchQuery("");
    setFavSearchResults([]);
    setFavDropdownOpen(false);
  };

  const handleManualAddFavorite = () => {
    const raw = favSearchQuery.trim();
    if (!raw) return;
    const parts = raw.split(/\s+-\s+|\s+by\s+/i);
    const artist = parts.length > 1 ? parts[0].trim() : "Custom pick";
    const title = parts.length > 1 ? parts.slice(1).join(" - ").trim() : raw;
    addPickedFavorite({
      key: raw.toLowerCase(),
      query: raw,
      title,
      artist,
      art: null,
    });
    setFavSearchQuery("");
    setFavSearchResults([]);
    setFavDropdownOpen(false);
  };

  const handleImportFromRundown = () => {
    if (rundownSeeds.length === 0) return;
    triggerOrbReact(2);
    const imported: PickedFavorite[] = rundownSeeds.slice(0, 3).map((line) => {
      const parts = line.split(/\s+-\s+|\s+by\s+/i);
      const artist = parts.length > 1 ? parts[0].trim() : "From rundown";
      const title = parts.length > 1 ? parts.slice(1).join(" - ").trim() : line;
      return {
        key: line.toLowerCase(),
        query: line,
        title,
        artist,
        art: null,
      };
    });
    setSelectedFavorites(imported);
  };

  const handleToggleQuickChip = (chip: {
    query: string;
    title: string;
    artist: string;
  }) => {
    const chipKey = `${chip.title.toLowerCase()}::${chip.artist.toLowerCase()}`;
    const alreadyPicked = selectedFavorites.some(
      (item) =>
        item.key === chipKey ||
        item.query.toLowerCase() === chip.query.toLowerCase(),
    );
    if (alreadyPicked) {
      triggerOrbReact(0);
      setSelectedFavorites((prev) =>
        prev.filter(
          (item) =>
            item.key !== chipKey &&
            item.query.toLowerCase() !== chip.query.toLowerCase(),
        ),
      );
      return;
    }
    addPickedFavorite({
      key: chipKey,
      query: chip.query,
      title: chip.title,
      artist: chip.artist,
      art: null,
    });
  };

  const handleRemoveFavorite = (key: string) => {
    triggerOrbReact();
    setSelectedFavorites((prev) => prev.filter((item) => item.key !== key));
  };

  const handleTogglePillar = (pillar: OrbMatchPillar) => {
    triggerOrbReact();
    setMatchPillars((prev) => {
      if (prev.includes(pillar)) {
        if (prev.length === 1) return prev;
        return prev.filter((p) => p !== pillar);
      }
      return [...prev, pillar];
    });
  };

  const handleAdjustCount = (delta: number) => {
    triggerOrbReact();
    setTrackCount((prev) => Math.max(3, Math.min(25, prev + delta)));
  };

  const isTrackFavoriteMatch = (track: Track): boolean => {
    const normTrackTitle = track.title
      .toLowerCase()
      .replace(/\s*\([^)]*\)/g, "")
      .trim();
    return selectedFavorites.some((f) => {
      const fTitle = f.title
        .toLowerCase()
        .replace(/\s*\([^)]*\)/g, "")
        .trim();
      return (
        normTrackTitle === fTitle ||
        normTrackTitle.includes(fTitle) ||
        fTitle.includes(normTrackTitle)
      );
    });
  };

  const runCurate = async (isPickAgain = false) => {
    clearPendingAdvance();
    triggerOrbReact(4);
    setIsCurating(true);
    setError(null);
    setAppendedNotice(false);

    const nextExclude = isPickAgain
      ? Array.from(
          new Set([
            ...excludedHistory,
            ...curatedTracks
              .filter((t) => !isTrackFavoriteMatch(t))
              .map((t) => `${t.artist} - ${t.title}`),
          ]),
        ).slice(-35)
      : [];

    if (!isPickAgain) {
      setExcludedHistory([]);
    }

    try {
      const response = await fetch("/api/orb-curate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          favoriteSongs: selectedFavorites.map((f) => f.query),
          mood: effectiveMood,
          mixFlavor: effectiveFlavor,
          tempoEnergy,
          artistDiscovery,
          count: trackCount,
          stationName,
          excludeTitles: nextExclude,
          matchPillars,
        }),
      });

      const data = (await response.json()) as OrbCurateApiResponse;
      if (!response.ok || !Array.isArray(data.tracks) || data.tracks.length === 0) {
        throw new Error(
          data.error ||
            "No matching playable tracks turned up for that combo. Try adjusting your scene or direction.",
        );
      }

      if (isPickAgain) {
        setExcludedHistory(nextExclude);
      }
      setCuratedTracks(data.tracks);
      setCuratedNote(
        data.note || `Curated ${data.tracks.length} tracks around your picks.`,
      );
      setCuratedTitle(data.stationTitle || "Aurora Crate");
      setCuratedDna(data.dnaSummary ?? null);
      setFailedArtIds({});
      setStep("results");
      setOrbPulseKey((k) => k + 1);
      setIsReacting(true);
      vinylSfx.playQuizReveal();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Aurora Orb hit a snag while curating.",
      );
    } finally {
      setIsCurating(false);
    }
  };

  const handleResetToStepOne = () => {
    clearPendingAdvance();
    triggerOrbReact();
    setError(null);
    setExcludedHistory([]);
    setStep(1);
  };

  const handleUseTracks = () => {
    if (curatedTracks.length === 0) return;
    onApplyTracks(curatedTracks, {
      note: curatedNote,
      stationTitle: curatedTitle,
    });
  };

  const handleAddToRundown = () => {
    if (curatedTracks.length === 0) return;
    const linesText = curatedTracks
      .map((track) => `${track.artist} - ${track.title}`)
      .join("\n");
    onAppendToRundown(linesText, curatedNote);
    setAppendedNotice(true);
  };

  const stepVariants = prefersReducedMotion
    ? { initial: { opacity: 1 }, animate: { opacity: 1 }, exit: { opacity: 1 } }
    : {
        initial: { opacity: 0, y: 6 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -5 },
      };

  const numericRound = step === "results" ? 6 : step;

  return (
    <div className="liquid-glass-surface rounded-[26px] overflow-hidden">
      {/* Lavender Bento Quiz Banner Header */}
      <div className="bento-lavender px-4 py-3.5 sm:px-5 sm:py-4 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            triggerOrbReact();
            setIsOpen((prev) => !prev);
          }}
          aria-expanded={isOpen}
          className="flex items-center gap-3 min-w-0 flex-1 text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111318] rounded-2xl"
        >
          <AuroraOrbGlyph
            size={44}
            orbState={orbState}
            pulseKey={orbPulseKey}
            reducedMotion={prefersReducedMotion}
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="font-display text-sm sm:text-[15px] font-semibold">
                Aurora Sound Quiz
              </span>
              <span className="text-[11px] opacity-75">
                Optional · 5 quick rounds
              </span>
            </div>
            <p className="text-xs opacity-80 truncate">
              {isOpen
                ? getOrbHostLine()
                : "Play a 30-second music quiz and let the Orb build your broadcast."}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            triggerOrbReact();
            setIsOpen((prev) => !prev);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#111318] hover:bg-[#242836] text-white text-xs font-semibold whitespace-nowrap shrink-0 shadow-sm transition-colors"
        >
          <span>{isOpen ? "Hide Quiz" : "Play Sound Quiz"}</span>
          <ChevronDown
            className={`w-3.5 h-3.5 opacity-80 transition-transform ${
              isOpen ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          />
        </button>
      </div>

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            key="orb-body"
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, height: 0 }}
            animate={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 1, height: "auto" }
            }
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.22 }}
            className="overflow-hidden"
          >
            <div className="p-4 sm:p-5 space-y-4">
              {/* Interactive 5-Round Progress Track */}
              {!isCurating && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div
                    className="flex items-center gap-1.5 flex-1 min-w-[14rem]"
                    role="tablist"
                    aria-label="Sound Quiz Rounds"
                  >
                    {ROUND_LABELS.map((item) => {
                      const isCurrent = step === item.round;
                      const isDone = numericRound > item.round;
                      return (
                        <button
                          key={item.round}
                          type="button"
                          onClick={() => {
                            clearPendingAdvance();
                            triggerOrbReact(item.round - 1);
                            setError(null);
                            setStep(item.round);
                          }}
                          className="group flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)] rounded-md py-1"
                        >
                          <div
                            className={`h-1.5 rounded-full transition-colors ${
                              isCurrent
                                ? "bg-[var(--ps-accent)]"
                                : isDone
                                  ? "bg-[#9E8CF9]"
                                  : "bg-[var(--ps-border)] group-hover:bg-[var(--ps-accent)]/40"
                            }`}
                          />
                          <div className="mt-1 flex items-center gap-1 text-[10px] font-medium truncate">
                            <span
                              className={`font-mono tabular-nums ${
                                isCurrent
                                  ? "text-[var(--ps-ink)] font-semibold"
                                  : "text-[var(--ps-muted)]"
                              }`}
                            >
                              {item.round}
                            </span>
                            <span
                              className={`hidden sm:inline truncate ${
                                isCurrent
                                  ? "text-[var(--ps-ink)] font-semibold"
                                  : "text-[var(--ps-muted)]"
                              }`}
                            >
                              {item.name}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {step !== 1 && (
                    <button
                      type="button"
                      onClick={handleResetToStepOne}
                      className="text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] transition-colors whitespace-nowrap shrink-0"
                    >
                      Restart
                    </button>
                  )}
                </div>
              )}

              <AnimatePresence mode="wait">
                {isCurating ? (
                  <motion.div
                    key="analyzing"
                    initial={stepVariants.initial}
                    animate={stepVariants.animate}
                    exit={stepVariants.exit}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
                    className="py-7 flex flex-col items-center justify-center text-center gap-4"
                  >
                    <AuroraOrbGlyph
                      size={88}
                      orbState="analyzing"
                      pulseKey={orbPulseKey}
                      reducedMotion={prefersReducedMotion}
                    />
                    <div className="space-y-1.5 max-w-sm">
                      <p className="font-display text-sm font-semibold text-[var(--ps-ink)]">
                        Spinning up {trackCount} tracks…
                      </p>
                      <div className="h-5 flex items-center justify-center overflow-hidden">
                        <AnimatePresence mode="wait">
                          <motion.p
                            key={analysisStageIndex}
                            initial={
                              prefersReducedMotion
                                ? { opacity: 1 }
                                : { opacity: 0, y: 6 }
                            }
                            animate={{ opacity: 1, y: 0 }}
                            exit={
                              prefersReducedMotion
                                ? { opacity: 0 }
                                : { opacity: 0, y: -6 }
                            }
                            transition={{
                              duration: prefersReducedMotion ? 0 : 0.22,
                            }}
                            className="text-xs font-medium text-[var(--ps-accent)]"
                          >
                            {ANALYSIS_STAGES[analysisStageIndex]}
                          </motion.p>
                        </AnimatePresence>
                      </div>
                      <p className="text-[11px] text-[var(--ps-muted)]">
                        {effectiveMood} · {effectiveFlavor}
                      </p>
                    </div>
                  </motion.div>
                ) : step === 1 ? (
                  <motion.div
                    key="round-1"
                    initial={stepVariants.initial}
                    animate={stepVariants.animate}
                    exit={stepVariants.exit}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
                    className="space-y-3.5"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <p className="font-display text-base font-semibold text-[var(--ps-ink)]">
                          Drop 3 anthems you never skip
                        </p>
                        <p className="text-xs text-[var(--ps-muted)]">
                          All 3 stay in your mix—and shape every track around them.
                        </p>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-[var(--ps-muted)]">
                        {selectedFavorites.length}/3 slots
                      </span>
                    </div>

                    {/* Search Bar */}
                    <div ref={favSearchBoxRef} className="relative">
                      <div className="flex items-center gap-2">
                        <div className="relative flex-1 min-w-0">
                          <Search
                            className="w-3.5 h-3.5 text-[var(--ps-muted)]/70 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                            aria-hidden="true"
                          />
                          <input
                            type="text"
                            value={favSearchQuery}
                            onChange={(e) => setFavSearchQuery(e.target.value)}
                            onFocus={() => {
                              if (favSearchResults.length > 0) {
                                setFavDropdownOpen(true);
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                if (favSearchResults.length > 0) {
                                  handleSelectSearchTrack(favSearchResults[0]);
                                } else {
                                  handleManualAddFavorite();
                                }
                              } else if (e.key === "Escape") {
                                setFavDropdownOpen(false);
                              }
                            }}
                            placeholder="Search song or artist (e.g. Dua Lipa, Lola Young, Espresso)..."
                            aria-label="Search for favorite songs"
                            className="w-full rounded-2xl liquid-glass-subtle pl-8 pr-3 py-2.5 text-xs text-[var(--ps-ink)] placeholder:text-[var(--ps-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                          />
                        </div>
                        {favSearchQuery.trim() && (
                          <button
                            type="button"
                            onClick={handleManualAddFavorite}
                            className="inline-flex items-center gap-1 px-4 py-2.5 rounded-full bg-[var(--ps-accent)] text-[var(--ps-accent-ink)] text-xs font-semibold whitespace-nowrap shrink-0"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Add</span>
                          </button>
                        )}
                      </div>

                      {favDropdownOpen &&
                        (isSearchingFavs || favSearchResults.length > 0) && (
                          <div
                            role="listbox"
                            aria-label="Song search suggestions"
                            className="absolute left-0 right-0 z-30 mt-1.5 rounded-2xl liquid-glass-surface shadow-xl max-h-56 overflow-y-auto studio-scroll divide-y divide-[var(--ps-border)]"
                          >
                            {isSearchingFavs && favSearchResults.length === 0 ? (
                              <p className="px-3.5 py-2.5 text-xs text-[var(--ps-muted)]">
                                Searching catalog…
                              </p>
                            ) : (
                              favSearchResults.map((track) => {
                                const key = `${track.title.toLowerCase()}::${track.artist.toLowerCase()}`;
                                const already = selectedFavorites.some(
                                  (f) => f.key === key,
                                );
                                return (
                                  <button
                                    key={track.id}
                                    type="button"
                                    role="option"
                                    aria-selected={already}
                                    onClick={() => handleSelectSearchTrack(track)}
                                    className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left hover:bg-black/[0.03] transition-colors"
                                  >
                                    <div className="w-8 h-8 rounded-xl overflow-hidden liquid-glass-subtle shrink-0 flex items-center justify-center">
                                      {track.art ? (
                                        <img
                                          src={track.art}
                                          alt=""
                                          referrerPolicy="no-referrer"
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <Disc3
                                          className="w-4 h-4 text-[var(--ps-muted)]"
                                          aria-hidden="true"
                                        />
                                      )}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <p className="text-xs font-semibold text-[var(--ps-ink)] truncate">
                                        {track.title}
                                      </p>
                                      <p className="text-[11px] text-[var(--ps-muted)] truncate">
                                        {track.artist}
                                        {track.year ? ` · ${track.year}` : ""}
                                      </p>
                                    </div>
                                    <span className="text-[11px] font-semibold text-[var(--ps-ink)] shrink-0">
                                      {already ? "Locked" : "+ Slot"}
                                    </span>
                                  </button>
                                );
                              })
                            )}
                          </div>
                        )}
                    </div>

                    {/* 3 Tactile Pastel Bento Anthem Slots */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {[0, 1, 2].map((slotIdx) => {
                        const fav = selectedFavorites[slotIdx];
                        const slotBentoClass =
                          slotIdx === 0
                            ? "bento-amber"
                            : slotIdx === 1
                              ? "bento-sky"
                              : "bento-mint";
                        if (!fav) {
                          return (
                            <div
                              key={`empty-${slotIdx}`}
                              className="flex items-center gap-2.5 rounded-2xl border border-dashed border-[var(--ps-border)] liquid-glass-subtle px-3 py-2.5 text-[var(--ps-muted)]"
                            >
                              <span className="w-6 h-6 rounded-full liquid-glass-control flex items-center justify-center text-[11px] font-mono tabular-nums shrink-0">
                                {slotIdx + 1}
                              </span>
                              <span className="text-[11px]">Empty anthem slot</span>
                            </div>
                          );
                        }
                        return (
                          <motion.div
                            key={fav.key}
                            initial={
                              prefersReducedMotion
                                ? false
                                : { opacity: 0, scale: 0.94 }
                            }
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ duration: 0.18 }}
                            className={`flex items-center gap-2 rounded-2xl ${slotBentoClass} px-2.5 py-2 min-w-0`}
                          >
                            <div className="w-7 h-7 rounded-xl overflow-hidden bg-white/50 shrink-0 flex items-center justify-center">
                              {fav.art ? (
                                <img
                                  src={fav.art}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Disc3
                                  className="w-3.5 h-3.5 opacity-80"
                                  aria-hidden="true"
                                />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-[11px] font-semibold truncate">
                                {fav.title}
                              </p>
                              <p className="text-[10px] opacity-75 truncate">
                                {fav.artist}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveFavorite(fav.key)}
                              aria-label={`Remove ${fav.title}`}
                              className="w-6 h-6 rounded-full bg-white/45 hover:bg-white/75 flex items-center justify-center text-[#111318] shrink-0 transition-colors"
                            >
                              <X className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </motion.div>
                        );
                      })}
                    </div>

                    {/* Quick Draft Deck */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[var(--ps-muted)]">
                          Quick draft deck
                        </span>
                        <div className="flex items-center gap-3">
                          {rundownSeeds.length > 0 && (
                            <button
                              type="button"
                              onClick={handleImportFromRundown}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ps-ink)] hover:underline whitespace-nowrap shrink-0"
                            >
                              <ListPlus className="w-3 h-3" aria-hidden="true" />
                              <span>Pull from rundown</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              triggerOrbReact();
                              setQuickSetIndex((prev) => prev + 1);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] transition-colors whitespace-nowrap shrink-0"
                          >
                            <Shuffle className="w-3 h-3" aria-hidden="true" />
                            <span>Shuffle deck</span>
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {quickSuggestions.map((chip) => {
                          const chipKey = `${chip.title.toLowerCase()}::${chip.artist.toLowerCase()}`;
                          const isPicked = selectedFavorites.some(
                            (item) =>
                              item.key === chipKey ||
                              item.query.toLowerCase() ===
                                chip.query.toLowerCase(),
                          );
                          return (
                            <button
                              key={chip.query}
                              type="button"
                              onClick={() => handleToggleQuickChip(chip)}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                                isPicked
                                  ? "bg-[var(--ps-accent)] text-[var(--ps-accent-ink)]"
                                  : "liquid-glass-control text-[var(--ps-ink)]"
                              }`}
                            >
                              {isPicked && (
                                <Check className="w-3 h-3" aria-hidden="true" />
                              )}
                              <span>
                                {chip.artist} — {chip.title}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          triggerOrbReact(0);
                          setSelectedFavorites([]);
                          advanceToRound(2, 0);
                        }}
                        className="text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] transition-colors whitespace-nowrap shrink-0"
                      >
                        Skip songs
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerOrbReact(1);
                          advanceToRound(2, 0);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                      >
                        <span>
                          {selectedFavorites.length === 3
                            ? "Lock 3 & Play"
                            : selectedFavorites.length > 0
                              ? `Continue (${selectedFavorites.length})`
                              : "Next Round"}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </motion.div>
                ) : step === 2 ? (
                  <motion.div
                    key="round-2"
                    initial={stepVariants.initial}
                    animate={stepVariants.animate}
                    exit={stepVariants.exit}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
                    className="space-y-3"
                  >
                    <div>
                      <p className="font-display text-base font-semibold text-[var(--ps-ink)]">
                        Where are we spinning this right now?
                      </p>
                      <p className="text-xs text-[var(--ps-muted)]">
                        Tap a scene card to jump ahead—or write your own moment below.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {SCENE_CARDS.map((card) => {
                        const Icon = card.icon;
                        const active =
                          !customMood.trim() && selectedMood === card.id;
                        return (
                          <button
                            key={card.id}
                            type="button"
                            onClick={() => {
                              triggerOrbReact(1);
                              setSelectedMood(card.id);
                              setCustomMood("");
                              advanceToRound(3, 250);
                            }}
                            className={`text-left px-3.5 py-3 rounded-2xl border transition-all active:scale-[0.98] ${
                              active
                                ? "bg-[var(--ps-accent)] border-[var(--ps-accent)] text-[var(--ps-accent-ink)] shadow-sm"
                                : "liquid-glass-control border-[var(--ps-border)] text-[var(--ps-ink)]"
                            }`}
                          >
                            <div className="flex items-center gap-1.5 text-xs font-semibold leading-tight">
                              <Icon
                                className="w-3.5 h-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">{card.title}</span>
                            </div>
                            <div
                              className={`text-[11px] mt-1 leading-tight ${
                                active
                                  ? "text-[var(--ps-accent-ink)]/85"
                                  : "text-[var(--ps-muted)]"
                              }`}
                            >
                              {card.prompt}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={customMood}
                        onChange={(e) => setCustomMood(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && customMood.trim()) {
                            e.preventDefault();
                            triggerOrbReact(1);
                            advanceToRound(3, 0);
                          }
                        }}
                        placeholder="Or write a custom scene (e.g. nail salon, rooftop pregame, rainy coffee)..."
                        aria-label="Custom mood or scene"
                        className="flex-1 min-w-0 rounded-2xl liquid-glass-subtle px-3.5 py-2.5 text-xs text-[var(--ps-ink)] placeholder:text-[var(--ps-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                      />
                      {customMood.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerOrbReact(1);
                            advanceToRound(3, 0);
                          }}
                          className="inline-flex items-center gap-1 px-4 py-2.5 rounded-full bg-[var(--ps-accent)] text-[var(--ps-accent-ink)] text-xs font-semibold whitespace-nowrap shrink-0"
                        >
                          <span>Go</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          clearPendingAdvance();
                          vinylSfx.playSoftSwitch();
                          setStep(1);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Back</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerOrbReact(1);
                          advanceToRound(3, 0);
                        }}
                        className="text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] transition-colors whitespace-nowrap shrink-0"
                      >
                        Next round →
                      </button>
                    </div>
                  </motion.div>
                ) : step === 3 ? (
                  <motion.div
                    key="round-3"
                    initial={stepVariants.initial}
                    animate={stepVariants.animate}
                    exit={stepVariants.exit}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
                    className="space-y-3"
                  >
                    <div>
                      <p className="font-display text-base font-semibold text-[var(--ps-ink)]">
                        This or that: how fast should the room move?
                      </p>
                      <p className="text-xs text-[var(--ps-muted)]">
                        Tap a pace card to lock your energy and move on.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {TEMPO_CARDS.map((option) => {
                        const active = tempoEnergy === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            onClick={() => {
                              triggerOrbReact(2);
                              setTempoEnergy(option.id);
                              advanceToRound(4, 250);
                            }}
                            className={`text-left px-3.5 py-3 rounded-2xl border transition-all active:scale-[0.98] ${
                              active
                                ? "bg-[var(--ps-accent)] border-[var(--ps-accent)] text-[var(--ps-accent-ink)] shadow-sm"
                                : "liquid-glass-control border-[var(--ps-border)] text-[var(--ps-ink)]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold leading-tight truncate">
                                {option.title}
                              </span>
                              <span
                                className="flex items-end gap-0.5 h-3 shrink-0"
                                aria-hidden="true"
                              >
                                {[1, 2, 3, 4].map((lvl) => (
                                  <span
                                    key={lvl}
                                    style={{ height: `${lvl * 25}%` }}
                                    className={`w-1 rounded-sm ${
                                      lvl <= option.bars
                                        ? active
                                          ? "bg-[var(--ps-accent-ink)]"
                                          : "bg-[var(--ps-accent)]"
                                        : active
                                          ? "bg-[var(--ps-accent-ink)]/30"
                                          : "bg-[var(--ps-border)]"
                                    }`}
                                  />
                                ))}
                              </span>
                            </div>
                            <div
                              className={`text-[11px] mt-1 leading-tight ${
                                active
                                  ? "text-[var(--ps-accent-ink)]/85"
                                  : "text-[var(--ps-muted)]"
                              }`}
                            >
                              {option.hint}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          clearPendingAdvance();
                          vinylSfx.playSoftSwitch();
                          setStep(2);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Back</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerOrbReact(2);
                          advanceToRound(4, 0);
                        }}
                        className="text-xs font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] transition-colors whitespace-nowrap shrink-0"
                      >
                        Next round →
                      </button>
                    </div>
                  </motion.div>
                ) : step === 4 ? (
                  <motion.div
                    key="round-4"
                    initial={stepVariants.initial}
                    animate={stepVariants.animate}
                    exit={stepVariants.exit}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
                    className="space-y-3"
                  >
                    <div>
                      <p className="font-display text-base font-semibold text-[var(--ps-ink)]">
                        How wild should the Orb get?
                      </p>
                      <p className="text-xs text-[var(--ps-muted)]">
                        Pick a crate direction and decide how many new artists to sneak in.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {STYLE_CARDS.map((option) => {
                        const active =
                          !customFlavor.trim() && selectedFlavor === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            onClick={() => {
                              triggerOrbReact(3);
                              setSelectedFlavor(option.id);
                              setCustomFlavor("");
                            }}
                            className={`text-left px-3.5 py-3 rounded-2xl border transition-all active:scale-[0.98] ${
                              active
                                ? "bg-[var(--ps-accent)] border-[var(--ps-accent)] text-[var(--ps-accent-ink)] shadow-sm"
                                : "liquid-glass-control border-[var(--ps-border)] text-[var(--ps-ink)]"
                            }`}
                          >
                            <div className="text-xs font-semibold leading-tight">
                              {option.title}
                            </div>
                            <div
                              className={`text-[11px] mt-0.5 leading-tight ${
                                active
                                  ? "text-[var(--ps-accent-ink)]/85"
                                  : "text-[var(--ps-muted)]"
                              }`}
                            >
                              {option.hint}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Artist Wildcard Capsule Switch */}
                    <div className="space-y-1.5">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--ps-muted)]">
                        <Compass className="w-3 h-3" aria-hidden="true" />
                        <span>Artist wildcard</span>
                      </span>
                      <div className="grid grid-cols-3 gap-1 p-1 rounded-full obsidian-dock">
                        {DISCOVERY_OPTIONS.map((opt) => {
                          const active = artistDiscovery === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                triggerOrbReact(3);
                                setArtistDiscovery(opt.id);
                              }}
                              aria-pressed={active}
                              className={`px-2.5 py-1.5 rounded-full text-[11px] font-semibold transition-colors truncate ${
                                active
                                  ? "bg-white text-[#111318] shadow-sm"
                                  : "text-white/75 hover:text-white"
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <input
                      type="text"
                      value={customFlavor}
                      onChange={(e) => setCustomFlavor(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          triggerOrbReact(3);
                          advanceToRound(5, 0);
                        }
                      }}
                      placeholder="Or name a specific sound/era (e.g. UK alt-pop, 90s neo-soul)..."
                      aria-label="Custom sound or era"
                      className="w-full rounded-2xl liquid-glass-subtle px-3.5 py-2.5 text-xs text-[var(--ps-ink)] placeholder:text-[var(--ps-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ps-accent)]"
                    />

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          clearPendingAdvance();
                          vinylSfx.playSoftSwitch();
                          setStep(3);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Back</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerOrbReact(3);
                          advanceToRound(5, 0);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                      >
                        <span>Final Round</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </motion.div>
                ) : step === 5 ? (
                  <motion.div
                    key="round-5"
                    initial={stepVariants.initial}
                    animate={stepVariants.animate}
                    exit={stepVariants.exit}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
                    className="space-y-3"
                  >
                    <div>
                      <p className="font-display text-base font-semibold text-[var(--ps-ink)]">
                        Final round: how long is this show?
                      </p>
                      <p className="text-xs text-[var(--ps-muted)]">
                        Pick your set length—your 3 picks are guaranteed inside.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {SET_SIZE_CARDS.map((card) => {
                        const active = trackCount === card.count;
                        return (
                          <button
                            key={card.count}
                            type="button"
                            onClick={() => {
                              triggerOrbReact(4);
                              setTrackCount(card.count);
                            }}
                            className={`text-left px-3.5 py-3 rounded-2xl border transition-all active:scale-[0.98] ${
                              active
                                ? "bg-[var(--ps-accent)] border-[var(--ps-accent)] text-[var(--ps-accent-ink)] shadow-sm"
                                : "liquid-glass-control border-[var(--ps-border)] text-[var(--ps-ink)]"
                            }`}
                          >
                            <div className="text-xs font-semibold font-mono tabular-nums leading-tight">
                              {card.label}
                            </div>
                            <div
                              className={`text-[11px] mt-0.5 leading-tight ${
                                active
                                  ? "text-[var(--ps-accent-ink)]/85"
                                  : "text-[var(--ps-muted)]"
                              }`}
                            >
                              {card.hint}
                            </div>
                          </button>
                        );
                      })}

                      <div className="flex items-center justify-between rounded-2xl liquid-glass-subtle px-2.5 py-2">
                        <button
                          type="button"
                          onClick={() => handleAdjustCount(-1)}
                          disabled={trackCount <= 3}
                          aria-label="Decrease track count"
                          className="w-7 h-7 rounded-full liquid-glass-control text-xs font-semibold text-[var(--ps-ink)] disabled:opacity-40"
                        >
                          -
                        </button>
                        <div className="text-center">
                          <div className="text-xs font-mono font-semibold tabular-nums text-[var(--ps-ink)]">
                            {trackCount}
                          </div>
                          <div className="text-[10px] text-[var(--ps-muted)]">
                            Custom
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAdjustCount(1)}
                          disabled={trackCount >= 25}
                          aria-label="Increase track count"
                          className="w-7 h-7 rounded-full liquid-glass-control text-xs font-semibold text-[var(--ps-ink)] disabled:opacity-40"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    {/* Optional collapsed DNA rule tuning */}
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          vinylSfx.playSoftSwitch();
                          setShowTuning((prev) => !prev);
                        }}
                        className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--ps-muted)] hover:text-[var(--ps-ink)] transition-colors"
                      >
                        <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                        <span>
                          {showTuning
                            ? "Hide matching weights"
                            : "Tune matching weights (Age · Artist · Genre · Tempo · Sound)"}
                        </span>
                      </button>

                      {showTuning && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          {PILLAR_OPTIONS.map((pillar) => {
                            const active = matchPillars.includes(pillar.id);
                            return (
                              <button
                                key={pillar.id}
                                type="button"
                                onClick={() => handleTogglePillar(pillar.id)}
                                aria-pressed={active}
                                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                                  active
                                    ? "bg-[var(--ps-accent)] text-[var(--ps-accent-ink)]"
                                    : "liquid-glass-control text-[var(--ps-muted)]"
                                }`}
                              >
                                {active && (
                                  <Check className="w-3 h-3" aria-hidden="true" />
                                )}
                                <span>{pillar.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {error && (
                      <div
                        role="alert"
                        className="rounded-2xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-[var(--ps-ink)]"
                      >
                        {error}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          clearPendingAdvance();
                          vinylSfx.playSoftSwitch();
                          setError(null);
                          setStep(4);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Back</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => runCurate(false)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] text-xs font-semibold shadow-sm transition-colors whitespace-nowrap shrink-0"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                        <span>Build Mix</span>
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="results"
                    initial={stepVariants.initial}
                    animate={stepVariants.animate}
                    exit={stepVariants.exit}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.22 }}
                    className="space-y-3"
                  >
                    <div>
                      <p className="font-display text-base font-semibold text-[var(--ps-ink)]">
                        {curatedTitle}
                      </p>
                      <p className="text-xs text-[var(--ps-muted)]">
                        {curatedNote}
                      </p>
                      {curatedDna && (
                        <p className="mt-1.5 text-[11px] text-[var(--ps-muted)] leading-relaxed">
                          <span className="font-medium text-[var(--ps-ink)]">
                            Era:
                          </span>{" "}
                          {curatedDna.ageLabel}
                          {" · "}
                          <span className="font-medium text-[var(--ps-ink)]">
                            Artists:
                          </span>{" "}
                          {curatedDna.artistLabel}
                          {" · "}
                          <span className="font-medium text-[var(--ps-ink)]">
                            Genre:
                          </span>{" "}
                          {curatedDna.genreLabel}
                          {curatedDna.tempoLabel ? (
                            <>
                              {" · "}
                              <span className="font-medium text-[var(--ps-ink)]">
                                Tempo:
                              </span>{" "}
                              {curatedDna.tempoLabel}
                            </>
                          ) : null}
                          {" · "}
                          <span className="font-medium text-[var(--ps-ink)]">
                            Sound:
                          </span>{" "}
                          {curatedDna.soundLabel}
                        </p>
                      )}
                    </div>

                    <div className="max-h-56 overflow-y-auto studio-scroll rounded-2xl liquid-glass-subtle divide-y divide-[var(--ps-border)] px-3 py-1">
                      {curatedTracks.map((track, idx) => {
                        const artFailed = Boolean(failedArtIds[track.id]);
                        const isPickedAnchor = isTrackFavoriteMatch(track);
                        return (
                          <motion.div
                            key={track.id}
                            initial={
                              prefersReducedMotion
                                ? false
                                : { opacity: 0, x: -6 }
                            }
                            animate={{ opacity: 1, x: 0 }}
                            transition={{
                              duration: prefersReducedMotion ? 0 : 0.18,
                              delay: prefersReducedMotion
                                ? 0
                                : Math.min(idx * 0.03, 0.25),
                            }}
                            className="flex items-center gap-2.5 py-2.5"
                          >
                            <span className="w-5 text-[11px] font-mono tabular-nums text-[var(--ps-muted)] text-right shrink-0">
                              {idx + 1}
                            </span>
                            <div className="w-8 h-8 rounded-xl overflow-hidden liquid-glass-control shrink-0 flex items-center justify-center">
                              {track.art && !artFailed ? (
                                <img
                                  src={track.art}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  onError={() =>
                                    setFailedArtIds((prev) => ({
                                      ...prev,
                                      [track.id]: true,
                                    }))
                                  }
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Disc3
                                  className="w-4 h-4 text-[var(--ps-muted)]"
                                  aria-hidden="true"
                                />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-[var(--ps-ink)] truncate">
                                {track.title}
                              </p>
                              <p className="text-[11px] text-[var(--ps-muted)] truncate">
                                {track.artist}
                                {track.year ? ` · ${track.year}` : ""}
                                {track.genre ? ` · ${track.genre}` : ""}
                                {isPickedAnchor ? (
                                  <span className="text-[var(--ps-ink)] font-semibold">
                                    {" · Your pick"}
                                  </span>
                                ) : null}
                              </p>
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>

                    {error && (
                      <div
                        role="alert"
                        className="rounded-2xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-[var(--ps-ink)]"
                      >
                        {error}
                      </div>
                    )}

                    {appendedNotice && (
                      <p className="text-xs font-medium text-[var(--ps-ink)]">
                        Added {curatedTracks.length} tracks to your Show Rundown Sheet below.
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            vinylSfx.playSoftSwitch();
                            setStep(5);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                        >
                          <SlidersHorizontal
                            className="w-3.5 h-3.5"
                            aria-hidden="true"
                          />
                          <span>Adjust</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => runCurate(true)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-glass-control text-xs font-medium text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                        >
                          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Remix</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleAddToRundown}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full liquid-glass-control text-xs font-semibold text-[var(--ps-ink)] whitespace-nowrap shrink-0"
                        >
                          <ListPlus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Add to Rundown</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleUseTracks}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--ps-accent)] hover:bg-[var(--ps-accent-hover)] text-[var(--ps-accent-ink)] text-xs font-semibold shadow-sm transition-colors whitespace-nowrap shrink-0"
                        >
                          <Play
                            className="w-3.5 h-3.5 fill-current"
                            aria-hidden="true"
                          />
                          <span>Use These Tracks</span>
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
