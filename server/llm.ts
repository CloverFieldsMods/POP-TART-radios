import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { sanitizeHostDuo } from "../src/lib/hosts.ts";
import type {
  BanterLength,
  BanterTurn,
  BreakKind,
  BreakSource,
  ClockWeatherContext,
  HostDuo,
  HostFormat,
  HostPersona,
  Track,
  TransitionBridgeContext,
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

type FactPillar = "production" | "newsAndCharts" | "popCulture" | "backstory";

interface TrackFactNugget {
  pillar: FactPillar;
  text: string;
}

interface TrackDossierEntry {
  facts: TrackFactNugget[];
  sources: BreakSource[];
  nextCursor: number;
  fetchedAt: number;
}

interface PairConnectionEntry {
  insight: string;
  sources: BreakSource[];
  fetchedAt: number;
}

const DOSSIER_TTL_MS = 25 * 60 * 1000;
const trackDossierCache = new Map<string, TrackDossierEntry>();
const pairConnectionCache = new Map<string, PairConnectionEntry>();
const trackDossierInFlight = new Map<string, Promise<TrackDossierEntry | null>>();
const pairConnectionInFlight = new Map<string, Promise<PairConnectionEntry | null>>();

function getDossierKey(track: Track): string {
  const primaryArtist = track.artist.split(/,|&|\bfeat\.?\b/i)[0].trim().toLowerCase();
  return `${track.title.trim().toLowerCase()}::${primaryArtist}`;
}

function getPairKey(prev: Track, next: Track): string {
  return `${getDossierKey(prev)}=>${getDossierKey(next)}`;
}

async function fetchSmartTrackDossier(
  track: Track,
  timeoutMs = 4600,
): Promise<TrackDossierEntry | null> {
  const key = getDossierKey(track);
  const existing = trackDossierCache.get(key);
  if (existing && Date.now() - existing.fetchedAt < DOSSIER_TTL_MS && existing.facts.length > 0) {
    return existing;
  }
  const pending = trackDossierInFlight.get(key);
  if (pending) return pending;

  const task = (async (): Promise<TrackDossierEntry | null> => {
    const facts: TrackFactNugget[] = [];
    const sources: BreakSource[] = [];
    const seenUrls = new Set<string>();

    if (process.env.GEMINI_API_KEY && Date.now() > googleSearchBlockedUntil) {
      try {
        const albumHint = track.album ? ` (album: "${track.album}")` : "";
        const yearHint = track.year ? ` (${track.year})` : "";
        const researchPrompt = `Research "${track.title}" by ${track.artist}${albumHint}${yearHint} using Google Search.
Return 4 concise, verified, genuinely interesting factual bullet points (1 crisp sentence each, plain facts, no fluff) covering ALL four angles when available:
[PRODUCTION] Producers, co-writers, distinctive synths/instruments, studio trick, vocal technique, or sample credit.
[NEWS_CHARTS] Chart peak, awards/certifications, viral milestone, or recent 2025/2026 tour/live/album update for ${track.artist}.
[POP_CULTURE] Film/TV sync, iconic live moment, memorable meme, lyric lore, or fan story tied to this track.
[BACKSTORY] Surprising inspiration, demo origin, or behind-the-scenes recording anecdote.
Only include facts verified by search results. Prefix each line strictly with [PRODUCTION], [NEWS_CHARTS], [POP_CULTURE], or [BACKSTORY].`;

        const res = await Promise.race([
          getAi().models.generateContent({
            model: "gemini-4-hydrogen",
            contents: researchPrompt,
            config: {
              tools: [{ googleSearch: {} }],
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("Track research timed out")), timeoutMs),
          ),
        ]);

        const rawLines = (res.text ?? "")
          .split(/\r?\n/)
          .map((l) => l.replace(/^[\s*\-•\d.]+/, "").trim())
          .filter((l) => l.length > 18);

        for (const line of rawLines) {
          let pillar: FactPillar = "backstory";
          let clean = line;
          if (/^\[PRODUCTION\]/i.test(line)) {
            pillar = "production";
            clean = line.replace(/^\[PRODUCTION\]\s*/i, "");
          } else if (/^\[NEWS_CHARTS\]/i.test(line)) {
            pillar = "newsAndCharts";
            clean = line.replace(/^\[NEWS_CHARTS\]\s*/i, "");
          } else if (/^\[POP_CULTURE\]/i.test(line)) {
            pillar = "popCulture";
            clean = line.replace(/^\[POP_CULTURE\]\s*/i, "");
          } else if (/^\[BACKSTORY\]/i.test(line)) {
            pillar = "backstory";
            clean = line.replace(/^\[BACKSTORY\]\s*/i, "");
          }
          clean = clean.replace(/\[\d+(?:,\s*\d+)*\]/g, "").trim();
          if (clean.length >= 16) {
            facts.push({ pillar, text: clean.slice(0, 240) });
          }
        }

        const rawChunks =
          res.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
        for (const chunk of rawChunks) {
          const safeUrl = sanitizeSourceUrl(chunk.web?.uri);
          if (safeUrl && !seenUrls.has(safeUrl)) {
            seenUrls.add(safeUrl);
            sources.push({
              title: chunk.web?.title?.trim() || "Google Search",
              url: safeUrl,
            });
          }
        }
      } catch (err) {
        const status = (err as { status?: number })?.status;
        if (status === 429) {
          googleSearchBlockedUntil = Date.now() + 5 * 60_000;
        }
      }
    }

    if (facts.length === 0) {
      const wiki = await fetchWikipediaTrackResearch(track, 2000);
      if (wiki?.summary) {
        const wikiSentences = wiki.summary
          .split(/(?<=[.!?])\s+/)
          .map((s) => s.trim())
          .filter((s) => s.length > 22 && s.length < 220);
        for (const s of wikiSentences.slice(0, 3)) {
          facts.push({ pillar: "backstory", text: s });
        }
        for (const src of wiki.sources) {
          if (!seenUrls.has(src.url)) {
            seenUrls.add(src.url);
            sources.push(src);
          }
        }
      }
    }

    if (facts.length === 0) return null;

    const entry: TrackDossierEntry = {
      facts: facts.slice(0, 6),
      sources: sources.slice(0, 4),
      nextCursor: Math.floor(Math.random() * Math.min(facts.length, 4)),
      fetchedAt: Date.now(),
    };

    if (trackDossierCache.size > 160) {
      const oldestKey = trackDossierCache.keys().next().value;
      if (oldestKey) trackDossierCache.delete(oldestKey);
    }
    trackDossierCache.set(key, entry);
    return entry;
  })().finally(() => {
    trackDossierInFlight.delete(key);
  });

  trackDossierInFlight.set(key, task);
  return task;
}

async function fetchTrackPairingInsight(
  prev: Track,
  next: Track,
  timeoutMs = 3600,
): Promise<PairConnectionEntry | null> {
  if (!process.env.GEMINI_API_KEY || Date.now() <= googleSearchBlockedUntil) {
    return null;
  }
  const key = getPairKey(prev, next);
  const existing = pairConnectionCache.get(key);
  if (existing && Date.now() - existing.fetchedAt < DOSSIER_TTL_MS) {
    return existing;
  }
  const pending = pairConnectionInFlight.get(key);
  if (pending) return pending;

  const task = (async (): Promise<PairConnectionEntry | null> => {
    try {
      const prompt = `Find ONE genuine, surprising musical or cultural connection (or clever contrast) between these two back-to-back songs:
Song A (just played): "${prev.title}" by ${prev.artist}${prev.year ? ` (${prev.year})` : ""}
Song B (up next): "${next.title}" by ${next.artist}${next.year ? ` (${next.year})` : ""}
Check via Google Search for shared producers/songwriters, sample or interpolation lineage, label/era overlap, tour history, chart echoes, or stark sonic/lyric contrast.
Write 1–2 punchy sentences giving radio hosts a smart talking point—only state real verified links, or focus on an insightful musical/era contrast if no direct personnel link exists.`;

      const res = await Promise.race([
        getAi().models.generateContent({
          model: "gemini-4-hydrogen",
          contents: prompt,
          config: {
            tools: [{ googleSearch: {} }],
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("Pair insight timed out")), timeoutMs),
        ),
      ]);

      const insight = (res.text ?? "")
        .replace(/\[\d+(?:,\s*\d+)*\]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 280);
      if (!insight || insight.length < 20) return null;

      const sources: BreakSource[] = [];
      const seenUrls = new Set<string>();
      for (const chunk of res.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []) {
        const safeUrl = sanitizeSourceUrl(chunk.web?.uri);
        if (safeUrl && !seenUrls.has(safeUrl)) {
          seenUrls.add(safeUrl);
          sources.push({
            title: chunk.web?.title?.trim() || "Google Search",
            url: safeUrl,
          });
        }
      }

      const entry: PairConnectionEntry = {
        insight,
        sources: sources.slice(0, 2),
        fetchedAt: Date.now(),
      };
      if (pairConnectionCache.size > 160) {
        const oldestKey = pairConnectionCache.keys().next().value;
        if (oldestKey) pairConnectionCache.delete(oldestKey);
      }
      pairConnectionCache.set(key, entry);
      return entry;
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 429) {
        googleSearchBlockedUntil = Date.now() + 5 * 60_000;
      }
      return null;
    }
  })().finally(() => {
    pairConnectionInFlight.delete(key);
  });

  pairConnectionInFlight.set(key, task);
  return task;
}

