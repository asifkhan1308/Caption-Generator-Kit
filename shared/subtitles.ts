/** SRT / VTT writing and reading, shared by the website and the panel. */

export interface SubtitleCue {
  text: string;
  start: number;
  end: number;
}

function stamp(t: number, sep: "," | "."): string {
  const ms = Math.max(0, Math.round(t * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(h)}:${p(m)}:${p(s)}${sep}${p(r, 3)}`;
}

export function toSrt(cues: SubtitleCue[]): string {
  return (
    cues
      .filter((c) => c.text.trim())
      .map((c, i) => `${i + 1}\n${stamp(c.start, ",")} --> ${stamp(c.end, ",")}\n${c.text.trim()}\n`)
      .join("\n") + "\n"
  );
}

export function toVtt(cues: SubtitleCue[]): string {
  return (
    "WEBVTT\n\n" +
    cues
      .filter((c) => c.text.trim())
      .map((c) => `${stamp(c.start, ".")} --> ${stamp(c.end, ".")}\n${c.text.trim()}\n`)
      .join("\n")
  );
}

function parseStamp(s: string): number {
  const m = s.trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/);
  if (!m) return NaN;
  const [, h, mi, se, ms] = m;
  return (Number(h) || 0) * 3600 + Number(mi) * 60 + Number(se) + (ms ? Number(ms.padEnd(3, "0")) / 1000 : 0);
}

/** Reads SRT or WebVTT text. Styling tags are removed; lines of one cue are joined. */
export function parseSubtitles(src: string): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  const blocks = src.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split("\n").filter((l) => l.trim() !== "");
    const i = lines.findIndex((l) => l.includes("-->"));
    if (i < 0) continue;
    const [a, b] = lines[i].split("-->");
    const start = parseStamp(a);
    const end = parseStamp(b.trim().split(/\s+/)[0]);
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    const text = lines
      .slice(i + 1)
      .join(" ")
      .replace(/<[^>]+>/g, "")
      .replace(/\{\\[^}]*\}/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (text) cues.push({ text, start, end });
  }
  return cues;
}
