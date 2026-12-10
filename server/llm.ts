import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { sanitizeHostDuo } from "../src/lib/hosts.ts";
import type {
  BanterLength,
  BanterTurn,
  BreakKind,
  BreakSource,
  HostDuo,
  HostFormat,
  HostPersona,
  Track,
} from "../src/types.ts";

let cachedAi: GoogleGenAI | null = null;
let cachedAiKey: string | undefined;

function getAi(): GoogleGenAI {
  const key = process.env.GEMINI_API_KEY;
  if (!cachedAi || cachedAiKey !== key) {
    cachedAiKey = key;
    cachedAi = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedAi;
}

let googleSearchBlockedUntil = 0;

interface PromptContext {
  hostFormat: HostFormat;
  banterLength: BanterLength;
  stationName: string;
  stationFrequency?: string;
  stationTagline?: string;
  customVibe?: string;
}

function buildWordBudget(mode: "standard" | "intro" | "outro" | "deep", length: BanterLength, isSolo: boolean): {
  turnsLabel: string;
  wordsLabel: string;
} {
  if (length === "short") {
    return {
      turnsLabel: isSolo ? "2 brisk spoken lines" : "2 alternating turns",
      wordsLabel: "24 and 38 words (a quick punchy drop-in)",
    };
  }
  if (length === "deep" || mode === "deep") {
    return {
      turnsLabel: isSolo ? "3 to 4 rich spoken lines" : "4 to 5 alternating turns",
      wordsLabel: "68 and 95 words",
    };
  }
  return {
    turnsLabel: isSolo ? "3 natural spoken lines" : "4 alternating turns",
    wordsLabel: mode === "intro" ? "48 and 68 words" : "45 and 65 words",
  };
}

function buildSystemPrompt(
  mode: "standard" | "intro" | "outro" | "deep",
  hostA: HostPersona,
  hostB: HostPersona,
  ctx: PromptContext,
): string {
  const isSolo = ctx.hostFormat === "solo";
  const stationLabel = ctx.stationName || "POP Studio";
  const freqSuffix = ctx.stationFrequency ? ` (${ctx.stationFrequency})` : "";
  const taglineLine = ctx.stationTagline
    ? `Station vibe/tagline: ${ctx.stationTagline}.`
    : "";
  const customDirection = ctx.customVibe
    ? `\nListener custom direction: ${ctx.customVibe}`
    : "";

  const roster = isSolo
    ? `- ${hostA.name} (Solo DJ): ${hostA.persona}`
    : `- ${hostA.name}: ${hostA.persona}\n- ${hostB.name}: ${hostB.persona}`;

  const speakerEnum = isSolo
    ? `"${hostA.name}"`
    : `"${hostA.name}" | "${hostB.name}"`;
  const { turnsLabel, wordsLabel } = buildWordBudget(mode, ctx.banterLength, isSolo);
  const hostModeDesc = isSolo
    ? `a solo DJ on ${stationLabel}${freqSuffix}`
    : `two warm, unscripted-sounding radio co-hosts on ${stationLabel}${freqSuffix}`;

  if (mode === "intro") {
    return `You are writing the live opening Show Intro for ${stationLabel}${freqSuffix} featuring ${hostModeDesc}:
${roster}
${taglineLine}${customDirection}

Voice & Style Rules:
1. Write ${turnsLabel}${isSolo ? ` by ${hostA.name}` : ` between ${hostA.name} and ${hostB.name}`}. Stay true to the host personality and vibe.
2. Total length MUST be between ${wordsLabel}.
3. Welcome listeners to ${stationLabel}${freqSuffix}, hint at the vibe of the show, and smoothly introduce the opening record.
4. Sound genuinely human when read aloud: use clean natural contractions ("we're", "it's", "let's", "you're"), conversational phrasing, commas, and varied pacing. Never write "Let is" or sound like a stiff announcer.
5. Write clean spoken dialogue ONLY. Never include stage directions, brackets like [laughs], asterisks, markdown, or emojis.
6. Output ONLY a JSON array of objects with shape {"host": ${speakerEnum}, "text": "..."}.`;
  }

  if (mode === "outro") {
    return `You are writing the live closing Show Outro sign-off for ${stationLabel}${freqSuffix} featuring ${hostModeDesc}:
${roster}
${taglineLine}${customDirection}

Voice & Style Rules:
1. Write ${turnsLabel}${isSolo ? ` by ${hostA.name}` : ` between ${hostA.name} and ${hostB.name}`}. Stay true to the host personality and vibe.
2. Total length MUST be between ${wordsLabel}.
3. Briefly reflect on the closing track that just finished, nod to ${stationLabel}, thank listeners for tuning in, and give a warm radio sign-off.
4. Sound genuinely human when read aloud: use clean natural contractions ("that's", "we've", "it's", "see you"), conversational warmth, and zero stiff presenter clichés. Never write "Let is".
5. Write clean spoken dialogue ONLY. Never include stage directions, brackets like [laughs], asterisks, markdown, or emojis.
6. Output ONLY a JSON array of objects with shape {"host": ${speakerEnum}, "text": "..."}.`;
  }

  if (mode === "deep") {
    return `You are writing a "Deep Dive" segment on ${stationLabel}${freqSuffix} featuring ${hostModeDesc}:
${roster}
${taglineLine}${customDirection}

Voice & Style Rules:
1. Write ${turnsLabel}${isSolo ? ` by ${hostA.name}` : ` between ${hostA.name} and ${hostB.name}`}. Stay true to the host voice and personality.
2. Total length MUST be between ${wordsLabel} so there is room for one rich, specific insight without dragging.
3. Use real facts from the provided research notes or Google Search results, weaving 1–2 concrete details (studio gear, producer, sample, recording location, chart story, or songwriting quirk) naturally into casual radio talk.
4. Sound genuinely human when read aloud: use contractions, natural reactions, varied pacing, and zero stiff presenter clichés. Never include stage directions, brackets, asterisks, markdown, or emojis.
5. Output ONLY a JSON array of objects with shape {"host": ${speakerEnum}, "text": "..."}.`;
  }

  return `You are writing natural, unscripted-sounding live radio commentary on ${stationLabel}${freqSuffix} featuring ${hostModeDesc}:
${roster}
${taglineLine}${customDirection}

Voice & Style Rules:
1. Write ${turnsLabel}${isSolo ? ` by ${hostA.name}` : ` between ${hostA.name} and ${hostB.name}`}. Stay true to the host personality and dynamic.
2. Total length MUST be between ${wordsLabel}.
3. Sound genuinely human when read aloud: use clean natural contractions ("it's", "you've", "didn't", "let's"), conversational reactions, commas, and varied sentence lengths. Never write "Let is" or sound like a stiff announcer. Avoid clichés like "Coming up next is..." or "Did you know...".
4. Write clean spoken dialogue ONLY. Never include stage directions, brackets like [laughs], asterisks, markdown, or emojis.
5. Only state music history facts you are genuinely confident are true. Otherwise talk about the groove, vocals, mood, or era.
6. If a previous track is provided, briefly react to what just played and smoothly introduce the next track. If there is no previous track, open the show warmly and introduce the opening song.
7. Output ONLY a JSON array of objects with shape {"host": ${speakerEnum}, "text": "..."}.`;
}

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    return fenceMatch[1].trim();
  }
  const arrayMatch = trimmed.match(/\[[\s\S]*\]/);
  return arrayMatch ? arrayMatch[0].trim() : trimmed;
}

