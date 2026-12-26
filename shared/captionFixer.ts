/**
 * Caption Doctor: rule-based clean-up for captions from any source (Whisper,
 * Gemini, an imported SRT or hand-typed text). No AI is involved: every fix is
 * a plain rule, so the result is predictable and runs instantly offline.
 *
 * Fixes, in order:
 *  1. text: trims spaces, drops non-speech tags like [Music], removes filler
 *     words and stutters, tidies punctuation and casing, applies the user's
 *     dictionary, and can mask swear words;
 *  2. timing: sorts, removes overlaps, enforces a minimum and maximum
 *     on-screen time, and closes flicker gaps;
 *  3. length: splits captions that are too long and merges ones that flash
 *     by too quickly.
 */

import { joinText } from "../src/lib/captionGrouping";
import { captionTokens, mergeWordTimes, realignWords, type WordTime } from "./karaoke";

export interface FixableCaption {
  id?: string;
  text: string;
  start: number;
  end: number;
  /** when each word is spoken; kept in step with splits, merges and edits */
  words?: WordTime[];
}

export interface FixOptions {
  /** remove "um", "uh" and similar (default true) */
  removeFillers?: boolean;
  /** "I I think" → "I think" (default true) */
  removeStutters?: boolean;
  /** capitalise sentence starts and a lone "i" (default true) */
  fixCasing?: boolean;
  /** collapse "!!!", remove spaces before punctuation (default true) */
  fixPunctuation?: boolean;
  /** replace swear words with asterisks (default false) */
  maskProfanity?: boolean;
  /** "wrong => right" per line, or "wrong=right"; whole words, case-insensitive */
  dictionary?: string;
  /** shortest on-screen time, in seconds (default 0.4) */
  minDuration?: number;
  /** longest on-screen time, in seconds (default 5) */
  maxDuration?: number;
  /** gaps shorter than this are closed so captions don't flicker (default 0.25) */
  closeGapsUnder?: number;
  /** split captions longer than this many characters (default 32; 0 = never) */
  maxChars?: number;
  /** split captions with more words than this (default 0 = never) */
  maxWords?: number;
  /** merge captions shorter than this many seconds into a neighbour (default 0.25) */
  mergeUnder?: number;
}

export interface FixReport {
  key: string;
  label: string;
  count: number;
}

export interface FixResult<T extends FixableCaption> {
  captions: T[];
  report: FixReport[];
  /** total number of individual fixes made */
  total: number;
}

// Filler words that are safe to drop in any context. Words that are also real
// words ("like", "so", "well") are deliberately not here.
const FILLERS = [
  "um", "umm", "ummm", "uh", "uhh", "uhm", "uhhm", "erm", "er", "err", "ah", "ahh", "hmm", "hmmm", "mm", "mmm", "mhm",
  "eh", "uh-huh",
  // Hindi / Urdu (romanised and Devanagari)
  "umm", "अं", "उम्म", "हम्म",
  // Spanish / Portuguese / French / German
  "eee", "ehh", "euh", "äh", "ähm", "öhm",
];

const PROFANITY = [
  "fuck", "fucking", "fucked", "fucker", "shit", "shitty", "bitch", "bastard", "asshole", "dick", "cunt", "motherfucker",
  "bullshit", "damn", "crap", "piss", "pissed", "slut", "whore",
  // Hindi slang, romanised
  "chutiya", "chutiye", "bhenchod", "behenchod", "madarchod", "gandu", "harami", "kamina", "bhosdike", "lavde", "lauda",
];

const NON_SPEECH = /^[\s]*[[(（♪*].{0,40}?[\])）♪*][\s]*$/;
const WORD_EDGE = "(^|[^\\p{L}\\p{N}_'’])";
const WORD_END = "(?=$|[^\\p{L}\\p{N}_'’])";

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const round = (n: number) => Math.round(n * 1000) / 1000;

/** Parses "wrong => right" or "wrong = right" lines into pairs. */
export function parseDictionary(src: string | undefined): [string, string][] {
  if (!src) return [];
  const pairs: [string, string][] = [];
  for (const line of src.split(/\r?\n|;/)) {
    const m = line.match(/^\s*(.+?)\s*(?:=>|→|=)\s*(.*?)\s*$/);
    if (m && m[1]) pairs.push([m[1], m[2]]);
  }
  return pairs;
}