function selectRotatedFacts(
  dossier: TrackDossierEntry | null,
  recentLines: string[],
  count = 2,
): TrackFactNugget[] {
  if (!dossier || dossier.facts.length === 0) return [];
  const recentJoined = recentLines.join(" ").toLowerCase();
  const picked: TrackFactNugget[] = [];
  const total = dossier.facts.length;
  const start = dossier.nextCursor % total;

  // Prefer facts whose distinctive words haven't appeared in recentBreaks
  for (let pass = 0; pass < 2 && picked.length < count; pass++) {
    for (let offset = 0; offset < total && picked.length < count; offset++) {
      const idx = (start + offset) % total;
      const fact = dossier.facts[idx];
      if (picked.includes(fact)) continue;
      if (pass === 0) {
        const words = fact.text
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length >= 6);
        const alreadyMentioned = words.some((w) => recentJoined.includes(w));
        if (alreadyMentioned) continue;
      }
      picked.push(fact);
    }
  }

  dossier.nextCursor = (start + Math.max(1, picked.length)) % total;
  return picked;
}

interface PromptContext {
  hostFormat: HostFormat;
  banterLength: BanterLength;
  stationName: string;
  stationFrequency?: string;
  stationTagline?: string;
  customVibe?: string;
  wildcardTheme?: string;
}

type DialoguePacingTier = "short" | "medium" | "long";

