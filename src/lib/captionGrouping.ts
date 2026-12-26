/**
 * Turns raw speech-recognition output into short, punchy caption chunks
 * (1–3 words) suited to vertical short-form video.
 */

export interface TimedText {
  text: string;
  start: number;
  end: number;
  /** timing of each space-separated word in `text` (set by groupWords) */
  words?: { start: number; end: number }[];
}

export interface GroupOptions {
  /** max words per caption */
  maxWords?: number;
  /** a silence longer than this (s) always starts a new caption */
  maxGap?: number;
  /** a caption never spans longer than this (s) */
  maxDuration?: number;
  /** a caption never holds more characters than this */
  maxChars?: number;
}

const SENTENCE_END = /[.!?…。！？]["')\]]*$/;
const CLAUSE_END = /[,;:，、]["')\]]*$/;

/** Scripts written without spaces between words (Chinese, Japanese, Thai…). */
const UNSPACED =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Tibetan}]/u;
const BREAK_AFTER = /[、。，．！？!?,.；：…」』）)]/;

const KATAKANA = /[\p{Script=Katakana}ー]/u;
const NO_LINE_START = /[ーぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ々゛゜]/;

const HIRAGANA = /\p{Script=Hiragana}/u;

/** How good a place it is to start a new caption at chars[i] (0 = avoid). */
function cutScore(chars: string[], i: number): number {
  const prev = chars[i - 1];
  const next = chars[i];
  if (BREAK_AFTER.test(prev)) return 3;
  if (NO_LINE_START.test(next) || BREAK_AFTER.test(next)) return 0;
  if (KATAKANA.test(prev) && KATAKANA.test(next)) return 0;
  // A particle or ending (hiragana) followed by a new word (kanji/katakana).
  if (HIRAGANA.test(prev) && !HIRAGANA.test(next)) return 2;
  if (/\p{Script=Han}/u.test(prev) && /\p{Script=Han}/u.test(next)) return 0.5;
  return 1;
}

/** On-screen width: full-width characters count double. */
function textWidth(s: string): number {
  let w = 0;
  for (const ch of s) w += UNSPACED.test(ch) ? 2 : 1;
  return w;
}

/** Joins two caption pieces, without a space between unspaced scripts. */
export function joinText(a: string, b: string): string {
  if (!a) return b;
  const last = [...a].pop() ?? "";
  const first = [...b][0] ?? "";
  return a + (UNSPACED.test(last) && UNSPACED.test(first) ? "" : " ") + b;
}

/**
 * Whisper returns a whole sentence as one "word" in languages without spaces.
 * Cut such tokens into caption-sized pieces (after punctuation where
 * possible), sharing the time out by length.
 */
function splitUnspaced(words: TimedText[], maxChars: number): TimedText[] {
  const out: TimedText[] = [];
  for (const w of words) {
    if (!UNSPACED.test(w.text) || textWidth(w.text) <= maxChars) {
      out.push(w);
      continue;
    }
    const chars = [...w.text];
    // Even pieces, each cut moved a little to the best nearby place.
    let pieces: string[] = [];
    for (
      let n = Math.ceil(textWidth(w.text) / maxChars);
      n <= chars.length;
      n++
    ) {
      pieces = [];
      let from = 0;
      for (let k = 1; k < n; k++) {
        const ideal = Math.round((chars.length * k) / n);
        let best = ideal;
        let bestScore = -1;
        for (
          let i = Math.max(from + 1, ideal - 3);
          i <= Math.min(chars.length - 1, ideal + 3);
          i++
        ) {
          if (textWidth(chars.slice(from, i).join("")) > maxChars + 2) break;
          const score = cutScore(chars, i) * 10 - Math.abs(i - ideal);
          if (score > bestScore) {
            bestScore = score;
            best = i;
          }
        }
        pieces.push(chars.slice(from, best).join(""));
        from = best;
      }
      pieces.push(chars.slice(from).join(""));
      if (pieces.every((p) => textWidth(p) <= maxChars + 2)) break;
    }
    const total = pieces.reduce((n, p) => n + [...p].length, 0);
    let t = w.start;
    for (const p of pieces) {
      const d = ((w.end - w.start) * [...p].length) / total;
      out.push({ text: p.trim(), start: t, end: t + d });
      t += d;
    }
  }
  return out.filter((w) => w.text);
}