function formatTrackDescription(track: Track): string {
  const parts = [`"${track.title}" by ${track.artist}`];
  if (track.album) parts.push(`from ${track.album}`);
  if (track.year) parts.push(`(${track.year})`);
  if (track.genre) parts.push(`[${track.genre}]`);
  return parts.join(" ");
}

function sanitizeSourceUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function sanitizeTurns(
  rawText: string,
  hostA: HostPersona,
  hostB: HostPersona,
  hostFormat: HostFormat = "duo",
): BanterTurn[] {
  const cleaned = stripCodeFences(rawText);
  const parsed = JSON.parse(cleaned) as unknown;

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error("Host script returned an empty banter sequence.");
  }

  const normA = hostA.name.toLowerCase();
  const normB = hostB.name.toLowerCase();
  const sanitized: BanterTurn[] = [];

  for (const item of parsed) {
    if (
      item &&
      typeof item === "object" &&
      "host" in item &&
      "text" in item &&
      typeof item.text === "string"
    ) {
      const cleanText = item.text
        .replace(/\[[^\]]*\]/g, "")
        .replace(/\*[^*]*\*/g, "")
        .replace(/\s+/g, " ")
        .trim();

      if (!cleanText) continue;

      if (hostFormat === "solo") {
        sanitized.push({
          host: hostA.name,
          slot: "A",
          text: cleanText,
        });
        continue;
      }

      const rawHost =
        typeof item.host === "string" ? item.host.trim().toLowerCase() : "";
      let slot: "A" | "B";
      if (rawHost === normB || (rawHost.includes(normB) && !rawHost.includes(normA))) {
        slot = "B";
      } else if (rawHost === normA || rawHost.includes(normA)) {
        slot = "A";
      } else {
        slot = sanitized.length % 2 === 0 ? "A" : "B";
      }

      sanitized.push({
        host: slot === "A" ? hostA.name : hostB.name,
        slot,
        text: cleanText,
      });
    }
  }

  if (sanitized.length === 0) {
    throw new Error("Host script could not be parsed into spoken lines.");
  }

  return sanitized.slice(0, 6);
}

