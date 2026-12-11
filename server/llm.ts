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

function buildWordBudget(
  mode: "standard" | "intro" | "outro" | "deep",
  length: BanterLength,
  isSolo: boolean,
): {
  turnsLabel: string;
  wordsLabel: string;
} {
  if (length === "short") {
    return {
      turnsLabel: isSolo ? "2 brisk, punchy spoken lines" : "2 to 3 snappy alternating turns",
      wordsLabel: "28 and 46 words (tight, funny, high-charm drop-in)",
    };
  }
  if (length === "deep" || mode === "deep") {
    return {
      turnsLabel: isSolo ? "4 to 5 vivid spoken lines" : "5 to 6 lively alternating turns",
      wordsLabel: "85 and 128 words",
    };
  }
  return {
    turnsLabel: isSolo ? "3 to 4 natural spoken lines" : "4 to 5 dynamic alternating turns",
    wordsLabel: mode === "intro" ? "60 and 88 words" : "58 and 90 words",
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
    ? `a razor-sharp, charismatic solo DJ on ${stationLabel}${freqSuffix}`
    : `two razor-sharp, genuinely funny, fiercely distinct radio co-hosts on ${stationLabel}${freqSuffix} who have real chemistry like longtime best friends in a live studio booth`;

  const craftRules = `
Craft, Humor & Storytelling Rules:
- Sound 100% unscripted and alive: use contractions ("we're", "didn't", "that's", "you're"), crisp mid-thought pauses ("—", "..."), and varied turn lengths (alternate snappy 3-6 word reactions like "Wait—seriously?" or "Oh, 100%!" with vivid 14-22 word stories) so delivery never sounds flat or samey.
- Write for expressive vocal inflection: mix curious questions ("Wait, have you ever noticed...?"), playful exclamations, warm chuckles ("Haha, okay fair—", "Wait, don't laugh, but..."), and crisp punchlines rather than declarative mono-tone sentences.
- Personality contrast is everything: lean HARD into each host's specific persona, blind spots, teasing dynamic, and humor style. Give the two hosts unmistakable rhythmic contrast—don't make them agree politely on every line; have them lovingly roast each other, finish each other's jokes, push back playfully, or get unexpectedly nerdy.
- Tell occasional mini-stories & real human moments: weave in either a juicy, true behind-the-record anecdote (studio accident, bizarre inspiration, lyric quirk, sample lineage) OR a hyper-specific, relatable slice-of-life micro-story ("I once tried to sing that falsetto in traffic...", "This is strictly 1am rainy-windshield music...").
- Add natural laughs & warmth where earned: occasional genuine chuckles, playful astonishment, or self-deprecating honesty. Never force a joke if a sharp observation hits harder.
- STRICTLY BANNED clichés: never use "Coming up next", "Did you know", "Without further ado", "Sit back and relax", "Pure magic", "Timeless classic", "Speaking of...", "That never gets old", "Take it away", or "Let is".
- Dual text formatting:
  * "text": clean, crisp spoken dialogue for reading on screen and standard TTS. Use natural words like "Haha," or "Wait—" and NEVER include brackets [laughs], XML tags <laugh>, pipes |mhm|, asterisks, markdown, or emojis.
  * "speechText" (optional, for expressive studio voice synthesis): the same line, optionally adding ONLY these exact voice cues sparingly where genuinely natural: <laugh>, <gasp>, <breath>, |yeah|, |mhm|, |oh| (max 1-2 cues across the whole break—never spam them). Example: {"host": "${hostA.name}", "text": "Haha, wait—you seriously didn't know that?", "speechText": "<laugh> Wait—you seriously didn't know that?"}.`;

  if (mode === "intro") {
    return `You are writing the live opening Show Intro for ${stationLabel}${freqSuffix} featuring ${hostModeDesc}:
${roster}
${taglineLine}${customDirection}

Segment Goal:
1. Write ${turnsLabel}${isSolo ? ` by ${hostA.name}` : ` between ${hostA.name} and ${hostB.name}`}.
2. Total length MUST be between ${wordsLabel}.
3. Open with personality—maybe mid-thought, sharing a tiny booth joke, setting the scene, or teasing a story—welcome listeners to ${stationLabel}${freqSuffix}, and drop smoothly into the opening track.
${craftRules}
Output ONLY a JSON array of objects with shape {"host": ${speakerEnum}, "text": "...", "speechText": "..."}.`;
  }

  if (mode === "outro") {
    return `You are writing the live closing Show Outro sign-off for ${stationLabel}${freqSuffix} featuring ${hostModeDesc}:
${roster}
${taglineLine}${customDirection}

Segment Goal:
1. Write ${turnsLabel}${isSolo ? ` by ${hostA.name}` : ` between ${hostA.name} and ${hostB.name}`}.
2. Total length MUST be between ${wordsLabel}.
3. React to the closing track, land one memorable final laugh or callback to the session's vibe, thank listeners warmly without sounding canned, and sign off from ${stationLabel}.
${craftRules}
Output ONLY a JSON array of objects with shape {"host": ${speakerEnum}, "text": "...", "speechText": "..."}.`;
  }

  if (mode === "deep") {
    return `You are writing a captivating "Deep Dive" story segment on ${stationLabel}${freqSuffix} featuring ${hostModeDesc}:
${roster}
${taglineLine}${customDirection}

Segment Goal:
1. Write ${turnsLabel}${isSolo ? ` by ${hostA.name}` : ` between ${hostA.name} and ${hostB.name}`}.
2. Total length MUST be between ${wordsLabel} so there's room for real storytelling, reactions, and humor without dragging.
3. Tell a genuinely surprising, specific story from the provided research notes or Google Search results (a studio accident, weird gear trick, lyric backstory, sample mystery, or cultural turning point) like two excited friends sharing booth lore—never like reading an encyclopedia.
${craftRules}
Output ONLY a JSON array of objects with shape {"host": ${speakerEnum}, "text": "...", "speechText": "..."}.`;
  }

  return `You are writing witty, human, unscripted-sounding live radio commentary on ${stationLabel}${freqSuffix} featuring ${hostModeDesc}:
${roster}
${taglineLine}${customDirection}

Segment Goal:
1. Write ${turnsLabel}${isSolo ? ` by ${hostA.name}` : ` between ${hostA.name} and ${hostB.name}`}.
2. Total length MUST be between ${wordsLabel}.
3. Follow the creative direction cue for this break—make every break feel structurally fresh (sometimes a mini-story, sometimes playful teasing and a laugh, sometimes a sharp musical insight or friendly debate).
4. Only state music-history facts you are genuinely confident are true (or that appear in the provided research notes). Otherwise lean on the groove, lyrics, emotional whiplash, cultural moment, or a relatable booth story.
5. If a previous track is provided, react to it organically and bridge into the next track without clunky announcer transitions.
${craftRules}
Output ONLY a JSON array of objects with shape {"host": ${speakerEnum}, "text": "...", "speechText": "..."}.`;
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

function cleanDisplayDialogueText(raw: string): string {
  return raw
    .replace(/<(?:laugh|chuckle|gasp|breath|sigh)>/gi, "")
    .replace(/\|([a-zA-Z-]{1,12})\|/g, "$1")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\*[^*]*\*/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;!?])/g, "$1")
    .trim();
}

