import { test } from "node:test";
import assert from "node:assert/strict";
import { captionEmoji, hasTriggerWord, keywordIndexes } from "../shared/keywords";
import { drawCaption } from "../shared/renderCaption";
import { DEFAULT_PRESETS } from "../src/constants/presets";

const auto = { autoKeywords: true };
const pick = (text: string, style: any = auto) => [...keywordIndexes(text, style)].map((i) => text.split(" ")[i]);

test("auto keywords pick the punchiest word of each caption", () => {
  assert.deepEqual(pick("I made 5000 dollars"), ["5000"]);
  assert.deepEqual(pick("this is the secret nobody tells"), ["secret"]);
  assert.deepEqual(pick("ye sabse aasan tarika hai"), ["sabse"]);
  assert.deepEqual(pick("we edited everything together"), ["everything"]);
  assert.deepEqual(pick("and so it is"), []); // only filler
  assert.deepEqual(pick("Americans"), []); // one-word caption: only strong words
  assert.deepEqual(pick("never!"), ["never!"]);
  assert.deepEqual(pick("anything", {}), []); // off
});

test("trigger words highlight just those words, multi-word ones too", () => {
  assert.deepEqual(pick("it is Crazy, right?", { highlightTriggerWords: "crazy" }), ["Crazy,"]);
  assert.deepEqual(pick("totally zero cost here", { highlightTriggerWords: "zero cost, viral" }), ["zero", "cost"]);
  // a trigger match replaces the automatic pick
  assert.deepEqual(pick("viral secret", { highlightTriggerWords: "viral", autoKeywords: true }), ["viral"]);
  assert.equal(hasTriggerWord("crazyhorse", "crazy"), false); // whole words only now
  assert.equal(hasTriggerWord("so CRAZY!", "crazy"), true);
});

test("emoji follow the meaning in English and Hinglish", () => {
  assert.equal(captionEmoji("I made so much money"), "💰");
  assert.equal(captionEmoji("mera paisa doob gaya"), "💰");
  assert.equal(captionEmoji("this hack saves time"), "💡"); // strong word wins
  assert.equal(captionEmoji("I love this song"), "❤️");
  assert.equal(captionEmoji("and then we went"), "");
});

test("the renderer colours only the keyword and draws the emoji above", () => {
  const calls: { text: string; x: number; y: number; fill: string; font: string }[] = [];
  let tx = 0, ty = 0;
  const ctx: any = {
    font: "", textAlign: "center", fillStyle: "", strokeStyle: "", globalAlpha: 1, filter: "none",
    save() {}, restore() {}, translate(x: number, y: number) { tx = x; ty = y; }, scale() {}, rotate() {}, beginPath() {},
    moveTo() {}, lineTo() {}, quadraticCurveTo() {}, closePath() {}, strokeText() {}, fill() {},
    measureText: (s: string) => ({ width: s.length * 10 }),
    fillText(text: string, x: number, y: number) { calls.push({ text, x, y: y + ty, fill: ctx.fillStyle, font: ctx.font }); },
  };
  const style = { ...DEFAULT_PRESETS[0], animationType: "none" as const, textCase: "normal" as const, letterSpacing: 0,
    backgroundOpacity: 0, highlightTriggerWords: "", highlightColor: "#FFE600", textColor: "#FFFFFF", autoKeywords: true, autoEmoji: true };
  drawCaption(ctx, { text: "big money moves", start: 0, end: 2 }, 1, style, 1000, 640, 1);
  const hi = calls.filter((c) => c.fill === "#FFE600");
  assert.deepEqual(hi.map((c) => c.text), ["big"]); // strong word
  assert.ok(calls.some((c) => c.text === "big money moves" && c.fill === "#FFFFFF"));
  const emoji = calls.find((c) => c.text === "💰")!;
  assert.ok(emoji, "emoji drawn");
  assert.match(emoji.font, /Emoji/);

  calls.length = 0;
  drawCaption(ctx, { text: "big money moves", start: 0, end: 2 }, 1, { ...style, autoEmoji: false, autoKeywords: false }, 1000, 640, 1);
  assert.ok(!calls.some((c) => c.text === "💰" || c.fill === "#FFE600"));
});