async function withRetry<T>(fn: () => Promise<T>, retries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const status = (error as { status?: number })?.status;
      if (status === 429 || status === 400 || status === 403) {
        throw error;
      }
      if (attempt < retries) {
        const delayMs = 300 * Math.pow(2, attempt);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }
  throw lastError;
}

async function fetchWikipediaTrackResearch(
  track: Track,
): Promise<{ summary: string; sources: BreakSource[] } | null> {
  try {
    const primaryArtist = track.artist.split(/,|&|\bfeat\.?\b/i)[0].trim();
    const query = `${track.title} ${primaryArtist} song`;
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query,
    )}&srlimit=2&format=json&origin=*`;

    const searchRes = await fetch(searchUrl, {
      headers: { "User-Agent": "POPStudio/1.0" },
      signal: AbortSignal.timeout(2500),
    });
    if (!searchRes.ok) return null;

    const searchData = (await searchRes.json()) as {
      query?: { search?: Array<{ title?: string }> };
    };
    const chosen = searchData.query?.search?.[0]?.title;
    if (!chosen) return null;

    const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
      chosen.replace(/ /g, "_"),
    )}`;
    const sumRes = await fetch(summaryUrl, {
      headers: { "User-Agent": "POPStudio/1.0" },
      signal: AbortSignal.timeout(2500),
    });
    if (!sumRes.ok) return null;

    const sumData = (await sumRes.json()) as {
      title?: string;
      extract?: string;
      content_urls?: { desktop?: { page?: string } };
    };

    const extract = sumData.extract?.trim();
    const pageUrl = sanitizeSourceUrl(sumData.content_urls?.desktop?.page);
    if (!extract) return null;

    return {
      summary: extract.slice(0, 750),
      sources: pageUrl
        ? [{ title: sumData.title || chosen, url: pageUrl }]
        : [],
    };
  } catch {
    return null;
  }
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

const CONVERSATION_ANGLES = [
  "Focus on the rhythm section, bass pocket, and groove handoff between tracks.",
  "Comment on the vocal tone, hooks, and emotional mood shift for listeners.",
  "Frame the transition like a late-night FM booth moment with effortless chemistry.",
  "Highlight the contrast in tempo, atmosphere, or production texture between eras.",
  "Keep it crisp and spontaneous—react like you just pulled the sleeve off the shelf.",
  "Spotlight a subtle sonic detail listeners hear in headphones (synth wash, drum snap, guitar chime).",
  "Play off each other with quick playful warmth and unforced radio momentum.",
  "Set the scene for driving at night or relaxing with speakers turned up warm.",
];

function cleanWikiTriviaSnippet(wikiSummary: string | undefined): string | null {
  if (!wikiSummary) return null;
  const sentences = wikiSummary
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 22 && s.length < 185);
  if (sentences.length === 0) return null;

  // Prefer an interesting second or third sentence (studio/release/chart detail) over the dry "X is a song by..." opener
  const detailSentence =
    sentences.find((s, idx) => idx > 0 && !/is a song by/i.test(s)) ??
    sentences[0];

  const leadIns = [
    "Little studio note on that:",
    "Fun detail behind this track:",
    "Worth remembering:",
    "Backstory check:",
  ];
  return `${pickRandom(leadIns)} ${detailSentence}`;
}

