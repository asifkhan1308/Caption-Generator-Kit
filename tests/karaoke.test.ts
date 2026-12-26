import { test } from "node:test";
import assert from "node:assert/strict";
import { activeWordIndex, realignWords, wordTimes } from "../shared/karaoke";
import { groupWords } from "../src/lib/captionGrouping";
import { fixCaptions } from "../shared/captionFixer";
import { drawCaption } from "../shared/renderCaption";
import { DEFAULT_PRESETS } from "../src/constants/presets";

const w = (text: string, start: number, end: number) => ({ text, start, end });

test("grouped captions keep when each word is spoken", () => {
  const caps = groupWords([w("one", 0, 0.3), w("two", 0.4, 0.7), w("three", 0.8, 1.2)], { maxWords: 3 });
  assert.equal(caps.length, 1);
  assert.deepEqual(caps[0].words, [
    { start: 0, end: 0.3 },
    { start: 0.4, end: 0.7 },
    { start: 0.8, end: 1.2 },
  ]);
});

test("the spoken word follows the real word timings", () => {
  const cap = { text: "one two three", start: 0, end: 2, words: [{ start: 0, end: 0.2 }, { start: 1, end: 1.2 }, { start: 1.8, end: 2 }] };
  assert.equal(activeWordIndex(cap, 0.1), 0);
  assert.equal(activeWordIndex(cap, 0.9), 0); // a pause keeps the last word lit
  assert.equal(activeWordIndex(cap, 1.0), 1);
  assert.equal(activeWordIndex(cap, 1.95), 2);
});

test("without timings (or after a word-count edit) time is shared by word length", () => {
  const t = wordTimes({ text: "a hippopotamus", start: 0, end: 2, words: [{ start: 0, end: 1 }] });
  assert.equal(t.length, 2);
  assert.ok(t[1].end - t[1].start > t[0].end - t[0].start);
  assert.equal(t[0].start, 0);
  assert.ok(Math.abs(t[1].end - 2) < 1e-9);
});

test("a moved caption keeps its rhythm", () => {
  const t = wordTimes({ text: "one two", start: 10, end: 12, words: [{ start: 0, end: 0.5 }, { start: 1, end: 2 }] });
  assert.deepEqual(t, [{ start: 10, end: 10.5 }, { start: 11, end: 12 }]);
});

test("word timings survive filler removal, splits and merges", () => {
  assert.deepEqual(
    realignWords("um so, hello", [{ start: 0, end: 1 }, { start: 1, end: 2 }, { start: 2, end: 3 }], "So, hello"),
    [{ start: 1, end: 2 }, { start: 2, end: 3 }]
  );
  const words = [0, 1, 2, 3, 4, 5].map((i) => ({ start: i, end: i + 0.8 }));
  const split = fixCaptions([{ text: "aa bb cc dd ee ff", start: 0, end: 5.8, words }], { maxWords: 3, maxChars: 0 }).captions;
  assert.equal(split.length, 2);
  assert.equal(split[1].start, 3); // the second part starts when "dd" is said
  assert.deepEqual(split[1].words, words.slice(3));

  const merged = fixCaptions(
    [
      { text: "hello", start: 0, end: 0.6, words: [{ start: 0, end: 0.5 }] },
      { text: "world", start: 0.7, end: 0.8, words: [{ start: 0.7, end: 0.8 }] },
    ],
    { mergeUnder: 0.25, minDuration: 0 }
  ).captions;
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].words, [{ start: 0, end: 0.5 }, { start: 0.7, end: 0.8 }]);
});

test("the renderer lights up the spoken word in place", () => {
  const calls: { op: string; text?: string; x?: number; fill?: string; w?: number }[] = [];
  const ctx: any = {
    font: "", textAlign: "center", fillStyle: "", strokeStyle: "", globalAlpha: 1, filter: "none",
    save() {}, restore() {}, translate() {}, scale() {}, rotate() {}, beginPath() {}, moveTo() {}, lineTo() {},
    quadraticCurveTo() {}, closePath() {}, strokeText() {},
    measureText: (s: string) => ({ width: s.length * 10 }),
    fillText(text: string, x: number) { calls.push({ op: "text", text, x, fill: ctx.fillStyle }); },
    fill() { calls.push({ op: "fill", fill: ctx.fillStyle }); },
  };
  const style = { ...DEFAULT_PRESETS[0], animationType: "none" as const, textCase: "normal" as const, letterSpacing: 0,
    backgroundOpacity: 0, activeWordMode: "color" as const, activeWordColor: "#FFE600" };
  const cap = { text: "aa bb", start: 0, end: 2, words: [{ start: 0, end: 1 }, { start: 1, end: 2 }] };
  drawCaption(ctx, cap, 1.5, style, 1000, 640, 1);
  const hi = calls.filter((c) => c.op === "text" && c.fill === "#FFE600");
  assert.deepEqual(hi.map((c) => c.text), ["bb"]);
  // centred line "aa bb" is 50 wide around x=500, so "bb" starts at 475 + width("aa ")
  assert.equal(hi[0].x, 475 + 30);

  calls.length = 0;
  drawCaption(ctx, cap, 0.5, { ...style, activeWordMode: "box" }, 1000, 640, 1);
  assert.ok(calls.some((c) => c.op === "fill" && c.fill === "#FFE600"));
  assert.ok(!calls.some((c) => c.op === "text" && c.fill === "#FFE600"));

  calls.length = 0;
  drawCaption(ctx, cap, 0.5, { ...style, activeWordMode: "off" }, 1000, 640, 1);
  assert.ok(!calls.some((c) => c.fill === "#FFE600"));
});
