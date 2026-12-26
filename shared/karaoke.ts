/**
 * Karaoke-style captions: which word of a caption is being spoken at a given
 * moment, so it can be highlighted. Uses the word timings from transcription
 * when they still match the caption; after the user edits a caption, the
 * caption's time is shared out over its words by length instead.
 */

export interface WordTime {
  start: number;
  end: number;
}

export interface KaraokeCaption {
  text: string;
  start: number;
  end: number;
  /** speech timing of each space-separated word, from transcription */
  words?: WordTime[];
}

/** Space-separated words with their position in the text. */
export function captionTokens(text: string): { word: string; index: number }[] {
  const out: { word: string; index: number }[] = [];
  for (const m of text.matchAll(/\S+/g)) out.push({ word: m[0], index: m.index ?? 0 });
  return out;
}

/** Start and end time of every word in the caption. */
export function wordTimes(caption: KaraokeCaption): WordTime[] {
  const tokens = captionTokens(caption.text);
  const n = tokens.length;
  if (!n) return [];
  const { start, end } = caption;
  const stored = caption.words;
  if (
    stored &&
    stored.length === n &&
    stored.every(
      (w, i) =>
        Number.isFinite(w.start) &&
        Number.isFinite(w.end) &&
        (i === 0 || w.start >= stored[i - 1].start - 0.01)
    )
  ) {
    const s0 = stored[0].start;
    const e1 = Math.max(stored[n - 1].end, s0);
    const slack = 0.3;
    if (s0 >= start - slack && e1 <= end + slack) {
      return stored.map((w) => {
        const ws = Math.min(end, Math.max(start, w.start));
        return { start: ws, end: Math.min(end, Math.max(ws, w.end)) };
      });
    }
    // The caption was moved or stretched: keep the rhythm, map it onto the new time.
    const span = e1 - s0;
    if (span > 0) {
      const k = (end - start) / span;
      return stored.map((w) => ({ start: start + (w.start - s0) * k, end: start + (Math.max(w.end, w.start) - s0) * k }));
    }
  }
  // No usable timing: share the caption's time by word length, so long
  // words stay lit longer. Each word gets at least a little.
  const lengths = tokens.map((t) => Math.max(2, [...t.word].length));
  const total = lengths.reduce((a, b) => a + b, 0);
  const dur = Math.max(0, end - start);
  const out: WordTime[] = [];
  let t = start;
  for (const len of lengths) {
    const d = (dur * len) / total;
    out.push({ start: t, end: t + d });
    t += d;
  }
  return out;
}

/** Index of the word being spoken at `time` (the last one that has started). */
export function activeWordIndex(caption: KaraokeCaption, time: number): number {
  const times = wordTimes(caption);
  let idx = 0;
  for (let i = 0; i < times.length; i++) if (times[i].start <= time + 1e-6) idx = i;
  return idx;
}

/** Joins the word timings of captions merged into one. */
export function mergeWordTimes(parts: KaraokeCaption[]): WordTime[] | undefined {
  const all: WordTime[] = [];
  for (const p of parts) {
    const times = p.words && p.words.length === captionTokens(p.text).length ? p.words : wordTimes(p);
    all.push(...times);
  }
  return all.length ? all : undefined;
}

const bare = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * Keeps word timings after the text was tidied (fillers or stutters dropped,
 * punctuation or casing changed): each remaining word is matched, in order,
 * to the word it came from. Undefined when the words no longer line up.
 */
export function realignWords(
  oldText: string,
  oldWords: WordTime[] | undefined,
  newText: string
): WordTime[] | undefined {
  if (!oldWords) return undefined;
  const before = captionTokens(oldText).map((t) => bare(t.word));
  if (before.length !== oldWords.length) return undefined;
  const after = captionTokens(newText).map((t) => bare(t.word));
  if (after.length === before.length) return oldWords;
  const out: WordTime[] = [];
  let j = 0;
  for (const w of after) {
    while (j < before.length && before[j] !== w) j++;
    if (j >= before.length) return undefined;
    out.push(oldWords[j++]);
  }
  return out;
}

/** Choices for the spoken-word highlight, shown in the website and the panel. */
export const ACTIVE_WORD_OPTIONS: { value: "off" | "color" | "box"; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "color", label: "Colour the word" },
  { value: "box", label: "Box behind the word" },
];