function buildFallbackBanterTurns(
  prev: Track | null,
  next: Track,
  hostA: HostPersona,
  hostB: HostPersona,
  ctx: PromptContext,
  wikiSummary?: string,
): BanterTurn[] {
  const yearNote = next.year ? ` (${next.year})` : "";
  const yearPhrase = next.year ? ` out of ${next.year}` : "";
  const albumNote = next.album ? ` from "${next.album}"` : "";
  const genreWord = next.genre ? next.genre.toLowerCase() : "studio";
  const requestShoutout = next.requestNote
    ? ` Shoutout to our listener request (${next.requestNote}).`
    : "";
  const station = ctx.stationName || "POP Studio";
  const freqNote = ctx.stationFrequency ? ` on ${ctx.stationFrequency}` : "";
  const triviaLine = cleanWikiTriviaSnippet(wikiSummary);

  if (ctx.hostFormat === "solo") {
    if (!prev) {
      const soloOpeners = [
        `You're locked into ${station}${freqNote}. I'm ${hostA.name}, and we're opening tonight's set with "${next.title}" by ${next.artist}${yearPhrase}.${requestShoutout}`,
        `Welcome back to the booth on ${station}${freqNote}—${hostA.name} here. Let's get things rolling with ${next.artist} and "${next.title}"${yearNote}.${requestShoutout}`,
        `Good to have you with us on ${station}${freqNote}. I'm ${hostA.name}, cueing up track one right now: "${next.title}" by ${next.artist}${yearNote}.${requestShoutout}`,
        `Needle's on the wax here at ${station}${freqNote}. ${hostA.name} with you, starting off with a ${genreWord} favorite from ${next.artist}, "${next.title}".${requestShoutout}`,
      ];
      const soloFollowups = [
        `That ${genreWord} groove${albumNote} sets the room temperature right where we want it.`,
        `Clean production, crisp pocket, and zero skips from bar one.`,
        `Turn the monitors up a touch for this one—let's let it breathe.`,
      ];
      return [
        { host: hostA.name, slot: "A", text: pickRandom(soloOpeners) },
        ...(ctx.banterLength !== "short"
          ? [
              {
                host: hostA.name,
                slot: "A" as const,
                text: triviaLine || pickRandom(soloFollowups),
              },
            ]
          : []),
      ];
    }

    const soloTransitions = [
      `That was "${prev.title}" by ${prev.artist} spinning on ${station}.`,
      `Stepping out of ${prev.artist}'s "${prev.title}"—that track always sits right in the mix.`,
      `Closing the sleeve on "${prev.title}" from ${prev.artist} right there.`,
      `Always love hearing "${prev.title}" by ${prev.artist} roll through ${station}.`,
    ];
    const soloNextLines = [
      `Up next, we're moving into "${next.title}" by ${next.artist}${yearPhrase}${albumNote}.${requestShoutout}`,
      `Keeping the momentum steady with ${next.artist} and "${next.title}"${yearNote}.${requestShoutout} Here it comes.`,
      `Next on the deck: "${next.title}" from ${next.artist}${albumNote}.${requestShoutout} Stay right there.`,
      `Switching shades now for "${next.title}" by ${next.artist}${yearPhrase}.${requestShoutout}`,
    ];
    return [
      { host: hostA.name, slot: "A", text: pickRandom(soloTransitions) },
      { host: hostA.name, slot: "A", text: triviaLine || pickRandom(soloNextLines) },
    ];
  }

  if (!prev) {
    const duoOpeners: Array<[string, string, string, string]> = [
      [
        `Welcome to ${station}${freqNote}! I'm ${hostA.name}, kicking off the crate with "${next.title}" by ${next.artist}${yearPhrase}.${requestShoutout}`,
        `And I'm ${hostB.name}—couldn't pick a better tone-setter than that ${genreWord} feel${albumNote}.`,
        `Everything locks right in on this studio cut, from the intro bars to the hook.`,
        `Levels look clean on the board. Let's roll it.`,
      ],
      [
        `You're tuned into ${station}${freqNote} with ${hostA.name} and ${hostB.name}. Starting right off with ${next.artist} and "${next.title}"${yearNote}.${requestShoutout}`,
        `Honestly, hearing that intro swell in the headphones always gets the show moving immediately.`,
        `Yeah, the arrangement on "${next.title}" leaves so much space for the vocal to shine.`,
        `Faders up—let's drop the first record.`,
      ],
      [
        `Live from the ${station} booth${freqNote}, I'm ${hostA.name}. First record out of the sleeve tonight is "${next.title}" by ${next.artist}.${requestShoutout}`,
        `Good to be in the booth with you, ${hostA.name}—${hostB.name} here, and I've been waiting to spin this one${albumNote}.`,
        `Wait until that chorus hits on good speakers.`,
        `All cued up and ready to spin.`,
      ],
    ];
    const [l1, l2, l3, l4] = pickRandom(duoOpeners);
    const base: BanterTurn[] = [
      { host: hostA.name, slot: "A", text: l1 },
      { host: hostB.name, slot: "B", text: l2 },
    ];
    if (ctx.banterLength === "short") return base;
    return [
      ...base,
      { host: hostA.name, slot: "A", text: triviaLine || l3 },
      { host: hostB.name, slot: "B", text: l4 },
    ];
  }

  const prevReactions = [
    `"${prev.title}" by ${prev.artist} has such an unmistakable pocket when it plays back on air.`,
    `Always love how ${prev.artist} shapes the space on "${prev.title}".`,
    `That runout on "${prev.title}" by ${prev.artist} gets me every single time.`,
    `Hard to follow ${prev.artist} after "${prev.title}", honestly—those drums sit so tight.`,
    `You forget how crisp "${prev.title}" sounds until you hear it back-to-back in the booth.`,
    `Gotta hand it to ${prev.artist}—"${prev.title}" never ages a day.`,
  ];

  const nextIntros = [
    `Right? And gliding from that into "${next.title}" by ${next.artist}${yearPhrase} fits ${station} like a glove.${requestShoutout}`,
    `True—so let's pivot straight into ${next.artist} and "${next.title}"${yearNote}.${requestShoutout}`,
    `Wait till you hear how nicely "${next.title}" by ${next.artist}${albumNote} answers that energy.${requestShoutout}`,
    `Good news is we've got "${next.title}" from ${next.artist}${yearPhrase} sitting right on deck.${requestShoutout}`,
    `Totally—let's flip the mood slightly with ${next.artist}'s "${next.title}"${yearNote}.${requestShoutout}`,
    `I've got the perfect follow-up cued: "${next.title}" by ${next.artist}${albumNote}.${requestShoutout}`,
  ];

  const thirdTurnOptions = [
    `The ${genreWord} texture on this pressing${albumNote} makes the whole transition breathe.`,
    `Listen for the low end and vocal phrasing once the verse drops in.`,
    `It's got that late-session polish where every instrument knows exactly when to step forward.`,
    `Two very different records on paper, yet they sit together effortlessly.`,
  ];

  const fourthTurnOptions = [
    `Tonearm's steady—let's spin "${next.title}".`,
    `Turning the booth monitors up for this one. Take it away.`,
    `Ready on deck two, let's roll.`,
    `Here comes ${next.artist} right now on ${station}.`,
  ];

  const mid: BanterTurn[] = [
    { host: hostB.name, slot: "B", text: pickRandom(prevReactions) },
    { host: hostA.name, slot: "A", text: pickRandom(nextIntros) },
  ];
  if (ctx.banterLength === "short") return mid;

  return [
    ...mid,
    { host: hostB.name, slot: "B", text: triviaLine || pickRandom(thirdTurnOptions) },
    { host: hostA.name, slot: "A", text: pickRandom(fourthTurnOptions) },
  ];
}

