import type { HostDuo, HostPersona, HostVoiceName } from "../types";

export type HostVoiceGender = "male" | "female";

export interface HostVoiceOption {
  value: HostVoiceName;
  gender: HostVoiceGender;
  label: string;
  description: string;
  browserPitch: number;
  browserRate: number;
  neuralVoices: Array<{ voice: string; lang: string }>;
  preferredKeywords: string[];
  excludedKeywords: string[];
}

export const HOST_VOICE_OPTIONS: HostVoiceOption[] = [
  {
    value: "Charon",
    gender: "male",
    label: "Andrew · Warm Studio (Male · US)",
    description: "Relaxed FM storyteller tone",
    browserPitch: 0.88,
    browserRate: 0.97,
    neuralVoices: [
      { voice: "en-US-AndrewMultilingualNeural", lang: "en-US" },
      { voice: "en-US-GuyNeural", lang: "en-US" },
      { voice: "en-US-EricNeural", lang: "en-US" },
    ],
    preferredKeywords: [
      "andrew",
      "brian",
      "daniel",
      "guy",
      "oliver",
      "ryan",
      "george",
      "david",
      "mark",
      "google uk english male",
      "male",
    ],
    excludedKeywords: [
      "aria",
      "jenny",
      "ava",
      "emma",
      "michelle",
      "samantha",
      "zira",
      "hazel",
      "susan",
      "sonia",
      "libby",
      "karen",
      "moira",
      "serena",
      "google us english",
      "google uk english female",
      "female",
    ],
  },
  {
    value: "Zephyr",
    gender: "female",
    label: "Ava · Bright & Natural (Female · US)",
    description: "Easygoing, upbeat studio banter",
    browserPitch: 1.07,
    browserRate: 1.0,
    neuralVoices: [
      { voice: "en-US-AvaMultilingualNeural", lang: "en-US" },
      { voice: "en-US-EmmaMultilingualNeural", lang: "en-US" },
      { voice: "en-US-AriaNeural", lang: "en-US" },
    ],
    preferredKeywords: [
      "emma",
      "aria",
      "jenny",
      "ava",
      "libby",
      "samantha",
      "hazel",
      "zira",
      "google uk english female",
      "google us english",
      "female",
    ],
    excludedKeywords: [
      "andrew",
      "brian",
      "daniel",
      "guy",
      "oliver",
      "ryan",
      "george",
      "david",
      "mark",
      "roger",
      "eric",
      "steffan",
      "christopher",
      "google uk english male",
      "male",
    ],
  },
  {
    value: "Puck",
    gender: "male",
    label: "Brian · Energetic & Playful (Male · US)",
    description: "Quick-witted, lively host energy",
    browserPitch: 0.98,
    browserRate: 1.03,
    neuralVoices: [
      { voice: "en-US-BrianMultilingualNeural", lang: "en-US" },
      { voice: "en-US-EricNeural", lang: "en-US" },
      { voice: "en-GB-RyanNeural", lang: "en-GB" },
    ],
    preferredKeywords: [
      "ryan",
      "steffan",
      "eric",
      "guy",
      "oliver",
      "mark",
      "daniel",
      "david",
      "google uk english male",
      "male",
    ],
    excludedKeywords: [
      "aria",
      "jenny",
      "ava",
      "emma",
      "michelle",
      "samantha",
      "zira",
      "hazel",
      "susan",
      "sonia",
      "libby",
      "karen",
      "moira",
      "serena",
      "google us english",
      "google uk english female",
      "female",
    ],
  },
  {
    value: "Kore",
    gender: "female",
    label: "Emma · Smooth & Expressive (Female · US)",
    description: "Velvet late-night radio warmth",
    browserPitch: 1.03,
    browserRate: 0.96,
    neuralVoices: [
      { voice: "en-US-EmmaMultilingualNeural", lang: "en-US" },
      { voice: "en-US-AvaMultilingualNeural", lang: "en-US" },
      { voice: "en-US-MichelleNeural", lang: "en-US" },
    ],
    preferredKeywords: [
      "ava",
      "michelle",
      "serena",
      "moira",
      "sonia",
      "samantha",
      "karen",
      "aria",
      "jenny",
      "zira",
      "hazel",
      "google uk english female",
      "google us english",
      "female",
    ],
    excludedKeywords: [
      "andrew",
      "brian",
      "daniel",
      "guy",
      "oliver",
      "ryan",
      "george",
      "david",
      "mark",
      "roger",
      "eric",
      "steffan",
      "christopher",
      "google uk english male",
      "male",
    ],
  },
  {
    value: "Fenrir",
    gender: "male",
    label: "Guy · Rich Baritone (Male · US)",
    description: "Grounded, vinyl-historian cadence",
    browserPitch: 0.83,
    browserRate: 0.94,
    neuralVoices: [
      { voice: "en-US-GuyNeural", lang: "en-US" },
      { voice: "en-US-RogerNeural", lang: "en-US" },
      { voice: "en-US-AndrewMultilingualNeural", lang: "en-US" },
    ],
    preferredKeywords: [
      "roger",
      "brian",
      "george",
      "eric",
      "daniel",
      "andrew",
      "david",
      "oliver",
      "google uk english male",
      "male",
    ],
    excludedKeywords: [
      "aria",
      "jenny",
      "ava",
      "emma",
      "michelle",
      "samantha",
      "zira",
      "hazel",
      "susan",
      "sonia",
      "libby",
      "karen",
      "moira",
      "serena",
      "google us english",
      "google uk english female",
      "female",
    ],
  },
  {
    value: "Aria",
    gender: "female",
    label: "Aria · Crisp & Witty (Female · US)",
    description: "Dynamic, expressive studio spark",
    browserPitch: 1.06,
    browserRate: 1.01,
    neuralVoices: [
      { voice: "en-US-AriaNeural", lang: "en-US" },
      { voice: "en-US-AvaMultilingualNeural", lang: "en-US" },
      { voice: "en-US-JennyNeural", lang: "en-US" },
    ],
    preferredKeywords: ["aria", "ava", "jenny", "emma", "female"],
    excludedKeywords: ["andrew", "brian", "guy", "ryan", "male"],
  },
  {
    value: "Jenny",
    gender: "female",
    label: "Jenny · Upbeat Morning Host (Female · US)",
    description: "Warm, sunny conversational flow",
    browserPitch: 1.08,
    browserRate: 1.02,
    neuralVoices: [
      { voice: "en-US-JennyNeural", lang: "en-US" },
      { voice: "en-US-MichelleNeural", lang: "en-US" },
      { voice: "en-US-AvaMultilingualNeural", lang: "en-US" },
    ],
    preferredKeywords: ["jenny", "michelle", "ava", "samantha", "female"],
    excludedKeywords: ["andrew", "brian", "guy", "ryan", "male"],
  },
  {
    value: "Steffan",
    gender: "male",
    label: "Steffan · Indie Night Host (Male · US)",
    description: "Smooth, modern late-night delivery",
    browserPitch: 0.92,
    browserRate: 0.98,
    neuralVoices: [
      { voice: "en-US-SteffanNeural", lang: "en-US" },
      { voice: "en-US-ChristopherNeural", lang: "en-US" },
      { voice: "en-US-AndrewMultilingualNeural", lang: "en-US" },
    ],
    preferredKeywords: ["steffan", "christopher", "eric", "andrew", "male"],
    excludedKeywords: ["aria", "jenny", "ava", "emma", "female"],
  },
  {
    value: "Sonia",
    gender: "female",
    label: "Sonia · Polished British FM (Female · UK)",
    description: "Crisp London booth sophistication",
    browserPitch: 1.04,
    browserRate: 0.99,
    neuralVoices: [
      { voice: "en-GB-SoniaNeural", lang: "en-GB" },
      { voice: "en-GB-LibbyNeural", lang: "en-GB" },
      { voice: "en-US-EmmaMultilingualNeural", lang: "en-US" },
    ],
    preferredKeywords: ["sonia", "libby", "google uk english female", "female"],
    excludedKeywords: ["ryan", "thomas", "george", "google uk english male", "male"],
  },
  {
    value: "Ryan",
    gender: "male",
    label: "Ryan · Charismatic British (Male · UK)",
    description: "Sharp UK music-nerd banter",
    browserPitch: 0.95,
    browserRate: 1.01,
    neuralVoices: [
      { voice: "en-GB-RyanNeural", lang: "en-GB" },
      { voice: "en-GB-ThomasNeural", lang: "en-GB" },
      { voice: "en-US-BrianMultilingualNeural", lang: "en-US" },
    ],
    preferredKeywords: ["ryan", "thomas", "daniel", "oliver", "google uk english male", "male"],
    excludedKeywords: ["sonia", "libby", "google uk english female", "female"],
  },
  {
    value: "Natasha",
    gender: "female",
    label: "Natasha · Sunny Australian (Female · AU)",
    description: "Breezy, candid coastal radio",
    browserPitch: 1.05,
    browserRate: 1.0,
    neuralVoices: [
      { voice: "en-AU-NatashaNeural", lang: "en-AU" },
      { voice: "en-CA-ClaraNeural", lang: "en-CA" },
      { voice: "en-US-AvaMultilingualNeural", lang: "en-US" },
    ],
    preferredKeywords: ["natasha", "karen", "clara", "female"],
    excludedKeywords: ["william", "liam", "andrew", "male"],
  },
  {
    value: "William",
    gender: "male",
    label: "William · Laid-back Aussie (Male · AU)",
    description: "Easygoing Melbourne crate digger",
    browserPitch: 0.9,
    browserRate: 0.98,
    neuralVoices: [
      { voice: "en-AU-WilliamNeural", lang: "en-AU" },
      { voice: "en-CA-LiamNeural", lang: "en-CA" },
      { voice: "en-US-AndrewMultilingualNeural", lang: "en-US" },
    ],
    preferredKeywords: ["william", "liam", "george", "daniel", "male"],
    excludedKeywords: ["natasha", "karen", "clara", "female"],
  },
];