function cleanStudioSpeechText(raw: string, fallbackDisplay: string): string | undefined {
  const source = raw.trim();
  if (!source) return undefined;

  const cleaned = source
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\*[^*]*\*/g, "")
    .replace(/<(?!\/?(?:laugh|gasp|breath)\b)[^>]*>/gi, "")
    .replace(/<(chuckle|sigh)>/gi, "<breath>")
    .replace(/\|([^|]{1,18})\|/g, (_m, inner: string) => {
      const token = inner.trim().toLowerCase();
      return token === "yeah" ||
        token === "mhm" ||
        token === "oh" ||
        token === "uh-huh" ||
        token === "right"
        ? `|${token}|`
        : inner.trim();
    })
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned || cleaned === fallbackDisplay) {
    return undefined;
  }
  return cleaned;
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
      const cleanText = cleanDisplayDialogueText(item.text);
      if (!cleanText) continue;

      const rawSpeech =
        "speechText" in item && typeof item.speechText === "string"
          ? item.speechText
          : "";
      const speechText = rawSpeech
        ? cleanStudioSpeechText(rawSpeech, cleanText)
        : undefined;

      if (hostFormat === "solo") {
        sanitized.push({
          host: hostA.name,
          slot: "A",
          text: cleanText,
          ...(speechText ? { speechText } : {}),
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
        ...(speechText ? { speechText } : {}),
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

const wikiResearchCache = new Map<
  string,
  { summary: string; sources: BreakSource[] } | null
>();

async function fetchWikipediaTrackResearch(
  track: Track,
  timeoutMs = 2400,
): Promise<{ summary: string; sources: BreakSource[] } | null> {
  const primaryArtist = track.artist.split(/,|&|\bfeat\.?\b/i)[0].trim();
  const cacheKey = `${track.title.toLowerCase()}::${primaryArtist.toLowerCase()}`;
  if (wikiResearchCache.has(cacheKey)) {
    return wikiResearchCache.get(cacheKey) ?? null;
  }

  try {
    const query = `${track.title} ${primaryArtist} song`;
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query,
    )}&srlimit=2&format=json&origin=*`;

    const searchRes = await fetch(searchUrl, {
      headers: { "User-Agent": "POPStudio/1.0" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!searchRes.ok) return null;

    const searchData = (await searchRes.json()) as {
      query?: { search?: Array<{ title?: string }> };
    };
    const chosen = searchData.query?.search?.[0]?.title;
    if (!chosen) {
      wikiResearchCache.set(cacheKey, null);
      return null;
    }

    const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
      chosen.replace(/ /g, "_"),
    )}`;
    const sumRes = await fetch(summaryUrl, {
      headers: { "User-Agent": "POPStudio/1.0" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!sumRes.ok) return null;

    const sumData = (await sumRes.json()) as {
      title?: string;
      extract?: string;
      content_urls?: { desktop?: { page?: string } };
    };

    const extract = sumData.extract?.trim();
    const pageUrl = sanitizeSourceUrl(sumData.content_urls?.desktop?.page);
    if (!extract) {
      wikiResearchCache.set(cacheKey, null);
      return null;
    }

    const result = {
      summary: extract.slice(0, 850),
      sources: pageUrl
        ? [{ title: sumData.title || chosen, url: pageUrl }]
        : [],
    };
    if (wikiResearchCache.size > 120) {
      const oldest = wikiResearchCache.keys().next().value;
      if (oldest) wikiResearchCache.delete(oldest);
    }
    wikiResearchCache.set(cacheKey, result);
    return result;
  } catch {
    return null;
  }
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

const CONVERSATION_ANGLES = [
  "ARCHETYPE — STUDIO LORE & STORY: Tell a specific, surprising behind-the-scenes story or little-known origin detail about the track like you're sharing juicy studio gossip. Have the co-host react with genuine surprise or a laugh.",
  "ARCHETYPE — RELATABLE MICRO-STORY: Spark a short, funny, hyper-specific slice-of-life story triggered by the track's vibe (a late-night drive, terrible karaoke, blasting it in headphones on the train, getting ready too fast) and riff off each other with a warm laugh.",
  "ARCHETYPE — PLAYFUL ROAST & CHEMISTRY: Start with affectionate teasing or catching the co-host in a funny music confession (a guilty-pleasure lyric, air-drumming in the booth, overanalyzing a snare drum), laugh together, and pivot cleanly into the song.",
  "ARCHETYPE — SMART SONIC THREAD: Spot a clever musical connection between what just played and what's coming up—an unexpected tempo shift, emotional whiplash, bassline lineage, or production trick—explained with wit instead of textbook jargon.",
  "ARCHETYPE — FRIENDLY HOT TAKE: Drop a sharp, slightly spicy or playful opinion about the artist, bridge, or era ('Unpopular opinion, the pre-chorus clears the chorus here') so the co-host pushes back with humor before agreeing to spin it.",
  "ARCHETYPE — CINEMATIC SCENE-SETTER: Paint a vivid 1-sentence mental movie scene for where this exact song belongs (neon diner at 1am, windows-down coastal highway, Sunday coffee spill), trade a quick joke, and roll the track.",
  "ARCHETYPE — LYRIC OR INSTRUMENT SPOTLIGHT: Zero in on one unforgettable lyric, vocal crack, synth swell, or drum fill that hits way harder than people give it credit for, with natural back-and-forth enthusiasm.",
  "ARCHETYPE — COLD-OPEN IN PROGRESS: Start mid-laugh or mid-thought as if the studio mics just faded up during an off-air debate about the song or artist, then bring the listener in smoothly.",
];

function cleanWikiTriviaSnippet(
  wikiSummary: string | undefined,
  trackTitle?: string,
): string | null {
  if (!wikiSummary) return null;
  const sentences = wikiSummary
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 22 && s.length < 185);
  if (sentences.length === 0) return null;

  const detailSentence =
    sentences.find(
      (s, idx) =>
        idx > 0 &&
        !/is a song by|was released as|reached number/i.test(s),
    ) ??
    sentences.find((s, idx) => idx > 0 && !/is a song by/i.test(s)) ??
    sentences[0];

  const conversationalDetail = detailSentence
    .replace(/^The song was /i, "apparently it was ")
    .replace(/^It was /i, "it was ")
    .replace(/^The track was /i, "the track was ");

  const titlePrefix = trackTitle ? ` on "${trackTitle}"` : "";
  const leadIns = [
    `Wait, random backstory${titlePrefix}—`,
    `Fun studio lore I still love${titlePrefix}:`,
    `Wild liner-note detail${titlePrefix}:`,
    `Little behind-the-scenes gem:`,
  ];
  return `${pickRandom(leadIns)} ${conversationalDetail}`;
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
  const albumNote = next.album ? ` off "${next.album}"` : "";
  const genreWord = next.genre ? next.genre.toLowerCase() : "late-night";
  const requestShoutout = next.requestNote
    ? ` Big shoutout to our listener request—"${next.requestNote}".`
    : "";
  const station = ctx.stationName || "POP Studio";
  const freqNote = ctx.stationFrequency ? ` on ${ctx.stationFrequency}` : "";
  const triviaLine = cleanWikiTriviaSnippet(wikiSummary, next.title);

  if (ctx.hostFormat === "solo") {
    if (!prev) {
      const soloOpeners = [
        `You're locked into ${station}${freqNote}—I'm ${hostA.name}, and I'm already grinning because we're kicking off with "${next.title}" by ${next.artist}${yearPhrase}.${requestShoutout}`,
        `Mics are hot at ${station}${freqNote}. ${hostA.name} with you, and honestly I almost started the show with a quiet ballad before coming to my senses—here's ${next.artist} and "${next.title}"${yearNote}.${requestShoutout}`,
        `Welcome to ${station}${freqNote}, I'm ${hostA.name}. First record out of the sleeve tonight is "${next.title}" by ${next.artist}${yearNote}, which is undefeated for getting a room moving.${requestShoutout}`,
      ];
      const soloFollowups = [
        `That ${genreWord} pocket${albumNote} has zero business sounding this clean from bar one.`,
        `Haha, I swear I listen to the first ten seconds of this twice every time I cue it up.`,
        `Monitors up a notch—let's drop the needle.`,
      ];
      return [
        {
          host: hostA.name,
          slot: "A",
          text: pickRandom(soloOpeners),
          speechText: undefined,
        },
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
      `That was "${prev.title}" by ${prev.artist} on ${station}—still catches me off guard how hard that chorus hits.`,
      `Closing the sleeve on ${prev.artist}'s "${prev.title}". Always feels like the room temperature changes right when those drums fade.`,
      `Okay, full confession: I definitely mouthed every word of "${prev.title}" while the red light was off.`,
    ];
    const soloNextLines = [
      `Up next, we're pivoting to "${next.title}" by ${next.artist}${yearPhrase}${albumNote}.${requestShoutout}`,
      `Keeping the streak alive with ${next.artist} and "${next.title}"${yearNote}.${requestShoutout} Listen closely to this intro.`,
      `Next on the turntable: "${next.title}" from ${next.artist}${albumNote}.${requestShoutout} Let's roll it.`,
    ];
    return [
      { host: hostA.name, slot: "A", text: pickRandom(soloTransitions) },
      { host: hostA.name, slot: "A", text: triviaLine || pickRandom(soloNextLines) },
    ];
  }

  if (!prev) {
    const duoOpeners: Array<Array<{ slot: "A" | "B"; text: string; speechText?: string }>> = [
      [
        {
          slot: "A",
          text: `Welcome to ${station}${freqNote}! I'm ${hostA.name}, and I've been arguing with ${hostB.name} off-air for five minutes about our opener.`,
          speechText: `<breath> Welcome to ${station}${freqNote}! I'm ${hostA.name}, and I've been arguing with ${hostB.name} off-air for five minutes about our opener.`,
        },
        {
          slot: "B",
          text: `Haha, I wasn't arguing, I was gently reminding you that "${next.title}" by ${next.artist}${yearPhrase} wins every time.${requestShoutout}`,
          speechText: `<laugh> I wasn't arguing, |yeah| I was gently reminding you that "${next.title}" by ${next.artist}${yearPhrase} wins every time.${requestShoutout}`,
        },
        {
          slot: "A",
          text: triviaLine || `Fair point—that ${genreWord} groove${albumNote} earns its spot in ten seconds flat.`,
        },
        {
          slot: "B",
          text: `Red light's on, levels are clean—let's drop the first record.`,
        },
      ],
      [
        {
          slot: "A",
          text: `You're tuned into ${station}${freqNote} with ${hostA.name} and ${hostB.name}. Starting right off with ${next.artist} and "${next.title}"${yearNote}.${requestShoutout}`,
        },
        {
          slot: "B",
          text: `Wait, remember when we heard this blasting out of a parked car at midnight last summer and neither of us could remember the B-side?`,
        },
        {
          slot: "A",
          text: triviaLine || `Haha, you searched three lyrics wrong before we finally found it.`,
          speechText: `<laugh> You searched three lyrics wrong before we finally found it.`,
        },
        {
          slot: "B",
          text: `Hey, we got there eventually! Needle's down—let's spin it.`,
        },
      ],
    ];
    const chosen = pickRandom(duoOpeners);
    const mapped: BanterTurn[] = chosen.map((turn) => ({
      host: turn.slot === "A" ? hostA.name : hostB.name,
      slot: turn.slot,
      text: turn.text,
      ...(turn.speechText ? { speechText: turn.speechText } : {}),
    }));
    return ctx.banterLength === "short" ? mapped.slice(0, 2) : mapped;
  }

  const storiesAndRiffs: Array<Array<{ slot: "A" | "B"; text: string; speechText?: string }>> = [
    [
      {
        slot: "B",
        text: `Okay, I have a confession about "${prev.title}"—I used to think ${prev.artist} was saying something completely different in the second verse.`,
      },
      {
        slot: "A",
        text: `Haha, wait—please tell me it wasn't one of those chaotic misheard lyrics you defended at dinner.`,
        speechText: `<laugh> Wait—please tell me it wasn't one of those chaotic misheard lyrics you defended at dinner.`,
      },
      {
        slot: "B",
        text: triviaLine || `I'm pleading the fifth and sliding straight into "${next.title}" by ${next.artist}${yearPhrase}.${requestShoutout}`,
      },
      {
        slot: "A",
        text: `Smart move—let's let ${next.artist} rescue you on ${station}.`,
      },
    ],
    [
      {
        slot: "B",
        text: `Love how "${prev.title}" by ${prev.artist} leaves all that breathing room in the mix before the hook hits.`,
      },
      {
        slot: "A",
        text: `Right? And pairing that energy with "${next.title}" by ${next.artist}${albumNote} feels like stepping out of a warm club onto a neon sidewalk.${requestShoutout}`,
        speechText: `|yeah| Right? And pairing that energy with "${next.title}" by ${next.artist}${albumNote} feels like stepping out of a warm club onto a neon sidewalk.${requestShoutout}`,
      },
      {
        slot: "B",
        text: triviaLine || `Listen for how fast that ${genreWord} groove locks in once the beat drops.`,
      },
      {
        slot: "A",
        text: `Speakers up a touch—here comes "${next.title}".`,
      },
    ],
    [
      {
        slot: "B",
        text: `You know what's wild? "${prev.title}" still sounds like it could've been recorded yesterday, even next to newer crates.`,
      },
      {
        slot: "A",
        text: triviaLine || `Totally—and watch how nicely ${next.artist}'s "${next.title}"${yearNote} answers it.${requestShoutout}`,
      },
      {
        slot: "B",
        text: `Haha, I can already see you tapping your pen on the desk like you're producing it.`,
        speechText: `<laugh> I can already see you tapping your pen on the desk like you're producing it.`,
      },
      {
        slot: "A",
        text: `Guilty as charged. Rolling "${next.title}" now.`,
      },
    ],
  ];

  const chosen = pickRandom(storiesAndRiffs);
  const mapped: BanterTurn[] = chosen.map((turn) => ({
    host: turn.slot === "A" ? hostA.name : hostB.name,
    slot: turn.slot,
    text: turn.text,
    ...(turn.speechText ? { speechText: turn.speechText } : {}),
  }));
  return ctx.banterLength === "short" ? mapped.slice(0, 2) : mapped;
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
  const closingLine = prev
    ? `Letting ${prev.artist}'s "${prev.title}" carry us to the end of ${station} felt weirdly cinematic.`
    : `That wraps up another great run in the ${station} booth.`;

  if (ctx.hostFormat === "solo") {
    return [
      {
        host: hostA.name,
        slot: "A",
        text: `${closingLine} Hard to believe we flew through that whole set${countNote}.`,
      },
      {
        host: hostA.name,
        slot: "A",
        text: `I'm ${hostA.name}—thanks for hanging out on ${station}${freqNote}. Same booth next time.`,
      },
    ];
  }

  return [
    {
      host: hostA.name,
      slot: "A",
      text: `${closingLine} Honestly, that whole run${countNote} flew by way too fast.`,
    },
    {
      host: hostB.name,
      slot: "B",
      text: `Haha, speak for yourself—I barely survived resisting a three-hour tangent on that bridge.`,
      speechText: `<laugh> Speak for yourself—I barely survived resisting a three-hour tangent on that bridge.`,
    },
    {
      host: hostA.name,
      slot: "A",
      text: `Thanks for spending the set with ${hostB.name} and me on ${station}${freqNote}.`,
    },
    {
      host: hostB.name,
      slot: "B",
      text: `Drive safe, tip your favorite local record shop, and we'll catch you next spin.`,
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
          description: "Clean spoken dialogue line without brackets or XML tags.",
        },
        speechText: {
          type: Type.STRING,
          description:
            "Optional studio TTS variant using <laugh>, <gasp>, <breath>, |yeah|, or |mhm| sparingly where natural.",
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
  trackIndex?: number;
  upcomingTrack?: Track | null;
  recentBreaks?: string[];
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

  const recentLines = (options.recentBreaks ?? [])
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(-4);
  const continuityBlock =
    recentLines.length > 0
      ? `\nEarlier in this same broadcast (DO NOT repeat these jokes, transitions, or openings—optionally make one clever natural callback if it fits):\n${recentLines
          .map((line, i) => `- Break ${i + 1}: ${line}`)
          .join("\n")}`
      : "";

  const angleIndex =
    typeof options.trackIndex === "number" && options.trackIndex >= 0
      ? (options.trackIndex + Math.floor(Math.random() * 2)) % CONVERSATION_ANGLES.length
      : Math.floor(Math.random() * CONVERSATION_ANGLES.length);
  const angleCue = CONVERSATION_ANGLES[angleIndex];

  if (resolvedKind === "outro") {
    const outroPrompt = prev
      ? `Closing song that just finished: ${formatTrackDescription(prev)}.\nStation / show name: ${showLabel} (${countLabel}).${continuityBlock}\nCreative direction: ${angleCue}\nWrite the closing Show Outro with ${speakerLabel} landing one sharp final laugh or callback, thanking listeners warmly, and signing off.`
      : `Station / show name: ${showLabel} (${countLabel}).${continuityBlock}\nCreative direction: Vary your closing wording freshly.\nWrite the closing Show Outro with ${speakerLabel} thanking listeners and signing off.`;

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
    ? `\nListener Request / Dedication note for this upcoming song: "${next.requestNote.trim().slice(0, 140)}". Shout out this listener request with warmth or humor as you introduce "${next.title}".`
    : "";
  const positionCue =
    typeof options.trackIndex === "number" &&
    typeof options.trackCount === "number" &&
    options.trackCount > 1
      ? ` (Track ${options.trackIndex + 1} of ${options.trackCount})`
      : "";
  const upcomingHint = options.upcomingTrack?.title
    ? `\nTease later if natural (optional): "${options.upcomingTrack.title}" by ${options.upcomingTrack.artist} is waiting further down the crate.`
    : "";

  const basePrompt =
    resolvedKind === "intro" || !prev
      ? `Opening the "${showLabel}" broadcast (${countLabel}).\nFirst track up next: ${formatTrackDescription(next)}.${requestLine}${upcomingHint}${continuityBlock}\nCreative direction: ${angleCue}\nWrite a vivid, funny, ultra-human opening Show Intro with ${speakerLabel} welcoming listeners and launching straight into this opening record.`
      : `Station: "${showLabel}"${positionCue}.\nJust played: ${formatTrackDescription(prev)}.\nUp next: ${formatTrackDescription(next)}.${requestLine}${upcomingHint}${continuityBlock}\nCreative direction: ${angleCue}\nWrite a sharp, character-rich radio break between these two tracks with ${speakerLabel}.`;

  if (!process.env.GEMINI_API_KEY) {
    const wiki =
      effectiveDeepDive || banterLength !== "short"
        ? await fetchWikipediaTrackResearch(next, 1800)
        : null;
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
        const groundedPrompt = `${basePrompt}\nUse Google Search to uncover one genuinely surprising, specific behind-the-scenes recording, lyric, sampling, or chart story about "${next.title}" by ${next.artist}. Have ${speakerLabel} tell it like an exciting studio story with reactions and laughs—never like an encyclopedia. Output ONLY a JSON array of {"host": ${speakerEnum}, "text": "...", "speechText": "..."}.`;

        const groundedRes = await getAi().models.generateContent({
          model: "gemini-4-hydrogen",
          contents: groundedPrompt,
          config: {
            systemInstruction: buildSystemPrompt("deep", hostA, hostB, promptCtx),
            tools: [{ googleSearch: {} }],
            thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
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

    const wiki = await fetchWikipediaTrackResearch(next, 2400);
    const enrichedPrompt = wiki
      ? `${basePrompt}\nVerified track research notes:\n${wiki.summary}\nPick ONE vivid, surprising detail from these notes and turn it into a snappy, entertaining story with natural reactions and a laugh—never quote Wikipedia verbatim.`
      : `${basePrompt}\nGive listeners a vivid deep-dive story about the songwriting, studio craft, or cultural lore behind "${next.title}" by ${next.artist}, with real booth chemistry and humor.`;

    try {
      const response = await withRetry(() =>
        getAi().models.generateContent({
          model: "gemini-4-hydrogen",
          contents: enrichedPrompt,
          config: {
            systemInstruction: buildSystemPrompt("deep", hostA, hostB, promptCtx),
            thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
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

  // In balanced mode, opportunistically fetch quick Wikipedia backstory for story/lore breaks
  const wikiHint =
    banterLength !== "short"
      ? await fetchWikipediaTrackResearch(next, 1500)
      : null;
  const standardPromptWithFacts = wikiHint
    ? `${basePrompt}\nOptional verified track lore (weave 1 juicy detail naturally ONLY if it makes the story or joke better—do not turn it into a dry bio):\n${wikiHint.summary}`
    : basePrompt;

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
        contents: standardPromptWithFacts,
        config: {
          systemInstruction: standardSystemPrompt,
          thinkingConfig: {
            thinkingLevel:
              banterLength === "short" ? ThinkingLevel.LOW : ThinkingLevel.MEDIUM,
          },
          responseMimeType: "application/json",
          responseSchema: createTurnSchema(hostA, hostB, hostFormat),
        },
      }),
    );

    const turns = sanitizeTurns(response.text ?? "", hostA, hostB, hostFormat);
    return {
      turns,
      deepDive: false,
      sources: wikiHint?.sources ?? [],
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
        wikiHint?.summary,
      ),
      deepDive: false,
      sources: wikiHint?.sources ?? [],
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

export type OrbMatchPillar = "age" | "artist" | "genre" | "sound" | "tempo";
export type OrbTempoEnergy = "match" | "slow" | "mid" | "upbeat" | "high";
export type OrbArtistDiscovery = "close" | "balanced" | "discover";

export interface OrbDnaProfile {
  eraLabel: string;
  targetMinYear: number | null;
  targetMaxYear: number | null;
  medianYear: number | null;
  medianBpm: number | null;
  artists: string[];
  relatedArtists: string[];
  genres: string[];
  soundSignature: string;
}

export interface OrbCuratedPlan {
  queries: string[];
  moodDirectTracks: string[];
  searchSeeds: string[];
  note: string;
  stationTitle: string;
  soundSignature: string;
  usedAi: boolean;
}

export interface OrbFavoriteMeta {
  title: string;
  artist: string;
  genre?: string;
  year?: string;
  bpm?: number | null;
}

export interface MoodIntent {
  playlistQueries: string[];
  directTracks: string[];
  seeds: string[];
  moodNoun: string;
  soundHints: string[];
}

export function interpretMoodIntent(mood: string): MoodIntent {
  const m = mood.toLowerCase();
  const playlistQueries: string[] = [];
  const directTracks: string[] = [];
  const seeds: string[] = [];
  const soundHints: string[] = [];
  let moodNoun = "";

  // 1. Bold / Baddie / Anti-ex / Main Character / Empowerment
  if (
    /fuck men|hate men|\bmen\b|anti[- ]?ex|baddie|bad bitch|girl power|main character|boss|confident|petty|villain|revenge|independent|hot girl|savage|toxic/.test(
      m,
    )
  ) {
    moodNoun = "Main Character";
    playlistQueries.push("baddie pop", "female empowerment pop", "confident pop");
    directTracks.push(
      "RAYE - Escapism.",
      "Miley Cyrus - Flowers",
      "Sabrina Carpenter - Espresso",
      "Sabrina Carpenter - Please Please Please",
      "Chappell Roan - Good Luck, Babe!",
      "Olivia Rodrigo - good 4 u",
      "Dua Lipa - New Rules",
      "Dua Lipa - IDGAF",
      "Tate McRae - greedy",
      "Lola Young - Messy",
      "Ariana Grande - thank u, next",
      "Maisie Peters - Lost The Breakup",
      "Renee Rapp - Poison Poison",
      "FLETCHER - Becky's So Hot",
      "Zara Larsson - Can't Tame Her",
      "Little Mix - Shout Out to My Ex",
    );
    seeds.push("RAYE", "Sabrina Carpenter", "Chappell Roan", "Tate McRae", "Lola Young");
    soundHints.push("Punchy hooks & fearless pop attitude");
  }

  // 2. Nail salon / Getting ready / Glam / Brunch / Shopping
  if (
    /nail salon|salon|\bnails\b|getting ready|makeup|grwm|brunch|shopping|boutique|glam|clean girl|girls night/.test(
      m,
    )
  ) {
    if (!moodNoun) moodNoun = "Glow Up";
    playlistQueries.push("nail salon", "getting ready pop", "clean girl aesthetic");
    directTracks.push(
      "Sabrina Carpenter - Feather",
      "Tyla - Water",
      "PinkPantheress - Boy's a liar Pt. 2",
      "Victoria Monet - On My Mama",
      "Kali Uchis - Moonlight",
      "Ariana Grande - 7 rings",
      "Doja Cat - Paint The Town Red",
      "Olivia Dean - Dive",
      "Dua Lipa - Training Season",
      "Chloe - Have Mercy",
      "Charli XCX - 360",
      "Flo - Walk Like This",
    );
    seeds.push("Victoria Monet", "Tyla", "PinkPantheress", "Olivia Dean", "Dua Lipa");
    soundHints.push("Glossy pop & effortless confidence");
  }

  // 3. Upbeat & Sunny
  if (/upbeat|sunny|happy|bright|energetic|morning|good vibes|feel[- ]?good/.test(m)) {
    if (!moodNoun) moodNoun = "Sunlit";
    playlistQueries.push("feel good pop", "sunny indie pop");
    directTracks.push(
      "Dua Lipa - Levitating",
      "Jungle - Back On 74",
      "Harry Styles - As It Was",
      "Sabrina Carpenter - Espresso",
      "Kylie Minogue - Padam Padam",
      "Carly Rae Jepsen - Cut To The Feeling",
      "Kaytranada - 10%",
      "Parcels - Tieduprightnow",
      "Remi Wolf - Cinderella",
      "Olivia Dean - Dive",
    );
    seeds.push("Jungle", "Dua Lipa", "Kaytranada", "Parcels", "Remi Wolf");
    soundHints.push("Bright hooks & buoyant rhythm");
  }

  // 4. Chill & Cozy
  if (/chill|cozy|warm|relax|calm|easy|sunday|lofi|tea|coffee/.test(m)) {
    if (!moodNoun) moodNoun = "Cozy";
    playlistQueries.push("chill indie pop", "cozy coffee shop");
    directTracks.push(
      "Frank Ocean - Pink + White",
      "Olivia Dean - The Hardest Part",
      "Men I Trust - Show Me How",
      "Clairo - Sexy to Someone",
      "The Marias - No One Noticed",
      "SZA - Snooze",
      "Leon Bridges - Beyond",
      "Tom Misch - Movie",
      "Faye Webster - Kingston",
      "Sade - Smooth Operator",
    );
    seeds.push("Clairo", "Olivia Dean", "Men I Trust", "The Marias", "Tom Misch");
    soundHints.push("Warm acoustic & unhurried groove");
  }

  // 5. Late-Night Focus / Drive
  if (/focus|late|night|midnight|study|drive|neon|ambient|after[- ]?hours/.test(m)) {
    if (!moodNoun) moodNoun = "After-Hours";
    playlistQueries.push("late night drive pop", "midnight synthwave chill");
    directTracks.push(
      "The Weeknd - After Hours",
      "Disclosure - Latch",
      "Fred again.. - Delilah (pull me out of this)",
      "The xx - Intro",
      "RUFUS DU SOL - Innerbloom",
      "Tame Impala - Let It Happen",
      "Billie Eilish - Chihiro",
      "PinkPantheress - Pain",
      "Magdalena Bay - Image",
      "Kaytranada - Witchy",
    );
    seeds.push("Disclosure", "The Weeknd", "Fred again..", "Magdalena Bay", "Kaytranada");
    soundHints.push("Late-night glow & steady pulse");
  }

  // 6. Nostalgic / Retro
  if (/nostalgic|retro|classic|throwback|old school|90s|80s|70s/.test(m)) {
    if (!moodNoun) moodNoun = "Nostalgia";
    playlistQueries.push("90s 80s throwback hits", "nostalgic classics");
    directTracks.push(
      "Fleetwood Mac - Dreams",
      "Tears for Fears - Everybody Wants To Rule The World",
      "Talking Heads - This Must Be the Place",
      "Stevie Wonder - Sir Duke",
      "Prince - Kiss",
      "TLC - Waterfalls",
      "OutKast - Ms. Jackson",
      "Lauryn Hill - Doo Wop (That Thing)",
      "a-ha - Take On Me",
      "Blondie - Heart of Glass",
    );
    seeds.push("Fleetwood Mac", "Tears for Fears", "Prince", "OutKast", "TLC");
    soundHints.push("Warm vintage analog & timeless hooks");
  }

  // 7. Moody / Heartbreak
  if (/sad|moody|heartbreak|blue|rain|melancholy|cry|tired|breakup/.test(m)) {
    if (!moodNoun) moodNoun = "Blue Hour";
    playlistQueries.push("sad pop heartbreak", "moody alternative pop");
    directTracks.push(
      "SZA - Kill Bill",
      "Billie Eilish - BIRDS OF A FEATHER",
      "Olivia Rodrigo - vampire",
      "Gracie Abrams - That's So True",
      "Lana Del Rey - Video Games",
      "Phoebe Bridgers - Motion Sickness",
      "Mitski - My Love Mine All Mine",
      "Frank Ocean - Self Control",
      "RAYE - Worth It.",
      "Lorde - Liability",
    );
    seeds.push("Gracie Abrams", "Billie Eilish", "Olivia Rodrigo", "SZA", "Lorde");
    soundHints.push("Velvet vocals & bittersweet chords");
  }

  // 8. Dance / Party / Workout
  if (/dance|party|hype|club|gym|workout|fun|friday|pregame/.test(m)) {
    if (!moodNoun) moodNoun = "Pulse";
    playlistQueries.push("dance pop club hits", "party pop 2020s");
    directTracks.push(
      "Charli XCX - 360",
      "Dua Lipa - Houdini",
      "Peggy Gou - (It Goes Like) Nanana",
      "Calvin Harris - Miracle",
      "Rihanna - Don't Stop the Music",
      "Kylie Minogue - Padam Padam",
      "Tate McRae - It's ok I'm ok",
      "Disclosure - White Noise",
      "Robyn - Dancing On My Own",
      "Fred again.. - turn on the lights again..",
    );
    seeds.push("Charli XCX", "Dua Lipa", "Peggy Gou", "Disclosure", "Calvin Harris");
    soundHints.push("Crisp synths & four-on-the-floor pulse");
  }

  // Always include sanitized custom words from user mood in Deezer playlist search so any niche phrase works!
  const cleanedTokens = mood
    .toLowerCase()
    .replace(/\b(?:fuck|shit|damn|music|vibe|vibes|mood|playlist|mix|songs|tracks)\b/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleanedTokens.length >= 3 && !playlistQueries.includes(cleanedTokens)) {
    playlistQueries.unshift(cleanedTokens);
  }

  if (directTracks.length === 0) {
    moodNoun = moodNoun || "Aurora";
    if (playlistQueries.length === 0) {
      playlistQueries.push("modern pop hits", "indie pop mix");
    }
    directTracks.push(
      "Sabrina Carpenter - Espresso",
      "Dua Lipa - Training Season",
      "Billie Eilish - BIRDS OF A FEATHER",
      "Jungle - Back On 74",
      "Olivia Dean - Dive",
      "SZA - Snooze",
      "Chappell Roan - Good Luck, Babe!",
      "Tame Impala - The Less I Know the Better",
      "Frank Ocean - Pink + White",
      "Clairo - Sexy to Someone",
    );
    seeds.push("Dua Lipa", "Sabrina Carpenter", "Jungle", "Olivia Dean", "Clairo");
  }

  return {
    playlistQueries: Array.from(new Set(playlistQueries)).slice(0, 4),
    directTracks: Array.from(new Set(directTracks)),
    seeds: Array.from(new Set(seeds)),
    moodNoun: moodNoun || "Aurora",
    soundHints,
  };
}

function buildFlavorTrackPool(mixFlavor: string): {
  queries: string[];
  seeds: string[];
  titleAdj: string;
} {
  const f = mixFlavor.toLowerCase();
  if (/same sound|same scene|same vibe|match|stay close/.test(f)) {
    return {
      queries: [],
      seeds: [],
      titleAdj: "Radar",
    };
  }
  if (/modern|fresh|new|current|202|today|recent/.test(f)) {
    return {
      queries: [
        "Sabrina Carpenter - Espresso",
        "Chappell Roan - Good Luck, Babe!",
        "Jungle - Back On 74",
        "Charli XCX - 360",
        "Billie Eilish - BIRDS OF A FEATHER",
        "Fred again.. - Delilah (pull me out of this)",
        "SZA - Snooze",
        "Olivia Dean - Dive",
        "Kaytranada - Witchy",
        "Remi Wolf - Cinderella",
        "Magdalena Bay - Image",
        "The Marias - No One Noticed",
        "Tyla - Water",
        "Lola Young - Messy",
      ],
      seeds: ["Sabrina Carpenter", "Jungle", "Kaytranada", "The Marias", "Olivia Dean"],
      titleAdj: "Fresh",
    };
  }
  if (/throwback|gold|retro|classic|old|80s|90s|70s/.test(f)) {
    return {
      queries: [
        "Fleetwood Mac - Dreams",
        "Tears for Fears - Everybody Wants To Rule The World",
        "Stevie Wonder - Sir Duke",
        "Prince - Kiss",
        "Sade - Cherish the Day",
        "TLC - Waterfalls",
        "OutKast - Ms. Jackson",
        "Marvin Gaye - Got To Give It Up",
        "Hall & Oates - You Make My Dreams",
        "Lauryn Hill - Ex-Factor",
        "Talking Heads - This Must Be the Place",
        "Depeche Mode - Enjoy the Silence",
        "George Michael - Fastlove",
        "Earth, Wind & Fire - Fantasy",
      ],
      seeds: ["Fleetwood Mac", "Stevie Wonder", "Sade", "Prince", "Tears for Fears"],
      titleAdj: "Golden",
    };
  }
  if (/hidden|gem|deep|crate|indie find|underground|obscure|discover/.test(f)) {
    return {
      queries: [
        "Men I Trust - Show Me How",
        "Parcels - Tieduprightnow",
        "SAULT - Wildfires",
        "L'Imperatrice - Agitations tropicales",
        "Tom Misch - South of the River",
        "Jordan Rakei - Mind's Eye",
        "Biig Piig - Sunny",
        "Cleo Sol - When I'm in Your Arms",
        "Rachel Chinouriri - Never Need Me",
        "Olivia Dean - Dive",
        "Bakar - Hell N Back",
        "Ravyn Lenae - Love Me Not",
      ],
      seeds: ["Men I Trust", "Cleo Sol", "Rachel Chinouriri", "Parcels", "Biig Piig"],
      titleAdj: "Hidden Gem",
    };
  }
  if (/dream|indie|alt|synth|guitar|shoegaze/.test(f)) {
    return {
      queries: [
        "Tame Impala - Let It Happen",
        "Beach House - Space Song",
        "Alvvays - Archie, Marry Me",
        "Clairo - Sexy to Someone",
        "Japanese Breakfast - Be Sweet",
        "The Marias - Hush",
        "Remi Wolf - Photo ID",
        "Faye Webster - Kingston",
        "Wet Leg - Chaise Longue",
        "Magdalena Bay - Secrets (Your Fire)",
        "Maisie Peters - Body Better",
        "Suki Waterhouse - Good Looking",
      ],
      seeds: ["Beach House", "Tame Impala", "Clairo", "Japanese Breakfast", "Suki Waterhouse"],
      titleAdj: "Dreamwave",
    };
  }
  if (/r&b|soul|velvet|groove|smooth|jazz/.test(f)) {
    return {
      queries: [
        "Frank Ocean - Pink + White",
        "SZA - Snooze",
        "Olivia Dean - The Hardest Part",
        "Victoria Monet - On My Mama",
        "Leon Bridges - Coming Home",
        "Anderson .Paak - Heart Don't Stand a Chance",
        "Daniel Caesar - Get You",
        "Solange - Cranes in the Sky",
        "Blood Orange - Charcoal Baby",
        "Ravyn Lenae - Love Me Not",
        "Steve Lacy - Bad Habit",
        "Cleo Sol - Self",
      ],
      seeds: ["Frank Ocean", "Olivia Dean", "Cleo Sol", "Daniel Caesar", "Victoria Monet"],
      titleAdj: "Velvet Soul",
    };
  }
  return {
    queries: [
      "Dua Lipa - Levitating",
      "Harry Styles - As It Was",
      "The Weeknd - Blinding Lights",
      "SZA - Kill Bill",
      "Sabrina Carpenter - Espresso",
      "Billie Eilish - BIRDS OF A FEATHER",
      "RAYE - Escapism.",
      "Tate McRae - greedy",
      "Calvin Harris - Miracle",
      "Disclosure - Latch",
      "Chappell Roan - Good Luck, Babe!",
      "Miley Cyrus - Flowers",
    ],
    seeds: ["Dua Lipa", "The Weeknd", "Sabrina Carpenter", "Disclosure", "RAYE"],
    titleAdj: "Spotlight",
  };
}

function shuffleWithBias<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function describeTempoGoal(tempoEnergy: OrbTempoEnergy, medianBpm: number | null): string {
  switch (tempoEnergy) {
    case "slow":
      return "Slow & Soft (60-95 BPM ballads, mellow grooves)";
    case "mid":
      return "Mid-Tempo Groove (95-116 BPM steady sway)";
    case "upbeat":
      return "Upbeat Bounce (114-132 BPM crisp strut & dance-pop pulse)";
    case "high":
      return "High-Energy Rush (128-160 BPM driving dance & club tempo)";
    default:
      return medianBpm
        ? `Match reference tracks (~${medianBpm} BPM)`
        : "Match reference tracks' natural tempo";
  }
}

function describeDiscoveryGoal(artistDiscovery: OrbArtistDiscovery): string {
  switch (artistDiscovery) {
    case "close":
      return "Stay close to anchor artists & their closest collaborators/peers (allow up to 3 tracks per artist)";
    case "discover":
      return "Discover fresh artists in the same scene — minimize repeating the exact picked artists (max 1 per artist, prioritize scene neighbors)";
    default:
      return "Balanced blend of scene peers, related artists, and select deep cuts (max 2 per artist)";
  }
}

export async function generateOrbCuratedPlan(options: {
  favoriteSongs: string[];
  mood: string;
  mixFlavor?: string;
  tempoEnergy?: OrbTempoEnergy;
  artistDiscovery?: OrbArtistDiscovery;
  count: number;
  stationName?: string;
  excludeTitles?: string[];
  favoriteMetadata?: OrbFavoriteMeta[];
  dnaProfile?: OrbDnaProfile;
  matchPillars?: OrbMatchPillar[];
}): Promise<OrbCuratedPlan> {
  const favorites = options.favoriteSongs
    .map((s) => s.trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, 5);
  const mood = options.mood.trim().slice(0, 140) || "Easygoing mix";
  const mixFlavor = (options.mixFlavor ?? "").trim().slice(0, 120) || "Same Sound & Scene";
  const tempoEnergy: OrbTempoEnergy = options.tempoEnergy ?? "match";
  const artistDiscovery: OrbArtistDiscovery = options.artistDiscovery ?? "balanced";
  const count = Math.max(3, Math.min(25, Math.floor(options.count || 8)));
  const requestedTarget = Math.min(34, count + 8);
  const excludeTitles = (options.excludeTitles ?? [])
    .map((s) => s.trim().slice(0, 140))
    .filter(Boolean)
    .slice(0, 40);
  const favoriteMeta = (options.favoriteMetadata ?? []).slice(0, 5);
  const pillars: OrbMatchPillar[] =
    options.matchPillars && options.matchPillars.length > 0
      ? options.matchPillars
      : ["age", "artist", "genre", "sound", "tempo"];
  const dna = options.dnaProfile;

  const moodIntent = interpretMoodIntent(mood);
  const flavorPlan = buildFlavorTrackPool(mixFlavor);

  if (process.env.GEMINI_API_KEY) {
    const allowsLiveOrCover =
      /\b(?:live|cover|unplugged|acoustic|remix|tribute)\b/.test(
        `${mood} ${mixFlavor} ${favorites.join(" ")}`.toLowerCase(),
      );
    try {
      const favBlock =
        favoriteMeta.length > 0
          ? `Listener's reference tracks:\n${favoriteMeta
              .map(
                (f, i) =>
                  `${i + 1}. ${f.artist} - ${f.title}${
                    f.genre || f.year || f.bpm
                      ? ` [${[f.genre, f.year, f.bpm ? `${f.bpm} BPM` : null]
                          .filter(Boolean)
                          .join(", ")}]`
                      : ""
                  }`,
              )
              .join("\n")}`
          : favorites.length > 0
            ? `Listener's reference tracks:\n${favorites.map((s, i) => `${i + 1}. ${s}`).join("\n")}`
            : "Listener skipped reference tracks — build purely from mood, tempo, style, and sound.";

      const dnaBlock = dna
        ? `\nExtracted Track DNA to match (active pillars: ${pillars.join(", ")}):
- Track Age / Era: ${dna.eraLabel}${
            dna.targetMinYear && dna.targetMaxYear
              ? ` (STRICTLY prioritize ${dna.targetMinYear}-${dna.targetMaxYear})`
              : ""
          }
- Anchor Artists: ${dna.artists.length > 0 ? dna.artists.join(", ") : "Open"}
- Related Scene Peers: ${
            dna.relatedArtists.length > 0
              ? dna.relatedArtists.slice(0, 10).join(", ")
              : "Open"
          }
- Genres: ${dna.genres.length > 0 ? dna.genres.join(", ") : "Open"}
- Tempo & Energy Goal: ${describeTempoGoal(tempoEnergy, dna.medianBpm)}
- Artist Discovery Mode: ${describeDiscoveryGoal(artistDiscovery)}
- Sound Profile: ${dna.soundSignature}`
        : "";

      const excludeBlock =
        excludeTitles.length > 0
          ? `\nDo NOT repeat any of these previously suggested tracks:\n- ${excludeTitles.slice(0, 25).join("\n- ")}`
          : "";

      const prompt = `You are the Aurora Music Director AI inside radio station "${options.stationName || "POP Studio"}".
${favBlock}${dnaBlock}
How the listener feels / setting: "${mood}"
Preferred mix style: "${mixFlavor}"
${excludeBlock}

Curate ${requestedTarget} real, well-known ORIGINAL studio recordings matching every active pillar (${pillars.join(", ")}):
- When "age" is active: stay strictly inside ${dna?.eraLabel || "the same musical era"} as their tracks (${dna?.targetMinYear ?? "contemporary"}–${dna?.targetMaxYear ?? "present"}). Do NOT pull random older decade hits unless they explicitly chose Throwback.
- When "artist" is active: lean heavily into their scene peers (${dna?.relatedArtists.slice(0, 8).join(", ") || "similar vocal & production peers"}) following the Artist Discovery Mode.
- When "genre" is active: stay cohesive with ${dna?.genres.join(", ") || mixFlavor}.
- When "tempo" is active: lock onto ${describeTempoGoal(tempoEnergy, dna?.medianBpm ?? null)}.
- When "sound" is active: match BOTH the sonic palette of their reference tracks AND the exact attitude/setting of "${mood}".

Rules:
1. Do NOT fill the crate with unrelated 2010s/1980s generic hits if the user gave 2020s pop/alt-pop tracks!
2. ALWAYS include ALL of the listener's exact reference songs they picked, anchored across the playlist, and fill the remaining slots with fresh matching discoveries!
3. Sequence deliberately like a radio DJ set: strong opener -> momentum build -> peak -> sleek closer.
4. ${allowsLiveOrCover ? "Live or acoustic cuts are okay if they fit." : "Pick ONLY original studio recordings — NO live versions, cover versions, tribute recordings, karaoke, or remixes."}
Also return:
- "soundSignature": 3-6 words describing the sonic texture of this crate.
- "searchSeeds": 4 short clean artist or genre strings (NEVER include bare decade numbers like "2020s").
- "note": one crisp, personal DJ sentence (<= 24 words) explaining why these songs fit their mood, tracks, and tempo.
- "stationTitle": a vivid 2-4 word radio show title.
Return ONLY JSON.`;

      const response = await withRetry(() =>
        getAi().models.generateContent({
          model: "gemini-4-hydrogen",
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                note: { type: Type.STRING },
                stationTitle: { type: Type.STRING },
                soundSignature: { type: Type.STRING },
                searchSeeds: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                tracks: {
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
              required: ["note", "stationTitle", "tracks"],
            },
          },
        }),
      );

      const cleaned = stripCodeFences(response.text ?? "{}");
      const parsed = JSON.parse(cleaned) as {
        note?: unknown;
        stationTitle?: unknown;
        soundSignature?: unknown;
        searchSeeds?: unknown;
        tracks?: Array<{ artist?: unknown; title?: unknown }>;
      };

      const excludeSet = new Set(excludeTitles.map((t) => t.toLowerCase()));
      const seen = new Set<string>();
      const queries: string[] = [];
      if (Array.isArray(parsed.tracks)) {
        for (const row of parsed.tracks) {
          if (
            row &&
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
            const combinedLower = `${artist} - ${title}`.toLowerCase();
            if (
              excludeSet.has(title.toLowerCase()) ||
              excludeSet.has(combinedLower)
            ) {
              continue;
            }
            const key = `${title.toLowerCase()}::${artist.toLowerCase()}`;
            if (seen.has(key)) continue;
            seen.add(key);
            queries.push(`${artist} - ${title}`);
          }
        }
      }

      const searchSeeds = Array.isArray(parsed.searchSeeds)
        ? parsed.searchSeeds
            .filter((s): s is string => typeof s === "string")
            .map((s) => s.replace(/\b(?:19|20)\d0s\b/gi, "").trim())
            .filter((s) => s.length >= 2)
            .slice(0, 6)
        : [];

      if (queries.length > 0) {
        const note =
          typeof parsed.note === "string" && parsed.note.trim()
            ? parsed.note.trim().slice(0, 180)
            : `Curated ${count} tracks matched by track age, artist, genre, tempo, and sound.`;
        const stationTitle =
          typeof parsed.stationTitle === "string" && parsed.stationTitle.trim()
            ? parsed.stationTitle.trim().slice(0, 60)
            : `${moodIntent.moodNoun} Aurora FM`;
        const soundSignature =
          typeof parsed.soundSignature === "string" && parsed.soundSignature.trim()
            ? parsed.soundSignature.trim().slice(0, 80)
            : dna?.soundSignature || `${mood} · ${mixFlavor}`;
        return {
          queries,
          moodDirectTracks: moodIntent.directTracks,
          searchSeeds,
          note,
          stationTitle,
          soundSignature,
          usedAi: true,
        };
      }
    } catch {
      // Fall through to live Deezer + iTunes DNA scoring engine
    }
  }

  const excludeSet = new Set(excludeTitles.map((t) => t.toLowerCase()));
  const filterExcluded = (list: string[]) =>
    list.filter((q) => {
      const qLower = q.toLowerCase();
      const parts = q.split(" - ");
      const titleOnly = (parts.slice(1).join(" - ") || q).toLowerCase();
      return !excludeSet.has(qLower) && !excludeSet.has(titleOnly);
    });

  const moodDirectTracks = shuffleWithBias(filterExcluded(moodIntent.directTracks));
  const flavorFallback = shuffleWithBias(filterExcluded(flavorPlan.queries));

  // Keep searchSeeds clean — strictly artist/genre names, never bare decade strings like "2020s"
  const dnaSeeds: string[] = [];
  if (dna) {
    if (pillars.includes("artist")) {
      for (const artist of dna.relatedArtists.slice(0, 4)) {
        dnaSeeds.push(artist);
      }
      for (const artist of dna.artists.slice(0, 2)) {
        dnaSeeds.push(artist);
      }
    }
  }

  const customGenreHint =
    !/same sound|familiar hits|fresh & modern|throwback gold|hidden gems|dreamy & indie|smooth r&b/i.test(
      mixFlavor,
    )
      ? [mixFlavor.replace(/\b(?:19|20)\d0s\b/gi, "").trim()].filter(Boolean)
      : [];

  const searchSeeds = Array.from(
    new Set([
      ...dnaSeeds,
      ...customGenreHint,
      ...moodIntent.seeds,
      ...flavorPlan.seeds,
    ]),
  ).slice(0, 10);

  const favArtistSummary =
    favoriteMeta.length > 0
      ? favoriteMeta
          .map((m) => m.artist)
          .filter(Boolean)
          .slice(0, 2)
          .join(" & ")
      : favorites.slice(0, 2).join(" & ");

  const eraSnippet =
    dna && dna.eraLabel && dna.eraLabel !== "Multi-era mix"
      ? ` from the ${dna.eraLabel}`
      : "";
  const genreSnippet =
    dna && dna.genres.length > 0 ? `${dna.genres[0]} ` : "";
  const tempoSnippet =
    tempoEnergy !== "match" ? `${tempoEnergy}-energy ` : "";

  const note = favArtistSummary
    ? `Curated ${count} ${tempoSnippet}${genreSnippet}tracks${eraSnippet} matching ${favArtistSummary}'s scene and your ${mood.toLowerCase()} mood.`
    : `Curated ${count} ${tempoSnippet}${mixFlavor.toLowerCase()} tracks tuned for your ${mood.toLowerCase()} mood.`;

  const stationTitle = `${moodIntent.moodNoun} ${flavorPlan.titleAdj} FM`;
  const soundSignature =
    moodIntent.soundHints[0] ||
    dna?.soundSignature ||
    `${mood} · ${mixFlavor}`;

  return {
    queries: flavorFallback,
    moodDirectTracks,
    searchSeeds,
    note,
    stationTitle,
    soundSignature,
    usedAi: false,
  };
}