function countWordsSimple(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

function resolveDialoguePacingTier(
  mode: "standard" | "intro" | "outro" | "deep",
  length: BanterLength,
  recentBreaks: string[],
): DialoguePacingTier {
  if (length === "short") return "short";
  if (length === "deep" || mode === "deep") return "long";

  const lastSummary = recentBreaks[recentBreaks.length - 1] ?? "";
  const lastWordCount = countWordsSimple(lastSummary);
  const r = Math.random();

  if (mode === "intro") {
    if (r < 0.25) return "short";
    if (r < 0.65) return "medium";
    return "long";
  }

  if (mode === "outro") {
    return r < 0.4 ? "short" : "medium";
  }

  // Default "balanced" mix: deliberately alternate unpredictably between quick 1-2 line hits,
  // mid-length chats, and longer story/banter breaks so pacing never feels uniform.
  if (lastWordCount >= 68) {
    if (r < 0.52) return "short";
    if (r < 0.88) return "medium";
    return "long";
  }
  if (lastWordCount > 0 && lastWordCount <= 38) {
    if (r < 0.16) return "short";
    if (r < 0.48) return "medium";
    return "long";
  }

  if (r < 0.34) return "short";
  if (r < 0.66) return "medium";
  return "long";
}

function buildWordBudget(
  mode: "standard" | "intro" | "outro" | "deep",
  pacing: DialoguePacingTier,
  isSolo: boolean,
): {
  turnsLabel: string;
  wordsLabel: string;
  pacingDirective: string;
} {
  if (pacing === "short") {
    return {
      turnsLabel: isSolo ? "1 to 2 brisk, punchy spoken lines" : "2 snappy alternating turns",
      wordsLabel: "24 and 46 words total",
      pacingDirective:
        "PACING MODE — SHORT & PUNCHY: Keep this break super tight, razor-sharp, and quick (drop one killer specific insight, joke, or tease and launch right into the record).",
    };
  }
  if (pacing === "long" || mode === "deep") {
    return {
      turnsLabel: isSolo ? "4 to 5 vivid spoken lines" : "5 to 6 lively alternating turns",
      wordsLabel: "95 and 142 words total",
      pacingDirective:
        "PACING MODE — EXPANSIVE STORY / DEEP CHAT: Stretch out naturally with a genuine mini-story, playful debate, or surprising behind-the-track anecdote before rolling the song.",
    };
  }
  return {
    turnsLabel: isSolo ? "2 to 3 natural spoken lines" : "3 to 4 dynamic alternating turns",
    wordsLabel: mode === "intro" ? "50 and 78 words total" : "52 and 86 words total",
    pacingDirective:
      "PACING MODE — MID-LENGTH BANTER: Keep a brisk, natural studio rhythm—enough room for one sharp exchange, real trivia hook, or teasing riff without dragging.",
  };
}

function buildSystemPrompt(
  mode: "standard" | "intro" | "outro" | "deep",
  hostA: HostPersona,
  hostB: HostPersona,
  ctx: PromptContext,
  pacing: DialoguePacingTier,
  leadSpeakerHint?: string,
  forbiddenOpeners: string[] = [],
): string {
  const isSolo = ctx.hostFormat === "solo";
  const stationLabel = ctx.stationName || "POP Studio";
  const freqSuffix = ctx.stationFrequency ? ` (${ctx.stationFrequency})` : "";
  const taglineLine = ctx.stationTagline
    ? `Station vibe/tagline: ${ctx.stationTagline}.`
    : "";
  const wildcardLine = ctx.wildcardTheme
    ? `\nBroadcast Wildcard Theme for this session: ${ctx.wildcardTheme}`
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
  const { turnsLabel, wordsLabel, pacingDirective } = buildWordBudget(
    mode,
    pacing,
    isSolo,
  );
  const hostModeDesc = isSolo
    ? `a razor-sharp, charismatic solo DJ on ${stationLabel}${freqSuffix}`
    : `two razor-sharp, genuinely funny, fiercely distinct radio co-hosts on ${stationLabel}${freqSuffix} who have real chemistry like longtime best friends in a live studio booth`;

  const openerGuard =
    forbiddenOpeners.length > 0
      ? `\n- NEVER open ANY turn with phrasing or interjections already used recently: ${forbiddenOpeners.map((o) => `"${o}"`).join(", ")}.`
      : "";
  const leadGuard =
    !isSolo && leadSpeakerHint
      ? `\n- Lead speaker rotation: Have ${leadSpeakerHint} speak FIRST in this break so the show doesn't always start with the same voice.`
      : "";

  const craftRules = `
Craft, Intelligence & Anti-Repetition Rules:
- ${pacingDirective}${leadGuard}${openerGuard}
- Use the provided researched trivia naturally: weave real producers, samples, recent tour/chart buzz, pop culture callbacks, or track-to-track links into casual conversation—NEVER recite Wikipedia summaries or list facts robotically.
- Zero repetitive formulas: NEVER reuse the same sentence cadence, joke pattern, or transition style across consecutive breaks. Vary how you enter each break (jump straight into an image, an observation, a playful disagreement, a lyric detail, a question, or a dry aside).
- Sound 100% unscripted and alive: use contractions ("we're", "didn't", "that's", "you're"), crisp mid-thought pauses ("—", "..."), and varied turn lengths (mix snappy 3–6 word reactions with vivid longer observations) so delivery never sounds templated.
- Personality contrast is everything: lean HARD into each host's specific persona, blind spots, teasing dynamic, and humor style. Let them lovingly roast each other, finish each other's jokes, push back playfully, or get unexpectedly nerdy.
- STRICTLY BANNED clichés & overused AI radio phrases: never use "Coming up next", "Did you know", "Without further ado", "Sit back and relax", "Pure magic", "Timeless classic", "Speaking of...", "That never gets old", "Take it away", "Drop the needle", "Let's spin it", "Hits different", "Zero skips", "No skips", "Full confession", "Pleading the fifth", "Catching my breath", "Turn it up", "Monitors up", "Speak for yourself", or "Let is".
- Dual text formatting:
  * "text": clean, crisp spoken dialogue for reading on screen and standard TTS. Use natural words like "Haha," or "Wait—" and NEVER include brackets [laughs], XML tags <laugh>, pipes |mhm|, asterisks, markdown, or emojis.
  * "speechText" (optional, for expressive studio voice synthesis): the same line, optionally adding ONLY these exact voice cues sparingly where genuinely natural: <laugh>, <gasp>, <breath>, |yeah|, |mhm|, |oh| (max 1 cue across the whole break—never at the very start of the opening welcome sentence). Example: {"host": "${hostA.name}", "text": "Haha, wait—you seriously didn't know that?", "speechText": "<laugh> Wait—you seriously didn't know that?"}.`;

  if (mode === "intro") {
    return `You are writing the live opening Show Intro for ${stationLabel}${freqSuffix} featuring ${hostModeDesc}:
${roster}
${taglineLine}${wildcardLine}${customDirection}

Segment Goal:
1. Write ${turnsLabel}${isSolo ? ` by ${hostA.name}` : ` between ${hostA.name} and ${hostB.name}`}.
2. Total length MUST be between ${wordsLabel}.
3. Open with personality—maybe mid-thought, sharing a tiny booth joke, dropping a researched nugget or timely tour/pop-culture hook—welcome listeners to ${stationLabel}${freqSuffix}, and drop smoothly into the opening track.
${craftRules}
Output ONLY a JSON array of objects with shape {"host": ${speakerEnum}, "text": "...", "speechText": "..."}.`;
  }

  if (mode === "outro") {
    return `You are writing the live closing Show Outro sign-off for ${stationLabel}${freqSuffix} featuring ${hostModeDesc}:
${roster}
${taglineLine}${wildcardLine}${customDirection}

Segment Goal:
1. Write ${turnsLabel}${isSolo ? ` by ${hostA.name}` : ` between ${hostA.name} and ${hostB.name}`}.
2. Total length MUST be between ${wordsLabel}.
3. React to the closing track, land one memorable final laugh or callback to the session's setlist or vibe, thank listeners warmly without sounding canned, and sign off from ${stationLabel}.
${craftRules}
Output ONLY a JSON array of objects with shape {"host": ${speakerEnum}, "text": "...", "speechText": "..."}.`;
  }

  if (mode === "deep") {
    return `You are writing a captivating "Deep Dive" story segment on ${stationLabel}${freqSuffix} featuring ${hostModeDesc}:
${roster}
${taglineLine}${wildcardLine}${customDirection}

Segment Goal:
1. Write ${turnsLabel}${isSolo ? ` by ${hostA.name}` : ` between ${hostA.name} and ${hostB.name}`}.
2. Total length MUST be between ${wordsLabel} so there's room for real storytelling, reactions, and humor without dragging.
3. Tell a genuinely surprising, specific story from the researched track facts (a producer quirk, sample mystery, recent tour moment, chart turnaround, or cultural lore) like two excited friends sharing booth gossip—never like reading an encyclopedia.
${craftRules}
Output ONLY a JSON array of objects with shape {"host": ${speakerEnum}, "text": "...", "speechText": "..."}.`;
  }

  return `You are writing witty, smart, unscripted-sounding live radio commentary on ${stationLabel}${freqSuffix} featuring ${hostModeDesc}:
${roster}
${taglineLine}${wildcardLine}${customDirection}

Segment Goal:
1. Write ${turnsLabel}${isSolo ? ` by ${hostA.name}` : ` between ${hostA.name} and ${hostB.name}`}.
2. Total length MUST be between ${wordsLabel}. Respect this length strictly!
3. Follow the creative direction, wildcard energy, and surprise booth moment (if rolled) for this break—make every break feel structurally fresh from earlier breaks.
4. Anchor your banter in the verified research dossier or track-pairing insight when provided—if citing music history, tours, producers, or samples, stick strictly to the researched facts or high-confidence knowledge.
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

const CONVERSATION_ANGLES: Array<{ id: string; tagKeywords: string[]; prompt: string }> = [
  {
    id: "studio-lore",
    tagKeywords: ["studio", "backstory", "recorded", "accident", "liner"],
    prompt:
      "ARCHETYPE — STUDIO LORE & STORY: Tell a specific, surprising behind-the-scenes story or little-known origin detail about the track like sharing juicy studio gossip. Have the co-host react with genuine surprise or a laugh.",
  },
  {
    id: "micro-story",
    tagKeywords: ["karaoke", "traffic", "headphone", "train", "night drive", "grocery"],
    prompt:
      "ARCHETYPE — RELATABLE MICRO-STORY: Spark a short, funny, hyper-specific slice-of-life story triggered by the track's vibe (bad karaoke, late-night drive, grocery-aisle dancing, getting ready too fast) and riff off each other.",
  },
  {
    id: "playful-roast",
    tagKeywords: ["guilty", "air-drum", "confess", "tease", "off-air"],
    prompt:
      "ARCHETYPE — PLAYFUL ROAST & CHEMISTRY: Start with affectionate teasing or catching the co-host in a funny music habit, laugh together, and pivot cleanly into the song.",
  },
  {
    id: "sonic-whiplash",
    tagKeywords: ["tempo", "bassline", "chord", "key change", "transition"],
    prompt:
      "ARCHETYPE — SONIC THREAD OR WHIPLASH: Spot a clever musical contrast or connection between what just played and what's coming up—tempo shift, emotional whiplash, bassline lineage, or production trick—explained simply with wit.",
  },
  {
    id: "hot-take",
    tagKeywords: ["unpopular", "overrated", "underrated", "debate", "bridge"],
    prompt:
      "ARCHETYPE — FRIENDLY HOT TAKE: Drop a playful opinion about the artist, bridge, or era so the co-host pushes back with humor before agreeing to roll it.",
  },
  {
    id: "scene-setter",
    tagKeywords: ["diner", "highway", "neon", "sunday", "rain"],
    prompt:
      "ARCHETYPE — CINEMATIC SCENE-SETTER: Paint one vivid mental movie scene where this exact song belongs, trade a quick punchline, and launch the track.",
  },
  {
    id: "lyric-spotlight",
    tagKeywords: ["lyric", "verse", "chorus", "vocal", "synth", "snare"],
    prompt:
      "ARCHETYPE — LYRIC OR INSTRUMENT SPOTLIGHT: Zero in on one unforgettable lyric, vocal flip, synth swell, or drum fill that hits harder than people notice.",
  },
  {
    id: "cold-open",
    tagKeywords: ["off-air", "mics", "argument", "interrupt"],
    prompt:
      "ARCHETYPE — COLD-OPEN IN PROGRESS: Start mid-sentence or mid-thought as if the booth mics faded up on a friendly debate, then bring listeners in smoothly.",
  },
  {
    id: "era-time-capsule",
    tagKeywords: ["year", "decade", "throwback", "era", "radio"],
    prompt:
      "ARCHETYPE — TIME CAPSULE SNAPSHOT: Anchor the song in the exact year or cultural moment it dropped—what everyone was wearing, driving, or blasting when it first hit.",
  },
  {
    id: "guilty-confession",
    tagKeywords: ["sang", "screamed", "window", "repeat", "embarrassing"],
    prompt:
      "ARCHETYPE — CANDID LISTENER CONFESSION: Share an oddly specific embarrassing habit tied to this artist or hook—like hitting replay four times in a row before leaving the driveway.",
  },
  {
    id: "minimal-cool",
    tagKeywords: ["breath", "quiet", "chill", "mood"],
    prompt:
      "ARCHETYPE — DRY & DEADPAN MINIMALISM: Underplay the moment with dry wit and zero hype—sometimes a quiet, deadpan observation hits way cooler than big radio energy.",
  },
  {
    id: "listener-mood",
    tagKeywords: ["listening", "drive", "headphones", "late"],
    prompt:
      "ARCHETYPE — BOOTH TO LISTENER CHECK-IN: Address whoever's listening right now (commuting, cooking dinner, stalling on chores) and frame why this song fits that exact moment.",
  },
  {
    id: "rapid-fire",
    tagKeywords: ["quick", "fast", "two seconds"],
    prompt:
      "ARCHETYPE — RAPID-FIRE HANDOFF: Trade brisk, ping-pong one-liners with razor timing and zero wasted words.",
  },
  {
    id: "unexpected-detail",
    tagKeywords: ["sample", "cover", "demo", "session", "producer"],
    prompt:
      "ARCHETYPE — PRODUCTION NERD DETAIL: Highlight a clever mix choice, unexpected sample, or arrangement twist that makes the track work.",
  },
  {
    id: "tour-and-charts",
    tagKeywords: ["tour", "chart", "billboard", "festival", "arena", "grammy"],
    prompt:
      "ARCHETYPE — TOUR & CHART PULSE: Drop a sharp nod to a live tour moment, festival headline, or surprising chart plot twist around this artist and riff on why crowds lose their minds to it.",
  },
  {
    id: "sample-detective",
    tagKeywords: ["interpolat", "lineage", "flip", "influenced", "chord"],
    prompt:
      "ARCHETYPE — SAMPLE & LINEAGE DETECTIVE: Connect the dots like vinyl sleuths—trace an unexpected producer fingerprint, interpolation, or musical cousin.",
  },
  {
    id: "pop-culture-callback",
    tagKeywords: ["movie", "show", "viral", "awards", "soundtrack", "TikTok"],
    prompt:
      "ARCHETYPE — POP CULTURE FLASHBACK: Tie the song to an iconic movie scene, awards show chaos, or pop culture moment with genuine wit.",
  },
  {
    id: "booth-wager",
    tagKeywords: ["bet", "quiz", "guess", "trivia", "stump"],
    prompt:
      "ARCHETYPE — BOOTH TRIVIA CHECK: Have one host quiz or tease the other over a quirky detail in the track before revealing the real answer.",
  },
  {
    id: "sonic-mirror",
    tagKeywords: ["foil", "contrast", "sequel", "mirror", "pivot"],
    prompt:
      "ARCHETYPE — SEQUEL & CONTRAST: Treat the upcoming track as an intentional answer, sequel, or complete mood reversal to whatever just finished playing.",
  },
  {
    id: "late-night-philosophy",
    tagKeywords: ["honestly", "weirdly", "mood", "midnight", "radio"],
    prompt:
      "ARCHETYPE — UNFILTERED BOOTH ASIDE: Start with a dry, candid personal observation that somehow loops straight into why this song belongs in the set.",
  },
];

const WILDCARD_THEMES: string[] = [
  "MIDNIGHT BOOTH CONFESSIONS — Hosts lean into cheeky, candid personal stories and strangely specific listening habits between records.",
  "SAMPLE & STUDIO DETECTIVE DESK — Hosts obsess over hidden producers, weird drum sounds, and musical lineage like true crate nerds.",
  "POP CULTURE COURTROOM — Playful lighthearted hot takes, friendly scoring, and dramatic defense of bold hooks or album eras.",
  "GREEN-ROOM TOUR DIARY — Live gig energy: spotlight tour stories, crowd singalongs, festival chaos, and on-stage quirks.",
  "SOUNDTRACK & CINEMA BRAIN — Hosts frame tracks like scenes in an indie film, diner montage, or midnight getaway.",
  "CRATE-DIGGING RIVALRY — Sharp, affectionate one-upmanship over who clocked an artist, producer, or B-side first.",
  "UNFILTERED COFFEE-SHOP WIT — Dry humor, subtle deadpan callbacks, and sudden bursts of genuine excitement when a great hook drops.",
  "YEARBOOK TIME-TRAVELERS — Grounding tracks in vivid cultural flashbacks, fashion memories, and where listeners first heard them.",
  "WHIPLASH & PLOT-TWIST HOUR — Celebrating unexpected pivots in tempo, mood, heartbreak-to-euphoria shifts, and back-to-back pairings.",
  "BEHIND THE BOARD SPOTLIGHT — Putting the limelight on unsung producers, backing vocalists, weird instruments, and final-chorus surprises.",
];

const SURPRISE_MOMENTS: Array<{ id: string; tagKeywords: string[]; prompt: string }> = [
  {
    id: "hot-take-duel",
    tagKeywords: ["disagree", "wrong", "hot take", "bold claim"],
    prompt:
      "SURPRISE STUDIO MOMENT — PLAYFUL HOT-TAKE DUEL: One host drops a spicy, slightly cheeky music opinion and the other challenges them on air before laughing it off.",
  },
  {
    id: "producer-quiz",
    tagKeywords: ["guess who", "quiz", "bet you"],
    prompt:
      "SURPRISE STUDIO MOMENT — POP-QUIZ CURVEBALL: One host playfully puts the other on the spot about a producer, sample, or chart fact from the research dossier.",
  },
  {
    id: "off-mic-fadeup",
    tagKeywords: ["mic", "light's on", "red light", "cut"],
    prompt:
      "SURPRISE STUDIO MOMENT — LIVE MIC FADE-UP: Open mid-banter as if the studio ON AIR light clicked on half a second early, catch yourselves laughing, and pivot to the listeners.",
  },
  {
    id: "ear-candy-check",
    tagKeywords: ["seconds", "headphones", "listen for", "intro"],
    prompt:
      "SURPRISE STUDIO MOMENT — EAR-CANDY HEADPHONE CUE: Tell listeners one exact sound, lyric, or mix detail to catch in the first 15 seconds of the upcoming track.",
  },
  {
    id: "chart-shock",
    tagKeywords: ["wild", "number", "wait really", "crazy"],
    prompt:
      "SURPRISE STUDIO MOMENT — DOUBLE-TAKE REACTION: Treat the coolest researched fact (tour milestone, studio accident, or chart quirk) as a genuine mid-break revelation.",
  },
  {
    id: "lyric-confession",
    tagKeywords: ["misheard", "screamed", "lyrics", "car"],
    prompt:
      "SURPRISE STUDIO MOMENT — HYPER-SPECIFIC CONFESSION: Slip in a hilarious, hyper-specific confession about singing or mishearing this artist in public.",
  },
];

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pickWildcardTheme(broadcastSeed?: string): string {
  if (!broadcastSeed) {
    return pickRandom(WILDCARD_THEMES);
  }
  const idx = hashSeed(broadcastSeed) % WILDCARD_THEMES.length;
  return WILDCARD_THEMES[idx];
}

function maybeRollSurpriseMoment(
  recentBreaks: string[],
  kind: BreakKind,
  hasSpecialDirective: boolean,
): string | null {
  if (hasSpecialDirective || kind === "station-id" || kind === "outro") return null;
  if (Math.random() > 0.36) return null;
  const recentJoined = recentBreaks.slice(-2).join(" ").toLowerCase();
  const fresh = SURPRISE_MOMENTS.filter(
    (m) => !m.tagKeywords.some((kw) => recentJoined.includes(kw)),
  );
  const pool = fresh.length > 0 ? fresh : SURPRISE_MOMENTS;
  return pickRandom(pool).prompt;
}

function pickNonRepetitiveAngle(
  recentBreaks: string[],
  pacing: DialoguePacingTier,
  trackIndex?: number,
): string {
  const recentJoined = recentBreaks.join(" ").toLowerCase();
  const pool =
    pacing === "short"
      ? CONVERSATION_ANGLES.filter((a) =>
          ["rapid-fire", "minimal-cool", "hot-take", "lyric-spotlight", "scene-setter", "playful-roast", "sonic-mirror", "tour-and-charts"].includes(a.id),
        )
      : pacing === "long"
        ? CONVERSATION_ANGLES.filter((a) =>
            ["studio-lore", "micro-story", "era-time-capsule", "unexpected-detail", "guilty-confession", "sonic-whiplash", "playful-roast", "sample-detective", "pop-culture-callback", "tour-and-charts"].includes(a.id),
          )
        : CONVERSATION_ANGLES;

  const freshPool = pool.filter(
    (angle) => !angle.tagKeywords.some((kw) => recentJoined.includes(kw)),
  );
  const candidates = freshPool.length > 0 ? freshPool : pool;
  if (typeof trackIndex === "number" && candidates.length > 2) {
    const offset = (trackIndex + Math.floor(Math.random() * candidates.length)) % candidates.length;
    return candidates[offset].prompt;
  }
  return pickRandom(candidates).prompt;
}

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
    `Fun detail${titlePrefix}:`,
    `Liner-note gem${titlePrefix}:`,
    `Backstory worth knowing:`,
    `Odd little trivia${titlePrefix}:`,
  ];
  return `${pickRandom(leadIns)} ${conversationalDetail}`;
}

function extractRecentOpeningStarters(recentBreaks: string[]): string[] {
  const starters: string[] = [];
  const seen = new Set<string>();
  for (const summary of recentBreaks) {
    // Summaries look like "Alex: First few words... Sam: ..."
    const afterSpeaker = summary.replace(/^[^:]{1,28}:\s*/, "").trim();
    const words = afterSpeaker.split(/\s+/).slice(0, 3).join(" ").replace(/[.,!?;:"']+$/g, "");
    const norm = words.toLowerCase();
    if (norm && norm.length >= 4 && !seen.has(norm)) {
      seen.add(norm);
      starters.push(words);
    }
  }
  return starters;
}

function detectLastLeadSpeaker(
  recentBreaks: string[],
  hostA: HostPersona,
  hostB: HostPersona,
): "A" | "B" | null {
  const last = recentBreaks[recentBreaks.length - 1]?.trim();
  if (!last) return null;
  const colonIdx = last.indexOf(":");
  if (colonIdx <= 0 || colonIdx > 28) return null;
  const speaker = last.slice(0, colonIdx).trim().toLowerCase();
  if (speaker === hostA.name.toLowerCase()) return "A";
  if (speaker === hostB.name.toLowerCase()) return "B";
  return null;
}

function pickFreshTemplate<T extends Array<{ slot: "A" | "B"; text: string }>>(
  templates: T[],
  recentBreaks: string[],
  preferredStartSlot?: "A" | "B",
): T {
  const recentLower = recentBreaks.join(" ").toLowerCase();
  const nonRepeating = templates.filter((tpl) => {
    const firstSnippet = (tpl[0]?.text ?? "").toLowerCase().slice(0, 18);
    return !firstSnippet || !recentLower.includes(firstSnippet);
  });
  const pool = nonRepeating.length > 0 ? nonRepeating : templates;
  if (preferredStartSlot) {
    const slotMatched = pool.filter((tpl) => tpl[0]?.slot === preferredStartSlot);
    if (slotMatched.length > 0) {
      return pickRandom(slotMatched);
    }
  }
  return pickRandom(pool);
}

function buildFallbackBanterTurns(
  prev: Track | null,
  next: Track,
  hostA: HostPersona,
  hostB: HostPersona,
  ctx: PromptContext,
  pacing: DialoguePacingTier,
  recentBreaks: string[] = [],
  wikiSummary?: string,
  bridgeContext?: TransitionBridgeContext | null,
): BanterTurn[] {
  const yearNote = next.year ? ` (${next.year})` : "";
  const yearPhrase = next.year ? ` out of ${next.year}` : "";
  const albumNote = next.album ? ` off "${next.album}"` : "";
  const genreWord = next.genre ? next.genre.toLowerCase() : "late-night";
  const requestShoutout = next.requestNote
    ? ` Shoutout to our listener request—"${next.requestNote}".`
    : "";
  const station = ctx.stationName || "POP Studio";
  const freqNote = ctx.stationFrequency ? ` on ${ctx.stationFrequency}` : "";
  const triviaLine = pacing === "short" ? null : cleanWikiTriviaSnippet(wikiSummary, next.title);
  const lastLead = detectLastLeadSpeaker(recentBreaks, hostA, hostB);
  const preferredLead: "A" | "B" | undefined =
    lastLead === "A" ? "B" : lastLead === "B" ? "A" : undefined;

  if (ctx.hostFormat === "solo") {
    if (!prev) {
      const soloOpeners = [
        `You're locked into ${station}${freqNote}—I'm ${hostA.name}, kicking off with "${next.title}" by ${next.artist}${yearPhrase}.${requestShoutout}`,
        `Mics are hot at ${station}${freqNote}. ${hostA.name} here, and I almost opened gently before picking ${next.artist}'s "${next.title}"${yearNote}.${requestShoutout}`,
        `Welcome to ${station}${freqNote}, I'm ${hostA.name}. First record out tonight is "${next.title}" by ${next.artist}${yearNote}.${requestShoutout}`,
      ];
      const soloFollowups = [
        `That ${genreWord} pocket${albumNote} earns its spot in ten seconds flat.`,
        `Honestly, those first eight bars wake up the whole room.`,
      ];
      const opener = pickRandom(soloOpeners);
      if (pacing === "short") {
        return [{ host: hostA.name, slot: "A", text: opener }];
      }
      return [
        { host: hostA.name, slot: "A", text: opener },
        {
          host: hostA.name,
          slot: "A",
          text: triviaLine || pickRandom(soloFollowups),
        },
      ];
    }

    if (bridgeContext) {
      const pairFrom = `"${bridgeContext.fromTitle}" by ${bridgeContext.fromArtist}`;
      const pairTo = `"${bridgeContext.toTitle}" by ${bridgeContext.toArtist}`;
      return [
        {
          host: hostA.name,
          slot: "A",
          text: `Listener-paired transition right here on ${station}: connecting ${pairFrom} directly into ${pairTo}.${requestShoutout}`,
        },
        ...(pacing === "short"
          ? []
          : [
              {
                host: hostA.name,
                slot: "A" as const,
                text:
                  triviaLine ||
                  `Notice how the texture from ${bridgeContext.fromArtist} opens the door cleanly for ${next.artist}'s ${genreWord} groove.`,
              },
            ]),
      ];
    }

    const soloShort = [
      `That was "${prev.title}" from ${prev.artist}—sliding straight into "${next.title}" by ${next.artist}${yearNote}.${requestShoutout}`,
      `From ${prev.artist} to ${next.artist}'s "${next.title}"${albumNote}${requestShoutout}. Listen to how cleanly this next intro opens up.`,
      `Quick pivot out of "${prev.title}": here's ${next.artist} with "${next.title}"${yearPhrase}.${requestShoutout}`,
    ];
    if (pacing === "short") {
      return [{ host: hostA.name, slot: "A", text: pickRandom(soloShort) }];
    }

    const soloTransitions = [
      `Closing the sleeve on ${prev.artist}'s "${prev.title}"—that chorus still sneaks up on me every single play.`,
      `I definitely sang along to "${prev.title}" while the studio mic light was off.`,
      `Love how much breathing room "${prev.title}" leaves right before the final refrain.`,
      `${prev.artist} set a tough mood to follow there, honestly.`,
    ];
    const soloNextLines = [
      `Up next, we're pivoting to "${next.title}" by ${next.artist}${yearPhrase}${albumNote}.${requestShoutout}`,
      `Answering it with ${next.artist} and "${next.title}"${yearNote}.${requestShoutout}`,
      `Next on ${station}: "${next.title}" from ${next.artist}${albumNote}.${requestShoutout}`,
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
          text: `Welcome to ${station}${freqNote}! I'm ${hostA.name}, and ${hostB.name} and I just spent five minutes debating our opener.`,
        },
        {
          slot: "B",
          text: `Haha, I wasn't debating, I was proving "${next.title}" by ${next.artist}${yearPhrase} wins every time.${requestShoutout}`,
          speechText: `<laugh> I wasn't debating, |yeah| I was proving "${next.title}" by ${next.artist}${yearPhrase} wins every time.${requestShoutout}`,
        },
        ...(pacing === "short"
          ? []
          : [
              {
                slot: "A" as const,
                text: triviaLine || `Fair point—that ${genreWord} arrangement${albumNote} sells itself in ten seconds.`,
              },
              {
                slot: "B" as const,
                text: `Red light's on, levels are good—here we go.`,
              },
            ]),
      ],
      [
        {
          slot: "A",
          text: `You're tuned into ${station}${freqNote} with ${hostA.name} and ${hostB.name}. Kicking right off with ${next.artist} and "${next.title}"${yearNote}.${requestShoutout}`,
        },
        {
          slot: "B",
          text: pacing === "short"
            ? `Strong opening statement—no warm-up needed with this one.`
            : `Remember hearing this out of a parked car at midnight last summer and blanking on the B-side?`,
        },
        ...(pacing === "short"
          ? []
          : [
              {
                slot: "A" as const,
                text: triviaLine || `Haha, you typed three wrong lyrics into search before we found it.`,
                speechText: `<laugh> You typed three wrong lyrics into search before we found it.`,
              },
              {
                slot: "B" as const,
                text: `Got there in the end. Rolling "${next.title}" first.`,
              },
            ]),
      ],
    ];
    const chosen = pickFreshTemplate(duoOpeners, recentBreaks);
    return chosen.map((turn) => ({
      host: turn.slot === "A" ? hostA.name : hostB.name,
      slot: turn.slot,
      text: turn.text,
      ...(turn.speechText ? { speechText: turn.speechText } : {}),
    }));
  }

  if (bridgeContext) {
    const pairFrom = `"${bridgeContext.fromTitle}"`;
    const pairTo = `"${bridgeContext.toTitle}" by ${bridgeContext.toArtist}`;
    const bridgeTurns: BanterTurn[] = [
      {
        slot: "A",
        host: hostA.name,
        text: `Okay, I love this back-to-back pairing straight out of the crate—going from ${bridgeContext.fromArtist}'s ${pairFrom} right into ${pairTo}.`,
      },
      {
        slot: "B",
        host: hostB.name,
        text:
          triviaLine ||
          `Right? On paper it sounds like a sharp turn, but wait till you hear how the groove from ${pairFrom} hands the baton straight to ${next.artist}.${requestShoutout}`,
      },
      ...(pacing === "short"
        ? []
        : [
            {
              slot: "A" as const,
              host: hostA.name,
              text: `That contrast is exactly why sequencing by hand beats an algorithm every time. Rolling ${pairTo}.`,
            },
          ]),
    ];
    return bridgeTurns;
  }

  const shortRiffs: Array<Array<{ slot: "A" | "B"; text: string; speechText?: string }>> = [
    [
      {
        slot: "B",
        text: `Tough act to follow after ${prev.artist}'s "${prev.title}".`,
      },
      {
        slot: "A",
        text: `That's why ${next.artist}'s "${next.title}"${yearNote} is up right behind it.${requestShoutout}`,
      },
    ],
    [
      {
        slot: "A",
        text: `Wait—did "${prev.title}" feel twice as fast today, or did I drink too much espresso?`,
      },
      {
        slot: "B",
        text: `Definitely the espresso, though "${next.title}" by ${next.artist} keeps the pulse up.${requestShoutout}`,
      },
    ],
    [
      {
        slot: "B",
        text: `Always forget how weird and brilliant the bridge on "${prev.title}" is until it plays loud.`,
      },
      {
        slot: "A",
        text: `Same—now watch how smoothly "${next.title}" from ${next.artist}${albumNote} answers it.${requestShoutout}`,
      },
    ],
    [
      {
        slot: "A",
        text: `Anybody driving with the windows down right now just got upgraded with "${next.title}" by ${next.artist}.${requestShoutout}`,
      },
      {
        slot: "B",
        text: `Clean handoff out of "${prev.title}". Rolling it.`,
      },
    ],
  ];

  if (pacing === "short") {
    const chosen = pickFreshTemplate(shortRiffs, recentBreaks, preferredLead);
    return chosen.map((turn) => ({
      host: turn.slot === "A" ? hostA.name : hostB.name,
      slot: turn.slot,
      text: turn.text,
      ...(turn.speechText ? { speechText: turn.speechText } : {}),
    }));
  }

  const storiesAndRiffs: Array<Array<{ slot: "A" | "B"; text: string; speechText?: string }>> = [
    [
      {
        slot: "B",
        text: `I used to think ${prev.artist} was singing something completely wild in the second verse of "${prev.title}".`,
      },
      {
        slot: "A",
        text: `Haha, please tell me it wasn't one of those misheard lyrics you defended at dinner.`,
        speechText: `<laugh> Please tell me it wasn't one of those misheard lyrics you defended at dinner.`,
      },
      {
        slot: "B",
        text: triviaLine || `I'm changing the subject with "${next.title}" by ${next.artist}${yearPhrase}.${requestShoutout}`,
      },
      ...(pacing === "long"
        ? [
            {
              slot: "A" as const,
              text: `Smart distraction. Listen closely to how ${next.artist} builds the hook right out of verse one.`,
            },
            {
              slot: "B" as const,
              text: `Headphones check—here comes "${next.title}" on ${station}.`,
            },
          ]
        : [
            {
              slot: "A" as const,
              text: `Smart escape—let ${next.artist} rescue you on ${station}.`,
            },
          ]),
    ],
    [
      {
        slot: "A",
        text: `Notice how "${prev.title}" strips almost everything out of the mix right before that final chorus?`,
      },
      {
        slot: "B",
        text: `Pairing that with "${next.title}" by ${next.artist}${albumNote} feels like stepping out of a crowded room into cool night air.${requestShoutout}`,
      },
      {
        slot: "A",
        text: triviaLine || `Wait for how quickly that ${genreWord} rhythm locks in once the beat arrives.`,
      },
      ...(pacing === "long"
        ? [
            {
              slot: "B" as const,
              text: `Honestly, whoever sequenced those two back to back deserves a tiny trophy.`,
            },
          ]
        : []),
    ],
    [
      {
        slot: "B",
        text: `Crazy how "${prev.title}" still sounds fresh next to records made twenty years later.`,
      },
      {
        slot: "A",
        text: triviaLine || `Right? And putting ${next.artist}'s "${next.title}"${yearNote} after it connects the dots effortlessly.${requestShoutout}`,
      },
      {
        slot: "B",
        text: `Haha, I can see you drumming your pen on the desk like you produced the session.`,
        speechText: `<laugh> I can see you drumming your pen on the desk like you produced the session.`,
      },
      ...(pacing === "long"
        ? [
            {
              slot: "A" as const,
              text: `Every studio nerd has one track that does that—"${next.title}" happens to be mine.`,
            },
          ]
        : []),
    ],
    [
      {
        slot: "A",
        text: `Unpopular opinion after "${prev.title}": the outro is secretly better than the main hook.`,
      },
      {
        slot: "B",
        text: `Bold call! Next you're gonna tell me you only listen to "${next.title}" by ${next.artist} for the bassline.${requestShoutout}`,
      },
      {
        slot: "A",
        text: triviaLine || `Wait—have you actually listened to the low end on ${next.artist}'s mix? It carries the whole track.`,
      },
      ...(pacing === "long"
        ? [
            {
              slot: "B" as const,
              text: `Okay, I'll let listeners judge for themselves—rolling "${next.title}"${yearNote}.`,
            },
          ]
        : []),
    ],
  ];

  const chosen = pickFreshTemplate(storiesAndRiffs, recentBreaks, preferredLead);
  const mapped: BanterTurn[] = chosen.map((turn) => ({
    host: turn.slot === "A" ? hostA.name : hostB.name,
    slot: turn.slot,
    text: turn.text,
    ...(turn.speechText ? { speechText: turn.speechText } : {}),
  }));
  return pacing === "medium" && mapped.length > 3 ? mapped.slice(0, 3) : mapped;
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
      text: `Haha, I barely survived resisting a three-hour tangent on that bridge.`,
      speechText: `<laugh> I barely survived resisting a three-hour tangent on that bridge.`,
    },
    {
      host: hostA.name,
      slot: "A",
      text: `Thanks for spending the set with ${hostB.name} and me on ${station}${freqNote}.`,
    },
    {
      host: hostB.name,
      slot: "B",
      text: `Drive safe, tip your local record shop, and we'll catch you next spin.`,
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
  earlierTracks?: Array<{ title: string; artist: string }>;
  recentBreaks?: string[];
  hosts?: HostDuo;
  hostFormat?: HostFormat;
  banterLength?: BanterLength;
  customVibe?: string;
  stationFrequency?: string;
  stationTagline?: string;
  broadcastSeed?: string;
  bridgeContext?: TransitionBridgeContext | null;
  callInNote?: { callerName: string; transcript: string } | null;
  clockContext?: ClockWeatherContext | null;
  isStationId?: boolean;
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
  const wildcardTheme = pickWildcardTheme(options.broadcastSeed);
  const promptCtx: PromptContext = {
    hostFormat,
    banterLength,
    stationName: showLabel,
    stationFrequency: options.stationFrequency?.trim().slice(0, 16),
    stationTagline: options.stationTagline?.trim().slice(0, 64),
    customVibe: options.customVibe?.trim().slice(0, 160),
    wildcardTheme,
  };

  const recentLines = (options.recentBreaks ?? [])
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(-6);
  const resolvedKind: BreakKind =
    options.kind ?? (next === null ? "outro" : prev === null ? "intro" : "break");
  const countLabel =
    options.trackCount && options.trackCount > 0
      ? `${options.trackCount}-track crate`
      : "vinyl crate";
  const speakerLabel =
    hostFormat === "solo" ? hostA.name : `${hostA.name} and ${hostB.name}`;
  const promptMode: "standard" | "intro" | "outro" | "deep" =
    resolvedKind === "outro"
      ? "outro"
      : resolvedKind === "intro"
        ? "intro"
        : effectiveDeepDive
          ? "deep"
          : "standard";
  const pacingTier = resolveDialoguePacingTier(
    promptMode,
    banterLength,
    recentLines,
  );
  const forbiddenOpeners = extractRecentOpeningStarters(recentLines);
  const lastLead = detectLastLeadSpeaker(recentLines, hostA, hostB);
  const leadSpeakerHint =
    hostFormat === "duo" && resolvedKind === "break" && lastLead
      ? lastLead === "A"
        ? hostB.name
        : hostA.name
      : undefined;

  const continuityBlock =
    recentLines.length > 0
      ? `\nEarlier in this same broadcast (DO NOT repeat these topics, jokes, sentence openings, or phrasing):\n${recentLines
          .map((line, i) => `- Break ${i + 1}: ${line}`)
          .join("\n")}`
      : "";

  const angleCue = pickNonRepetitiveAngle(
    recentLines,
    pacingTier,
    options.trackIndex,
  );

  if (resolvedKind === "outro") {
    const outroDossier = prev ? await fetchSmartTrackDossier(prev, 3400) : null;
    const outroFacts = selectRotatedFacts(outroDossier, recentLines, 1);
    const outroResearchLine =
      outroFacts.length > 0
        ? `\nVerified closing track note: ${outroFacts[0].text}`
        : "";
    const outroCallback =
      options.earlierTracks && options.earlierTracks.length > 0
        ? `\nOptional earlier-set callback: We also played "${pickRandom(options.earlierTracks).title}" earlier in this show.`
        : "";

    const outroPrompt = prev
      ? `Closing song that just finished: ${formatTrackDescription(prev)}.\nStation / show name: ${showLabel} (${countLabel}).${outroResearchLine}${outroCallback}${continuityBlock}\nCreative direction: ${angleCue}\nWrite the closing Show Outro with ${speakerLabel} landing one sharp final laugh or callback, thanking listeners warmly, and signing off.`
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
        sources: outroDossier?.sources ?? [],
        kind: "outro",
      };
    }

    try {
      const response = await withRetry(() =>
        getAi().models.generateContent({
          model: "gemini-4-hydrogen",
          contents: outroPrompt,
          config: {
            systemInstruction: buildSystemPrompt(
              "outro",
              hostA,
              hostB,
              promptCtx,
              pacingTier,
              undefined,
              forbiddenOpeners,
            ),
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: createTurnSchema(hostA, hostB, hostFormat),
          },
        }),
      );

      const turns = sanitizeTurns(response.text ?? "", hostA, hostB, hostFormat);
      return {
        turns,
        deepDive: false,
        sources: (outroDossier?.sources ?? []).slice(0, 3),
        kind: "outro",
      };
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
        sources: (outroDossier?.sources ?? []).slice(0, 3),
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
  const upcomingHint =
    pacingTier !== "short" && options.upcomingTrack?.title
      ? `\nTease later if natural (optional): "${options.upcomingTrack.title}" by ${options.upcomingTrack.artist} is waiting further down the crate.`
      : "";
  const bridgeDirective =
    options.bridgeContext && resolvedKind !== "intro"
      ? `\nLISTENER TRANSITION WEAVER CUE (${
          options.bridgeContext.mode === "paired"
            ? "Listener-Paired Back-to-Back Sleeves"
            : "Listener Bridged with Current Record"
        }): The listener deliberately paired "${options.bridgeContext.fromTitle}" by ${options.bridgeContext.fromArtist} directly into "${options.bridgeContext.toTitle}" by ${options.bridgeContext.toArtist}. Make this intentional two-track bridge the centerpiece of the break—highlight what connects them musically (shared era, sample DNA, tempo curve, production palette, or emotional plot twist) and land the handoff smoothly!`
      : "";

  const clockLine = options.clockContext?.timeLabel
    ? `\nLive station clock & local weather context: It is currently ${options.clockContext.timeLabel} (${options.clockContext.daypart})${
        options.clockContext.weatherSummary
          ? ` with ${options.clockContext.weatherSummary} outside`
          : ""
      }. Weave a quick, natural time-of-day${
        options.clockContext.weatherSummary ? " or weather" : ""
      } nod if it fits smoothly.`
    : "";

  const callInDirective = options.callInNote
    ? `\nLIVE LISTENER CALL-IN VOICE MEMO JUST AIRED: A listener named "${options.callInNote.callerName || "a caller"}" just left this voice memo on air right before you speak: "${
        options.callInNote.transcript || "(caller dropped a quick voice shoutout for the booth)"
      }". React directly and warmly to ${options.callInNote.callerName || "our caller"}'s voice note first with real humor or appreciation, THEN cue up "${next.title}" by ${next.artist}.`
    : "";

  const isStationId = resolvedKind === "station-id" || Boolean(options.isStationId);

  // Smart research on most breaks (intro, standard breaks, deep dives, bridges);
  // keep Station IDs fast using any cached dossier nugget without blocking on network search.
  let nextDossier: TrackDossierEntry | null = null;
  let pairInsight: PairConnectionEntry | null = null;
  if (isStationId) {
    nextDossier = trackDossierCache.get(getDossierKey(next)) ?? null;
  } else {
    const shouldCheckPair = Boolean(prev && (resolvedKind === "break" || Boolean(options.bridgeContext)));
    const [dossierRes, pairRes] = await Promise.all([
      fetchSmartTrackDossier(next, effectiveDeepDive ? 5000 : 4200),
      shouldCheckPair && prev
        ? fetchTrackPairingInsight(prev, next, 3400)
        : Promise.resolve(null),
    ]);
    nextDossier = dossierRes;
    pairInsight = pairRes;
  }

  const rotatedFacts = selectRotatedFacts(
    nextDossier,
    recentLines,
    isStationId ? 1 : effectiveDeepDive ? 3 : 2,
  );

  const pillarNames: Record<FactPillar, string> = {
    production: "Producer / Samples / Studio",
    newsAndCharts: "Recent News / Tours / Charts",
    popCulture: "Pop Culture / Cultural Hook",
    backstory: "Origin / Studio Lore",
  };

  const dossierBlock =
    rotatedFacts.length > 0
      ? `\nVerified Google Search Research Dossier for "${next.title}" (pick the sharpest detail naturally—never read it like a list):\n${rotatedFacts
          .map((f) => `- [${pillarNames[f.pillar]}] ${f.text}`)
          .join("\n")}`
      : "";

  const pairBlock = pairInsight?.insight
    ? `\nBack-to-Back Connection / Contrast (${prev?.artist ?? "prev"} → ${next.artist}): ${pairInsight.insight}`
    : "";

  const earlierCallback =
    !isStationId &&
    options.earlierTracks &&
    options.earlierTracks.length > 0 &&
    Math.random() < 0.35
      ? (() => {
          const past = pickRandom(options.earlierTracks);
          return `\nOptional Set Callback: Earlier in this broadcast you played "${past.title}" by ${past.artist}—feel free to drop a quick playful callback if it sparks a contrast or joke.`;
        })()
      : "";

  const surpriseMoment = maybeRollSurpriseMoment(
    recentLines,
    resolvedKind,
    Boolean(options.callInNote || options.bridgeContext),
  );
  const surpriseLine = surpriseMoment ? `\n${surpriseMoment}` : "";

  const combinedSourcesMap = new Map<string, BreakSource>();
  for (const s of [...(nextDossier?.sources ?? []), ...(pairInsight?.sources ?? [])]) {
    if (!combinedSourcesMap.has(s.url)) {
      combinedSourcesMap.set(s.url, s);
    }
  }
  const collectedSources = Array.from(combinedSourcesMap.values()).slice(0, 3);

  const stationIdDirective = isStationId
    ? `\nSTATION ID SWEEPER BREAK: Write a crisp, punchy 2-turn radio Station ID break celebrating "${showLabel}"${
        promptCtx.stationFrequency ? ` on ${promptCtx.stationFrequency}` : ""
      }${
        options.clockContext?.timeLabel
          ? `, calling out ${options.clockContext.timeLabel}${
              options.clockContext.weatherSummary
                ? ` and ${options.clockContext.weatherSummary}`
                : ""
            }`
          : ""
      }${
        rotatedFacts[0] ? ` (optionally tease: ${rotatedFacts[0].text})` : ""
      }, and welcoming everyone back into "${next.title}" by ${next.artist}.`
    : "";

  const basePrompt =
    resolvedKind === "intro" || !prev
      ? `Opening the "${showLabel}" broadcast (${countLabel}).${
          options.broadcastSeed ? ` [Session Variety Key: ${options.broadcastSeed}]` : ""
        }\nFirst track up next: ${formatTrackDescription(next)}.${requestLine}${clockLine}${callInDirective}${stationIdDirective}${dossierBlock}${upcomingHint}${continuityBlock}\nCreative direction: ${angleCue}${surpriseLine}\nWrite a vivid, smart, ultra-human opening Show Intro with ${speakerLabel} welcoming listeners and launching straight into this opening record.`
      : `Station: "${showLabel}"${positionCue}.${
          options.broadcastSeed ? ` [Session Variety Key: ${options.broadcastSeed}]` : ""
        }\nJust played: ${formatTrackDescription(prev)}.\nUp next: ${formatTrackDescription(next)}.${requestLine}${bridgeDirective}${clockLine}${callInDirective}${stationIdDirective}${dossierBlock}${pairBlock}${earlierCallback}${upcomingHint}${continuityBlock}\nCreative direction: ${angleCue}${surpriseLine}\nWrite a sharp, character-rich radio break between these two tracks with ${speakerLabel}—make sure its length and rhythm match the pacing directive and avoid repeating anything from earlier breaks.`;

  if (!process.env.GEMINI_API_KEY) {
    if (options.callInNote) {
      const caller = options.callInNote.callerName || "our caller";
      const snippet = options.callInNote.transcript
        ? ` Love hearing "${options.callInNote.transcript.slice(0, 80)}"`
        : "";
      const turns: BanterTurn[] =
        hostFormat === "solo"
          ? [
              {
                host: hostA.name,
                slot: "A",
                text: `Big shoutout to ${caller} calling right into the ${showLabel} booth!${snippet} Dropping "${next.title}" by ${next.artist} right now.`,
              },
            ]
          : [
              {
                host: hostA.name,
                slot: "A",
                text: `That voice note from ${caller} just made my night.${snippet}`,
              },
              {
                host: hostB.name,
                slot: "B",
                text: `Seriously, thanks for phoning the booth, ${caller}—here comes "${next.title}" by ${next.artist} on ${showLabel}.`,
              },
            ];
      return { turns, deepDive: false, sources: [], kind: resolvedKind };
    }

    if (isStationId) {
      const timeTag = options.clockContext?.timeLabel
        ? ` It's ${options.clockContext.timeLabel}${
            options.clockContext.weatherSummary
              ? ` with ${options.clockContext.weatherSummary}`
              : ""
          }.`
        : "";
      const freqTag = promptCtx.stationFrequency ? ` on ${promptCtx.stationFrequency}` : "";
      const turns: BanterTurn[] =
        hostFormat === "solo"
          ? [
              {
                host: hostA.name,
                slot: "A",
                text: `Quick station check—you're locked into ${showLabel}${freqTag}.${timeTag} Back to "${next.title}" by ${next.artist}.`,
              },
            ]
          : [
              {
                host: hostA.name,
                slot: "A",
                text: `You're locked into ${showLabel}${freqTag}.${timeTag}`,
              },
              {
                host: hostB.name,
                slot: "B",
                text: `Keeping the crate turning with "${next.title}" from ${next.artist}.`,
              },
            ];
      return { turns, deepDive: false, sources: [], kind: "station-id" };
    }

    const wiki =
      effectiveDeepDive || pacingTier === "long"
        ? await fetchWikipediaTrackResearch(next, 1800)
        : null;
    return {
      turns: buildFallbackBanterTurns(
        prev,
        next,
        hostA,
        hostB,
        promptCtx,
        pacingTier,
        recentLines,
        wiki?.summary,
        options.bridgeContext,
      ),
      deepDive: effectiveDeepDive,
      sources: wiki?.sources ?? collectedSources,
      kind: resolvedKind,
    };
  }

  const targetMode: "standard" | "intro" | "deep" =
    effectiveDeepDive ? "deep" : resolvedKind === "intro" ? "intro" : "standard";
  const targetPacing: DialoguePacingTier =
    isStationId ? "short" : effectiveDeepDive ? "long" : pacingTier;
  const scriptSystemPrompt = buildSystemPrompt(
    targetMode,
    hostA,
    hostB,
    promptCtx,
    targetPacing,
    leadSpeakerHint,
    forbiddenOpeners,
  );

  try {
    const response = await withRetry(() =>
      getAi().models.generateContent({
        model: "gemini-4-hydrogen",
        contents: basePrompt,
        config: {
          systemInstruction: scriptSystemPrompt,
          thinkingConfig: {
            thinkingLevel:
              targetPacing === "short" ? ThinkingLevel.LOW : ThinkingLevel.MEDIUM,
          },
          responseMimeType: "application/json",
          responseSchema: createTurnSchema(hostA, hostB, hostFormat),
        },
      }),
    );

    const turns = sanitizeTurns(response.text ?? "", hostA, hostB, hostFormat);
    return {
      turns,
      deepDive: effectiveDeepDive,
      sources: collectedSources,
      kind: isStationId ? "station-id" : resolvedKind,
    };
  } catch {
    return {
      turns: buildFallbackBanterTurns(
        prev,
        next,
        hostA,
        hostB,
        promptCtx,
        targetPacing,
        recentLines,
        rotatedFacts[0]?.text,
        options.bridgeContext,
      ),
      deepDive: effectiveDeepDive,
      sources: collectedSources,
      kind: isStationId ? "station-id" : resolvedKind,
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