export interface HostDuoPreset {
  id: string;
  title: string;
  tagline: string;
  hosts: HostDuo;
}

export const DEFAULT_HOST_DUO: HostDuo = [
  {
    name: "Alex",
    persona:
      "Sharp-eared studio geek and trivia hoarder who lights up over weird recording accidents, drum tones, and liner-note lore—prone to hilarious rabbit holes until Sam reels him back in.",
    voice: "Charon",
  },
  {
    name: "Sam",
    persona:
      "Quick-witted, deadpan-funny co-host with sharp cultural instincts, affectionate teasing, and vivid slice-of-life stories—keeps Alex grounded and breaks into easy laughs when a joke lands.",
    voice: "Zephyr",
  },
];

export const HOST_DUO_PRESETS: HostDuoPreset[] = [
  {
    id: "alex-sam",
    title: "Alex & Sam",
    tagline: "Studio nerds with sharp banter",
    hosts: DEFAULT_HOST_DUO,
  },
  {
    id: "maya-leo",
    title: "Maya & Leo",
    tagline: "Late-night crate diggers & storytellers",
    hosts: [
      {
        name: "Maya",
        persona:
          "Poetic, razor-smart midnight crate digger with an encyclopedic memory for soul samples, chord changes, and nocturnal stories—dry humor, warm laugh, zero patience for radio clichés.",
        voice: "Kore",
      },
      {
        name: "Leo",
        persona:
          "Velvet-voiced raconteur who collects obscure session folklore, tour-bus myths, and 2am diner memories—unhurried cadence, sly smirk, always finds the human thread between songs.",
        voice: "Steffan",
      },
    ],
  },
  {
    id: "zoe-kai",
    title: "Zoe & Kai",
    tagline: "Chaotic pop-culture besties",
    hosts: [
      {
        name: "Zoe",
        persona:
          "Unfiltered, whip-smart pop obsessive with hyper-specific observations, iconic lyric callouts, and infectious laughs—teases Kai mercilessly about his guilty-pleasure playlists.",
        voice: "Aria",
      },
      {
        name: "Kai",
        persona:
          "Fast-talking DJ and beat-head who spots clever samples, bizarre chart coincidences, and chaotic concert stories—fires back at Zoe with quick one-liners and shameless enthusiasm.",
        voice: "Puck",
      },
    ],
  },
  {
    id: "devon-priya",
    title: "Devon & Priya",
    tagline: "Dry-wit vinyl historians",
    hosts: [
      {
        name: "Devon",
        persona:
          "Dry-humored analog obsessive who knows which mic was taped to which stairwell in 1977—gruff warmth, sneaky deadpan punchlines, and genuine awe for studio craft.",
        voice: "Fenrir",
      },
      {
        name: "Priya",
        persona:
          "Brilliant cultural critic and storyteller who connects musical revolutions, artist rivalries, and turning points with effortless wit, sharp phrasing, and warm bursts of laughter.",
        voice: "Sonia",
      },
    ],
  },
  {
    id: "cleo-jude",
    title: "Cleo & Jude",
    tagline: "Story-first morning show comedy",
    hosts: [
      {
        name: "Cleo",
        persona:
          "Dramatic, hilariously candid storyteller who turns every song into a relatable life confession, laughs easily, and drops unexpectedly sharp cultural takes.",
        voice: "Jenny",
      },
      {
        name: "Jude",
        persona:
          "Deadpan sidekick with impeccable comedic timing, weird music-history fun facts, and playful skepticism—plays straight man to Cleo until he finally cracks up.",
        voice: "Ryan",
      },
    ],
  },
  {
    id: "nora-mateo",
    title: "Nora & Mateo",
    tagline: "Cosmopolitan grooves & tour tales",
    hosts: [
      {
        name: "Nora",
        persona:
          "World-traveling tastemaker who weaves vivid festival memories, backstage tales, and cross-genre connections with effortless warmth and a sly sense of humor.",
        voice: "Natasha",
      },
      {
        name: "Mateo",
        persona:
          "Curious rhythm hunter and percussion nerd who geeks out on basslines, unexpected collaborations, and rhythmic surprises, always bringing upbeat charm and easy laughs.",
        voice: "William",
      },
    ],
  },
];