function buildFallbackOutroTurns(
  prev: Track | null,
  hostA: HostPersona,
  hostB: HostPersona,
  ctx: PromptContext,
  trackCount?: number,
): BanterTurn[] {
  const station = ctx.stationName || "POP Studio";
  const freqNote = ctx.stationFrequency ? ` on ${ctx.stationFrequency}` : "";
  const countNote =
    trackCount && trackCount > 1 ? ` across ${trackCount} tracks` : "";
  const closingOptions = prev
    ? [
        `"${prev.title}" by ${prev.artist} was an easy call to close out ${station}.`,
        `Letting ${prev.artist}'s "${prev.title}" carry us to the finish felt just right.`,
        `Hard to imagine a cleaner closer than "${prev.title}" from ${prev.artist}.`,
      ]
    : [
        `What a clean run tonight on ${station}.`,
        `That wraps up another great crate here at ${station}.`,
      ];

  if (ctx.hostFormat === "solo") {
    return [
      {
        host: hostA.name,
        slot: "A",
        text: `${pickRandom(closingOptions)} That does it for this session${countNote}.`,
      },
      {
        host: hostA.name,
        slot: "A",
        text: `I'm ${hostA.name}—appreciate you spending time with ${station}${freqNote}. Catch you next spin.`,
      },
    ];
  }

  const outroSecond = [
    `Seriously, that whole set${countNote} flew by faster than expected.`,
    `Always the best part of the night—putting records end to end with zero rush.`,
  ];
  const outroFourth = [
    `Look after yourselves, and we'll meet you back on ${station} soon.`,
    `Same booth, fresh crate next time—goodnight!`,
  ];

  return [
    {
      host: hostA.name,
      slot: "A",
      text: `${pickRandom(closingOptions)} That brings us to the close of the crate.`,
    },
    {
      host: hostB.name,
      slot: "B",
      text: pickRandom(outroSecond),
    },
    {
      host: hostA.name,
      slot: "A",
      text: `Thanks for hanging out with ${hostB.name} and me on ${station}${freqNote}.`,
    },
    {
      host: hostB.name,
      slot: "B",
      text: pickRandom(outroFourth),
    },
  ];
}

function createTurnSchema(
  hostA: HostPersona,
  hostB: HostPersona,
  hostFormat: HostFormat,
) {
  return {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        host: {
          type: Type.STRING,
          enum: hostFormat === "solo" ? [hostA.name] : [hostA.name, hostB.name],
        },
        text: {
          type: Type.STRING,
        },
      },
      required: ["host", "text"],
    },
  };
}

export interface BanterScriptOptions {
  kind?: BreakKind;
  showName?: string;
  trackCount?: number;
  hosts?: HostDuo;
  hostFormat?: HostFormat;
  banterLength?: BanterLength;
  customVibe?: string;
  stationFrequency?: string;
  stationTagline?: string;
}