function wordRe(words: string[]): RegExp {
  const alt = [...new Set(words)].sort((a, b) => b.length - a.length).map(escapeRe).join("|");
  return new RegExp(`${WORD_EDGE}(${alt})${WORD_END}`, "giu");
}

const FILLER_RE = wordRe(FILLERS);
const PROFANITY_RE = wordRe(PROFANITY);

function tidySpaces(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

interface Counter {
  [key: string]: number;
}

function cleanText(text: string, o: Required<FixOptions>, dict: [string, string][], n: Counter): string {
  let t = tidySpaces(text);

  if (o.removeFillers) {
    const before = t;
    // also swallow a comma straight after the filler: "um, so" → "so"
    t = t.replace(FILLER_RE, (_m, pre) => pre).replace(/(^|\s)[,，]\s*/g, "$1");
    t = tidySpaces(t);
    if (t !== before) n.fillers = (n.fillers || 0) + 1;
  }

  if (o.removeStutters) {
    const before = t;
    // "I I I think" / "the the" → one copy (letters only, case-insensitive)
    t = t.replace(/(^|\s)([\p{L}'’]+)(?:[\s,]+\2)+(?=\s|$|[.,!?])/giu, "$1$2");
    // "w-w-what" → "what"
    t = t.replace(/(^|\s)(?:([\p{L}])-)+(\2[\p{L}]+)/giu, "$1$3");
    if (t !== before) n.stutters = (n.stutters || 0) + 1;
  }

  for (const [from, to] of dict) {
    const re = new RegExp(`${WORD_EDGE}(${escapeRe(from)})${WORD_END}`, "giu");
    const before = t;
    t = t.replace(re, (_m, pre) => pre + to);
    if (t !== before) n.dictionary = (n.dictionary || 0) + 1;
  }

  if (o.fixPunctuation) {
    const before = t;
    t = t
      .replace(/\s+([,.!?;:…，。！？])/g, "$1") // no space before punctuation
      .replace(/([!?])\1{1,}/g, "$1") // "!!!" → "!"
      .replace(/\.{4,}/g, "…")
      .replace(/,{2,}/g, ",")
      .replace(/([,;:])(?=[\p{L}])/gu, "$1 ") // space after a comma
      .replace(/^[,;:.\s]+/, ""); // stray leading punctuation
    t = tidySpaces(t);
    if (t !== before) n.punctuation = (n.punctuation || 0) + 1;
  }

  if (o.maskProfanity) {
    const before = t;
    t = t.replace(PROFANITY_RE, (_m, pre, word: string) => pre + word[0] + "*".repeat(Math.max(1, word.length - 1)));
    if (t !== before) n.profanity = (n.profanity || 0) + 1;
  }

  return t;
}

function applyCasing(caps: FixableCaption[], n: Counter) {
  let sentenceStart = true;
  for (const c of caps) {
    const before = c.text;
    let t = c.text.replace(/(^|\s)i(?=\s|$|['’])/g, "$1I");
    if (sentenceStart) t = t.replace(/^(["'“‘(¿¡]*)(\p{Ll})/u, (_m, p, ch) => p + ch.toUpperCase());
    // capitalise after a full stop inside the caption too
    t = t.replace(/([.!?]\s+["'“‘(]*)(\p{Ll})/gu, (_m, p, ch) => p + ch.toUpperCase());
    if (t !== before) n.casing = (n.casing || 0) + 1;
    c.text = t;
    sentenceStart = /[.!?…。！？]["')\]]*$/.test(t);
  }
}

/** Word timings of two captions joined into one, if they still line up. */
function joinedWords(a: FixableCaption, b: FixableCaption): WordTime[] | undefined {
  const joined = captionTokens(joinText(a.text, b.text)).length;
  const words = mergeWordTimes([a, b]);
  return words && words.length === joined ? words : undefined;
}

/** Splits a caption into roughly equal-length parts, timed by character share. */
function splitCaption<T extends FixableCaption>(c: T, maxChars: number, maxWords: number): T[] {
  const words = c.text.split(" ");
  const tooManyChars = maxChars > 0 && c.text.length > maxChars;
  const tooManyWords = maxWords > 0 && words.length > maxWords;
  if (words.length < 2 || (!tooManyChars && !tooManyWords)) return [c];

  const partsByChars = tooManyChars ? Math.ceil(c.text.length / maxChars) : 1;
  const partsByWords = tooManyWords ? Math.ceil(words.length / maxWords) : 1;
  const parts = Math.min(words.length, Math.max(partsByChars, partsByWords));

  // Greedy fill to a target length, preferring breaks after punctuation.
  const target = c.text.length / parts;
  const chunks: string[][] = [];
  let cur: string[] = [];
  let len = 0;
  words.forEach((w, i) => {
    const remainingWords = words.length - i;
    const remainingChunks = parts - chunks.length;
    const wouldOverflow =
      cur.length > 0 &&
      ((maxWords > 0 && cur.length >= maxWords) ||
        (maxChars > 0 && len + 1 + w.length > maxChars) ||
        (len >= target * 0.85 && remainingWords >= remainingChunks - 1 && chunks.length < parts - 1));
    if (wouldOverflow) {
      chunks.push(cur);
      cur = [];
      len = 0;
    }
    cur.push(w);
    len += (len ? 1 : 0) + w.length;
    if (/[,.!?;:…]$/.test(w) && len >= target * 0.6 && chunks.length < parts - 1 && i < words.length - 1) {
      chunks.push(cur);
      cur = [];
      len = 0;
    }
  });
  if (cur.length) chunks.push(cur);

  // With word timings, each part starts when its first word is spoken.
  const wt = c.words && c.words.length === words.length ? c.words : undefined;
  const total = chunks.reduce((a, ch) => a + ch.join(" ").length, 0);
  const dur = c.end - c.start;
  let t = c.start;
  let w0 = 0;
  return chunks.map((ch, i) => {
    const text = ch.join(" ");
    const last = i === chunks.length - 1;
    const end = last ? c.end : wt ? wt[w0 + ch.length].start : t + (dur * text.length) / total;
    const piece = { ...c, text, start: round(t), end: round(end) };
    if (wt) piece.words = wt.slice(w0, w0 + ch.length);
    else delete piece.words;
    if (c.id !== undefined) piece.id = i === 0 ? c.id : `${c.id}-${i + 1}`;
    t = end;
    w0 += ch.length;
    return piece;
  });
}

const LABELS: Record<string, string> = {
  removed: "Empty or [non-speech] captions removed",
  fillers: "Captions with filler words removed",
  stutters: "Captions with repeated words fixed",
  dictionary: "Dictionary replacements",
  punctuation: "Captions with punctuation tidied",
  casing: "Captions with capitals fixed",
  profanity: "Captions with swear words masked",
  overlaps: "Overlapping captions fixed",
  tooShort: "Captions lengthened to be readable",
  tooLong: "Captions shortened (stayed on screen too long)",
  gaps: "Flicker gaps closed",
  split: "Long captions split",
  merged: "Very short captions merged",
  invalid: "Captions with broken times repaired",
};

/** Runs every enabled fix and reports what changed. Input is not mutated. */
export function fixCaptions<T extends FixableCaption>(input: T[], options: FixOptions = {}): FixResult<T> {
  const o: Required<FixOptions> = {
    removeFillers: true,
    removeStutters: true,
    fixCasing: true,
    fixPunctuation: true,
    maskProfanity: false,
    dictionary: "",
    minDuration: 0.4,
    maxDuration: 5,
    closeGapsUnder: 0.25,
    maxChars: 32,
    maxWords: 0,
    mergeUnder: 0.25,
    ...options,
  };
  const dict = parseDictionary(o.dictionary);
  const n: Counter = {};

  // 0. repair broken times, sort by start
  let caps = input.map((c) => {
    let start = Number(c.start);
    let end = Number(c.end);
    if (!Number.isFinite(start) || start < 0) {
      start = Math.max(0, Number.isFinite(start) ? start : 0);
      n.invalid = (n.invalid || 0) + 1;
    }
    if (!Number.isFinite(end) || end <= start) {
      end = start + Math.max(o.minDuration, 0.5);
      n.invalid = (n.invalid || 0) + 1;
    }
    return { ...c, start, end };
  });
  caps.sort((a, b) => a.start - b.start);

  // 1. text
  const kept: T[] = [];
  for (const c of caps) {
    if (NON_SPEECH.test(c.text)) {
      n.removed = (n.removed || 0) + 1;
      continue;
    }
    const text = cleanText(c.text, o, dict, n);
    if (!text || /^[^\p{L}\p{N}]+$/u.test(text)) {
      n.removed = (n.removed || 0) + 1;
      continue;
    }
    const piece = { ...c, text };
    if (c.words) {
      const words = realignWords(c.text, c.words, text);
      if (words) piece.words = words;
      else delete piece.words;
    }
    kept.push(piece);
  }
  caps = kept;

  // 2. length: split long captions
  if (o.maxChars > 0 || o.maxWords > 0) {
    const out: T[] = [];
    for (const c of caps) {
      const parts = splitCaption(c, o.maxChars, o.maxWords);
      if (parts.length > 1) n.split = (n.split || 0) + 1;
      out.push(...parts);
    }
    caps = out;
  }

  // 3. merge captions that flash by too quickly into a neighbour
  if (o.mergeUnder > 0 && caps.length > 1) {
    const out: T[] = [];
    for (let i = 0; i < caps.length; i++) {
      const c = caps[i];
      const dur = c.end - c.start;
      if (dur >= o.mergeUnder) {
        out.push(c);
        continue;
      }
      const prev = out[out.length - 1];
      const next = caps[i + 1];
      const fits = (a: string, b: string) => o.maxChars <= 0 || joinText(a, b).length <= o.maxChars;
      if (prev && c.start - prev.end < 0.3 && fits(prev.text, c.text)) {
        const words = joinedWords(prev, c);
        prev.text = joinText(prev.text, c.text);
        prev.end = Math.max(prev.end, c.end);
        if (words) prev.words = words;
        else delete prev.words;
        n.merged = (n.merged || 0) + 1;
      } else if (next && next.start - c.end < 0.3 && fits(c.text, next.text)) {
        const words = joinedWords(c, next);
        caps[i + 1] = { ...next, text: joinText(c.text, next.text), start: c.start };
        if (words) caps[i + 1].words = words;
        else delete caps[i + 1].words;
        n.merged = (n.merged || 0) + 1;
      } else {
        out.push(c);
      }
    }
    caps = out;
  }

  // 4. casing works across captions (sentence boundaries)
  if (o.fixCasing) applyCasing(caps, n);

  // 5. timing
  for (let i = 0; i < caps.length; i++) {
    const c = caps[i];
    const next = caps[i + 1];
    // overlap with the next caption: end this one where the next starts
    if (next && c.end > next.start + 0.001) {
      n.overlaps = (n.overlaps || 0) + 1;
      if (next.start - c.start >= 0.1) {
        c.end = next.start;
      } else {
        // starts at (almost) the same time: push the next one back
        next.start = c.start + Math.max(0.1, Math.min(o.minDuration, c.end - c.start));
        c.end = next.start;
        if (next.end <= next.start) next.end = next.start + o.minDuration;
      }
    }
    // too long on screen
    if (o.maxDuration > 0 && c.end - c.start > o.maxDuration + 0.001) {
      c.end = c.start + o.maxDuration;
      n.tooLong = (n.tooLong || 0) + 1;
    }
    // too short to read: extend into free space up to the next caption
    if (c.end - c.start < o.minDuration - 0.001) {
      const room = next ? next.start - c.start : Infinity;
      const want = Math.min(o.minDuration, room);
      if (want > c.end - c.start + 0.001) {
        c.end = c.start + want;
        n.tooShort = (n.tooShort || 0) + 1;
      }
    }
    // close tiny gaps so captions don't flicker off between phrases
    if (next && o.closeGapsUnder > 0) {
      const gap = next.start - c.end;
      if (gap > 0.001 && gap < o.closeGapsUnder) {
        c.end = next.start;
        n.gaps = (n.gaps || 0) + 1;
      }
    }
    c.start = round(c.start);
    c.end = round(c.end);
  }

  const report = Object.keys(LABELS)
    .filter((k) => n[k])
    .map((k) => ({ key: k, label: LABELS[k], count: n[k] }));
  return { captions: caps, report, total: report.reduce((a, r) => a + r.count, 0) };
}

/** Checks captions without changing them: the same report, as a dry run. */
export function checkCaptions<T extends FixableCaption>(input: T[], options: FixOptions = {}): FixReport[] {
  return fixCaptions(input, options).report;
}