const VALID_VOICES = new Set<HostVoiceName>([
  "Charon",
  "Zephyr",
  "Puck",
  "Kore",
  "Fenrir",
  "Aria",
  "Jenny",
  "Steffan",
  "Sonia",
  "Ryan",
  "Natasha",
  "William",
]);

function sanitizeSingleHost(
  candidate: Partial<HostPersona> | undefined,
  fallback: HostPersona,
): HostPersona {
  const rawName =
    typeof candidate?.name === "string"
      ? candidate.name.replace(/[\r\n:[\]*`]/g, " ").replace(/\s+/g, " ").trim()
      : "";
  const name = (rawName || fallback.name).slice(0, 24);

  const rawPersona =
    typeof candidate?.persona === "string"
      ? candidate.persona.replace(/[\r\n]/g, " ").replace(/\s+/g, " ").trim()
      : "";
  const persona = (rawPersona || fallback.persona).slice(0, 260);

  const voice = VALID_VOICES.has(candidate?.voice as HostVoiceName)
    ? (candidate?.voice as HostVoiceName)
    : fallback.voice;

  const rawSpeed =
    typeof candidate?.speed === "number" && Number.isFinite(candidate.speed)
      ? Math.max(0.85, Math.min(1.2, candidate.speed))
      : 1.0;
  const rawPitch =
    typeof candidate?.pitch === "number" && Number.isFinite(candidate.pitch)
      ? Math.max(0.85, Math.min(1.2, candidate.pitch))
      : 1.0;

  return {
    name,
    persona,
    voice,
    speed: Number(rawSpeed.toFixed(2)),
    pitch: Number(rawPitch.toFixed(2)),
  };
}

export function sanitizeHostDuo(raw: unknown): HostDuo {
  const arr = Array.isArray(raw) ? raw : [];
  const hostA = sanitizeSingleHost(
    arr[0] as Partial<HostPersona> | undefined,
    DEFAULT_HOST_DUO[0],
  );
  const hostB = sanitizeSingleHost(
    arr[1] as Partial<HostPersona> | undefined,
    DEFAULT_HOST_DUO[1],
  );

  // Keep both speaker names distinct so multi-speaker TTS & dialogue turns never collide
  if (hostA.name.toLowerCase() === hostB.name.toLowerCase()) {
    hostB.name = `${hostB.name.slice(0, 21)} 2`;
  }

  return [hostA, hostB];
}

export function getVoiceOption(voice: HostVoiceName): HostVoiceOption {
  return (
    HOST_VOICE_OPTIONS.find((opt) => opt.value === voice) ??
    HOST_VOICE_OPTIONS[0]
  );
}

const MALE_VOICE_NAMES = [
  "andrew",
  "brian",
  "daniel",
  "guy",
  "oliver",
  "ryan",
  "george",
  "david",
  "mark",
  "roger",
  "eric",
  "steffan",
  "christopher",
  "arthur",
  "thomas",
  "liam",
  "richard",
  "james",
  "google uk english male",
];

const FEMALE_VOICE_NAMES = [
  "ava",
  "emma",
  "aria",
  "jenny",
  "michelle",
  "samantha",
  "zira",
  "hazel",
  "susan",
  "sonia",
  "libby",
  "karen",
  "moira",
  "serena",
  "victoria",
  "kathy",
  "clara",
  "natasha",
  "tessa",
  "fiona",
  "google us english",
  "google uk english female",
];

const ROBOTIC_VOICE_NAMES = [
  "espeak",
  "festival",
  "mbrola",
  "fred",
  "albert",
  "bad news",
  "bahh",
  "bells",
  "boing",
  "bubbles",
  "cellos",
  "deranged",
  "good news",
  "hysterical",
  "junior",
  "kathy",
  "organ",
  "princess",
  "ralph",
  "trinoids",
  "whisper",
  "zarvox",
];

export function detectBrowserVoiceGender(
  voice: Pick<SpeechSynthesisVoice, "name">,
): HostVoiceGender | "unknown" {
  const lower = voice.name.toLowerCase();
  if (/\bfemale\b/.test(lower)) return "female";
  if (/\bmale\b/.test(lower)) return "male";
  if (FEMALE_VOICE_NAMES.some((kw) => lower.includes(kw))) return "female";
  if (MALE_VOICE_NAMES.some((kw) => lower.includes(kw))) return "male";
  return "unknown";
}

export function scoreBrowserVoiceNaturalness(
  voice: Pick<SpeechSynthesisVoice, "name" | "lang" | "localService">,
): number {
  const name = voice.name.toLowerCase();
  const lang = voice.lang.toLowerCase();
  let score = 0;

  if (lang.startsWith("en-us")) score += 8;
  else if (lang.startsWith("en-gb")) score += 6;
  else if (lang.startsWith("en")) score += 4;

  const naturalBoosts = [
    "natural",
    "neural",
    "online",
    "multilingual",
    "enhanced",
    "premium",
    "google",
    "andrew",
    "ava",
    "brian",
    "emma",
    "aria",
    "jenny",
    "guy",
    "ryan",
    "sonia",
    "samantha",
    "daniel",
    "karen",
    "moira",
    "serena",
    "oliver",
  ];
  for (const kw of naturalBoosts) {
    if (name.includes(kw)) score += 32;
  }

  for (const kw of ROBOTIC_VOICE_NAMES) {
    if (name.includes(kw)) score -= 140;
  }

  if (!voice.localService) score += 14;
  return score;
}

export function scoreBrowserVoiceForHost(
  voice: SpeechSynthesisVoice,
  host: HostPersona,
): number {
  const option = getVoiceOption(host.voice);
  const name = voice.name.toLowerCase();
  let score = scoreBrowserVoiceNaturalness(voice);

  const detectedGender = detectBrowserVoiceGender(voice);
  if (detectedGender === option.gender) {
    score += 180;
  } else if (detectedGender !== "unknown") {
    score -= 220;
  }

  for (const kw of option.preferredKeywords) {
    if (name.includes(kw)) score += 26;
  }
  for (const kw of option.excludedKeywords) {
    if (name.includes(kw)) score -= 110;
  }
  return score;
}

export function pickBrowserSpeechVoice(
  voices: SpeechSynthesisVoice[],
  host: HostPersona,
  avoidVoiceURI?: string,
): SpeechSynthesisVoice | null {
  const english = voices.filter((v) => v.lang.toLowerCase().startsWith("en"));
  if (english.length === 0) return null;

  const sorted = [...english].sort(
    (a, b) => scoreBrowserVoiceForHost(b, host) - scoreBrowserVoiceForHost(a, host),
  );
  if (avoidVoiceURI) {
    const distinct = sorted.find((v) => v.voiceURI !== avoidVoiceURI);
    if (distinct) return distinct;
  }
  return sorted[0] ?? null;
}

export function pickBrowserSpeechDuo(
  voices: SpeechSynthesisVoice[],
  hosts: HostDuo,
): {
  voiceA: SpeechSynthesisVoice | null;
  voiceB: SpeechSynthesisVoice | null;
  singleVoice: boolean;
  hasEnglishVoice: boolean;
} {
  const english = voices.filter((v) => v.lang.toLowerCase().startsWith("en"));
  if (english.length === 0) {
    return {
      voiceA: null,
      voiceB: null,
      singleVoice: true,
      hasEnglishVoice: false,
    };
  }

  const voiceA = pickBrowserSpeechVoice(english, hosts[0]);
  const voiceB =
    pickBrowserSpeechVoice(english, hosts[1], voiceA?.voiceURI) ?? voiceA;

  return {
    voiceA,
    voiceB,
    singleVoice: !voiceA || voiceA.voiceURI === voiceB?.voiceURI,
    hasEnglishVoice: true,
  };
}

export function computeBrowserSpeechProsody(
  host: HostPersona,
  chosenVoice: SpeechSynthesisVoice | null,
  singleVoice: boolean,
  slot: "A" | "B",
): { rate: number; pitch: number } {
  const option = getVoiceOption(host.voice);
  const hostSpeed = host.speed ?? 1.0;
  const hostPitch = host.pitch ?? 1.0;

  const baseRate = singleVoice
    ? slot === "A"
      ? 0.96
      : 1.03
    : Math.max(0.92, Math.min(1.06, option.browserRate));
  const rate = Number(
    Math.max(0.8, Math.min(1.3, baseRate * hostSpeed)).toFixed(2),
  );

  const detectedGender = chosenVoice
    ? detectBrowserVoiceGender(chosenVoice)
    : "unknown";
  let basePitch: number;
  if (singleVoice) {
    basePitch = option.gender === "male" ? 0.82 : 1.16;
  } else if (
    detectedGender !== "unknown" &&
    detectedGender !== option.gender
  ) {
    basePitch = option.gender === "male" ? 0.8 : 1.18;
  } else {
    basePitch = option.browserPitch;
  }

  const pitch = Number(
    Math.max(0.72, Math.min(1.38, basePitch * hostPitch)).toFixed(2),
  );

  return { rate, pitch };
}