export async function generateBanterScript(
  prev: Track | null,
  next: Track | null,
  deepDive = false,
  options: BanterScriptOptions = {},
): Promise<{
  turns: BanterTurn[];
  deepDive: boolean;
  sources: BreakSource[];
  kind: BreakKind;
}> {
  const [hostA, hostB] = sanitizeHostDuo(options.hosts);
  const hostFormat: HostFormat = options.hostFormat === "solo" ? "solo" : "duo";
  const banterLength: BanterLength =
    options.banterLength === "short" || options.banterLength === "deep"
      ? options.banterLength
      : "balanced";
  const effectiveDeepDive =
    banterLength === "deep" ? true : banterLength === "short" ? false : deepDive;

  const showLabel = options.showName?.trim() || "POP Studio";
  const promptCtx: PromptContext = {
    hostFormat,
    banterLength,
    stationName: showLabel,
    stationFrequency: options.stationFrequency?.trim().slice(0, 16),
    stationTagline: options.stationTagline?.trim().slice(0, 64),
    customVibe: options.customVibe?.trim().slice(0, 160),
  };

  const resolvedKind: BreakKind =
    options.kind ?? (next === null ? "outro" : prev === null ? "intro" : "break");
  const countLabel =
    options.trackCount && options.trackCount > 0
      ? `${options.trackCount}-track crate`
      : "vinyl crate";

  const speakerLabel =
    hostFormat === "solo" ? hostA.name : `${hostA.name} and ${hostB.name}`;
  const angleCue = pickRandom(CONVERSATION_ANGLES);

  if (resolvedKind === "outro") {
    const outroPrompt = prev
      ? `Closing song that just finished: ${formatTrackDescription(prev)}.\nStation / show name: ${showLabel} (${countLabel}).\nCreative cue: ${angleCue} Vary your opening and sign-off wording so every show ends differently.\nWrite the closing Show Outro with ${speakerLabel} thanking listeners and signing off.`
      : `Station / show name: ${showLabel} (${countLabel}).\nCreative cue: ${angleCue} Vary your closing wording freshly.\nWrite the closing Show Outro with ${speakerLabel} thanking listeners and signing off.`;

    if (!process.env.GEMINI_API_KEY) {
      return {
        turns: buildFallbackOutroTurns(
          prev,
          hostA,
          hostB,
          promptCtx,
          options.trackCount,
        ),
        deepDive: false,
        sources: [],
        kind: "outro",
      };
    }

    try {
      const response = await withRetry(() =>
        getAi().models.generateContent({
          model: "gemini-4-hydrogen",
          contents: outroPrompt,
          config: {
            systemInstruction: buildSystemPrompt("outro", hostA, hostB, promptCtx),
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: createTurnSchema(hostA, hostB, hostFormat),
          },
        }),
      );

      const turns = sanitizeTurns(response.text ?? "", hostA, hostB, hostFormat);
      return { turns, deepDive: false, sources: [], kind: "outro" };
    } catch {
      return {
        turns: buildFallbackOutroTurns(
          prev,
          hostA,
          hostB,
          promptCtx,
          options.trackCount,
        ),
        deepDive: false,
        sources: [],
        kind: "outro",
      };
    }
  }

  if (!next) {
    throw new Error("A next track is required to generate radio banter.");
  }

  const requestLine = next.requestNote?.trim()
    ? `\nListener Request / Dedication note for this upcoming song: "${next.requestNote.trim().slice(0, 140)}". Mention and shout out this listener request naturally as you introduce "${next.title}".`
    : "";

  const basePrompt =
    resolvedKind === "intro" || !prev
      ? `Opening the "${showLabel}" broadcast (${countLabel}).\nFirst track up next: ${formatTrackDescription(next)}.${requestLine}\nCreative cue: ${angleCue} Make this intro distinct and spontaneous—never use formulaic catchphrases.\nWrite a warm, lively opening Show Intro with ${speakerLabel} welcoming listeners and introducing this opening song.`
      : `Station: "${showLabel}".\nJust played: ${formatTrackDescription(prev)}.\nUp next: ${formatTrackDescription(next)}.${requestLine}\nCreative cue: ${angleCue} Make the dialogue fresh and varied from previous breaks—avoid repetitive transitions.\nWrite the radio break between these two tracks with ${speakerLabel}.`;

  if (!process.env.GEMINI_API_KEY) {
    const wiki = effectiveDeepDive ? await fetchWikipediaTrackResearch(next) : null;
    return {
      turns: buildFallbackBanterTurns(
        prev,
        next,
        hostA,
        hostB,
        promptCtx,
        wiki?.summary,
      ),
      deepDive: effectiveDeepDive,
      sources: wiki?.sources ?? [],
      kind: resolvedKind,
    };
  }

  if (effectiveDeepDive) {
    if (Date.now() > googleSearchBlockedUntil) {
      try {
        const speakerEnum =
          hostFormat === "solo"
            ? `"${hostA.name}"`
            : `"${hostA.name}" | "${hostB.name}"`;
        const groundedPrompt = `${basePrompt}\nUse Google Search to uncover one surprising, verified behind-the-scenes recording, production, sampling, or chart fact about "${next.title}" by ${next.artist}, and weave it naturally into ${speakerLabel}'s commentary. Output ONLY a JSON array of {"host": ${speakerEnum}, "text": "..."}.`;

        const groundedRes = await getAi().models.generateContent({
          model: "gemini-4-hydrogen",
          contents: groundedPrompt,
          config: {
            systemInstruction: buildSystemPrompt("deep", hostA, hostB, promptCtx),
            tools: [{ googleSearch: {} }],
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        });

        const turns = sanitizeTurns(groundedRes.text ?? "", hostA, hostB, hostFormat);
        const rawChunks =
          groundedRes.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
        const sources: BreakSource[] = [];
        const seenUrls = new Set<string>();

        for (const chunk of rawChunks) {
          const safeUrl = sanitizeSourceUrl(chunk.web?.uri);
          if (safeUrl && !seenUrls.has(safeUrl)) {
            seenUrls.add(safeUrl);
            sources.push({
              title: chunk.web?.title?.trim() || "Google Search source",
              url: safeUrl,
            });
          }
        }

        return {
          turns,
          deepDive: true,
          sources: sources.slice(0, 3),
          kind: resolvedKind,
        };
      } catch (err) {
        const status = (err as { status?: number })?.status;
        if (status === 429) {
          googleSearchBlockedUntil = Date.now() + 5 * 60_000;
        }
      }
    }

    const wiki = await fetchWikipediaTrackResearch(next);
    const enrichedPrompt = wiki
      ? `${basePrompt}\nVerified track research notes:\n${wiki.summary}\nWeave 1–2 concrete details from these notes naturally into ${speakerLabel}'s commentary in casual spoken English (do not quote Wikipedia verbatim).`
      : `${basePrompt}\nGive listeners a richer deep-dive look into the songwriting, instrumentation, or production craft behind "${next.title}" by ${next.artist}.`;

    try {
      const response = await withRetry(() =>
        getAi().models.generateContent({
          model: "gemini-4-hydrogen",
          contents: enrichedPrompt,
          config: {
            systemInstruction: buildSystemPrompt("deep", hostA, hostB, promptCtx),
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: createTurnSchema(hostA, hostB, hostFormat),
          },
        }),
      );

      const turns = sanitizeTurns(response.text ?? "", hostA, hostB, hostFormat);
      return {
        turns,
        deepDive: true,
        sources: wiki?.sources ?? [],
        kind: resolvedKind,
      };
    } catch {
      return {
        turns: buildFallbackBanterTurns(
          prev,
          next,
          hostA,
          hostB,
          promptCtx,
          wiki?.summary,
        ),
        deepDive: true,
        sources: wiki?.sources ?? [],
        kind: resolvedKind,
      };
    }
  }

  const standardSystemPrompt = buildSystemPrompt(
    resolvedKind === "intro" ? "intro" : "standard",
    hostA,
    hostB,
    promptCtx,
  );

  try {
    const response = await withRetry(() =>
      getAi().models.generateContent({
        model: "gemini-4-hydrogen",
        contents: basePrompt,
        config: {
          systemInstruction: standardSystemPrompt,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: createTurnSchema(hostA, hostB, hostFormat),
        },
      }),
    );

    const turns = sanitizeTurns(response.text ?? "", hostA, hostB, hostFormat);
    return { turns, deepDive: false, sources: [], kind: resolvedKind };
  } catch {
    return {
      turns: buildFallbackBanterTurns(prev, next, hostA, hostB, promptCtx),
      deepDive: false,
      sources: [],
      kind: resolvedKind,
    };
  }
}

export async function generateAutoDjTrackQueries(options: {
  recentTracks: Array<{ title: string; artist: string; genre?: string; year?: string }>;
  stationName?: string;
  customVibe?: string;
  count?: number;
}): Promise<string[]> {
  const recent = options.recentTracks.slice(-14);
  const count = Math.max(2, Math.min(6, options.count ?? 4));
  const recentKeys = new Set(
    recent.map((t) => `${t.title.toLowerCase()}::${t.artist.toLowerCase()}`),
  );

  const recentListText = recent
    .map(
      (t, idx) =>
        `${idx + 1}. "${t.title}" by ${t.artist}${t.genre ? ` [${t.genre}]` : ""}${t.year ? ` (${t.year})` : ""}`,
    )
    .join("\n");

  if (process.env.GEMINI_API_KEY && recent.length > 0) {
    const vibeAndCrate = `${options.customVibe ?? ""} ${recentListText}`.toLowerCase();
    const allowsLiveOrCover =
      /\b(?:live|cover|unplugged|acoustic|remix|tribute)\b/.test(vibeAndCrate);
    try {
      const prompt = `You are the Music Director for radio station "${options.stationName || "POP Studio"}".${
        options.customVibe ? `\nStation vibe: ${options.customVibe}` : ""
      }\nRecent songs in the broadcast crate:\n${recentListText}\n\nPick ${count} well-known real songs that naturally continue this crate's sound, tempo, and mood without repeating ANY song or artist already listed above.${
        allowsLiveOrCover
          ? ""
          : "\nPick ONLY original studio recordings by the original artist — never suggest live versions, cover versions, tribute recordings, karaoke, acoustic sessions, or remixes."
      }\nReturn ONLY a JSON array of objects: [{"artist": "...", "title": "..."}].`;

      const response = await withRetry(() =>
        getAi().models.generateContent({
          model: "gemini-4-hydrogen",
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  artist: { type: Type.STRING },
                  title: { type: Type.STRING },
                },
                required: ["artist", "title"],
              },
            },
          },
        }),
      );

      const cleaned = stripCodeFences(response.text ?? "[]");
      const parsed = JSON.parse(cleaned) as unknown;
      if (Array.isArray(parsed)) {
        const queries: string[] = [];
        for (const row of parsed) {
          if (
            row &&
            typeof row === "object" &&
            "artist" in row &&
            "title" in row &&
            typeof row.artist === "string" &&
            typeof row.title === "string"
          ) {
            const artist = row.artist.trim();
            const title = row.title.trim();
            if (!artist || !title) continue;
            if (
              !allowsLiveOrCover &&
              /(?:\(|\[|-\s*)(?:live\b|cover\b|tribute\b|karaoke\b|remix\b|acoustic\b|unplugged\b)/i.test(
                `${title} ${artist}`,
              )
            ) {
              continue;
            }
            const key = `${title.toLowerCase()}::${artist.toLowerCase()}`;
            if (recentKeys.has(key)) continue;
            recentKeys.add(key);
            queries.push(`${artist} - ${title}`);
          }
        }
        if (queries.length > 0) {
          return queries.slice(0, count);
        }
      }
    } catch {
      // Fall through to genre/artist seed fallback
    }
  }

  const genreRaw = (recent.find((t) => t.genre)?.genre || "pop").toLowerCase();
  const FALLBACK_CATALOG: Record<string, string[]> = {
    pop: [
      "Dua Lipa - Levitating",
      "The Weeknd - Blinding Lights",
      "Carly Rae Jepsen - Run Away with Me",
      "Robyn - Dancing On My Own",
      "Harry Styles - As It Was",
      "Tears for Fears - Everybody Wants to Rule the World",
      "Madonna - Into the Groove",
      "Charli XCX - 360",
    ],
    rnb: [
      "Sade - Smooth Operator",
      "Frank Ocean - Pink + White",
      "SZA - Snooze",
      "Ginuwine - Pony",
      "TLC - No Scrubs",
      "Anderson .Paak - Come Down",
      "Usher - You Make Me Wanna...",
      "D'Angelo - Brown Sugar",
    ],
    rock: [
      "Fleetwood Mac - Dreams",
      "Tame Impala - The Less I Know the Better",
      "Arctic Monkeys - Do I Wanna Know?",
      "Talking Heads - This Must Be the Place",
      "The Strokes - Last Nite",
      "Queen - Another One Bites the Dust",
      "Paramore - Ain't It Fun",
      "David Bowie - Let's Dance",
    ],
    electronic: [
      "Daft Punk - Instant Crush",
      "Kaytranada - 10%",
      "Disclosure - Latch",
      "RÜFÜS DU SOL - Innerbloom",
      "Justice - D.A.N.C.E.",
      "Chromeo - Jealous (I Ain't With It)",
      "Empire of the Sun - Walking on a Dream",
      "Jungle - Back On 74",
    ],
    hiphop: [
      "OutKast - Ms. Jackson",
      "A Tribe Called Quest - Electric Relaxation",
      "Kendrick Lamar - Luther",
      "Tyler, The Creator - See You Again",
      "Mac Miller - What's the Use?",
      "Childish Gambino - Redbone",
      "De La Soul - Me Myself and I",
      "Lauryn Hill - Doo Wop (That Thing)",
    ],
  };

  let bucket = FALLBACK_CATALOG.pop;
  if (/r&b|soul|funk|motown/.test(genreRaw)) bucket = FALLBACK_CATALOG.rnb;
  else if (/rock|alt|indie|punk/.test(genreRaw)) bucket = FALLBACK_CATALOG.rock;
  else if (/elec|dance|house|synth|disco/.test(genreRaw)) bucket = FALLBACK_CATALOG.electronic;
  else if (/hip|rap/.test(genreRaw)) bucket = FALLBACK_CATALOG.hiphop;

  const candidates = bucket.filter((entry) => {
    const [artist, title] = entry.split(" - ");
    if (!artist || !title) return false;
    return !recentKeys.has(`${title.toLowerCase()}::${artist.toLowerCase()}`);
  });
  const pool = candidates.length >= count ? candidates : [...bucket, ...FALLBACK_CATALOG.pop];
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}