/** Clean up word tokens from Whisper and drop empty / non-speech tokens. */
export function normalizeWords(words: TimedText[]): TimedText[] {
  const out: TimedText[] = [];
  for (const w of words) {
    const text = w.text.replace(/\s+/g, " ").trim();
    if (!text) continue;
    // Whisper sometimes emits non-speech annotations like [Music] or (laughs)
    if (/^[[(♪].*[\])♪]$/.test(text)) continue;
    let start = Number.isFinite(w.start)
      ? w.start
      : out.length
        ? out[out.length - 1].end
        : 0;
    let end = Number.isFinite(w.end) ? w.end : start + 0.3;
    if (out.length && start < out[out.length - 1].end)
      start = out[out.length - 1].end;
    if (end <= start) end = start + 0.12;
    // Pure punctuation, and elision pieces like "'aime" (French j'aime,
    // English don't), belong to the previous word.
    const prev = out[out.length - 1];
    if (
      prev &&
      (/^[^\p{L}\p{N}]+$/u.test(text) ||
        /^['’]/.test(text) ||
        /['’]$/.test(prev.text))
    ) {
      out[out.length - 1].text += text;
      out[out.length - 1].end = Math.max(out[out.length - 1].end, end);
      continue;
    }
    out.push({ text, start, end });
  }
  return out;
}

export function groupWords(
  words: TimedText[],
  opts: GroupOptions = {},
): TimedText[] {
  const maxWords = opts.maxWords ?? 2;
  const maxGap = opts.maxGap ?? 0.35;
  const maxDuration = opts.maxDuration ?? 1.6;
  const maxChars = opts.maxChars ?? 18;

  const clean = splitUnspaced(normalizeWords(words), maxChars);
  const groups: TimedText[] = [];
  let cur: TimedText[] = [];

  const flush = () => {
    if (!cur.length) return;
    const text = cur.reduce((acc, w) => joinText(acc, w.text), "");
    const group: TimedText = { text, start: cur[0].start, end: cur[cur.length - 1].end };
    // word timings line up with the caption's space-separated words (not
    // with joined-up scripts like Japanese, which then share time by length)
    if (text.split(/\s+/).filter(Boolean).length === cur.length) {
      group.words = cur.map((w) => ({ start: w.start, end: w.end }));
    }
    groups.push(group);
    cur = [];
  };

  for (const w of clean) {
    if (cur.length) {
      const last = cur[cur.length - 1];
      const joined = joinText(
        cur.reduce((acc, x) => joinText(acc, x.text), ""),
        w.text,
      );
      if (
        cur.length >= maxWords ||
        w.start - last.end > maxGap ||
        w.end - cur[0].start > maxDuration ||
        textWidth(joined) > maxChars
      ) {
        flush();
      }
    }
    cur.push(w);
    if (SENTENCE_END.test(w.text) || CLAUSE_END.test(w.text)) flush();
  }
  flush();

  // Hold each caption until the next one starts if the pause is short,
  // so captions don't flicker off between words.
  for (let i = 0; i < groups.length - 1; i++) {
    const gap = groups[i + 1].start - groups[i].end;
    if (gap > 0 && gap < 0.5) groups[i].end = groups[i + 1].start;
  }
  const r = (t: number) => Math.round(t * 1000) / 1000;
  return groups.map((g) => ({
    text: g.text,
    start: r(g.start),
    end: r(g.end),
    ...(g.words ? { words: g.words.map((w) => ({ start: r(w.start), end: r(w.end) })) } : {}),
  }));
}

/**
 * Fallback when only sentence-level timestamps are available: spread each
 * segment's words across its duration, weighted by word length.
 */
export function segmentsToWords(segments: TimedText[]): TimedText[] {
  const words: TimedText[] = [];
  for (const seg of segments) {
    const parts = seg.text.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) continue;
    const dur = Math.max(0.1, seg.end - seg.start);
    const weights = parts.map((p) => Math.max(2, p.length));
    const total = weights.reduce((a, b) => a + b, 0);
    let t = seg.start;
    parts.forEach((p, i) => {
      const d = (dur * weights[i]) / total;
      words.push({ text: p, start: t, end: t + d });
      t += d;
    });
  }
  return words;
}
