import { test } from "node:test";
import assert from "node:assert/strict";
import { groupWords, normalizeWords, segmentsToWords } from "../src/lib/captionGrouping";

const w = (text: string, start: number, end: number) => ({ text, start, end });

test("groups words into short captions", () => {
  const out = groupWords([w(" This", 0, 0.2), w(" is", 0.2, 0.3), w(" really", 0.3, 0.6), w(" cool", 0.6, 0.9)]);
  assert.deepEqual(out.map((c) => c.text), ["This is", "really cool"]);
  assert.equal(out[0].start, 0);
  assert.equal(out[1].end, 0.9);
});

test("a long pause starts a new caption", () => {
  const out = groupWords([w("Wait", 0, 0.3), w("what", 1.5, 1.8)]);
  assert.deepEqual(out.map((c) => c.text), ["Wait", "what"]);
  assert.equal(out[0].end, 0.3, "gap over 0.5s is not bridged");
});

test("punctuation ends a caption and short gaps are bridged", () => {
  const out = groupWords([w("Hi.", 0, 0.3), w("Welcome", 0.4, 0.8), w("back", 0.8, 1.1)]);
  assert.deepEqual(out.map((c) => c.text), ["Hi.", "Welcome back"]);
  assert.equal(out[0].end, 0.4);
});

test("drops non-speech tags and merges stray punctuation", () => {
  const out = normalizeWords([w(" [Music]", 0, 1), w(" Hello", 1, 1.3), w(",", 1.3, 1.3), w(" world", 1.4, 1.7)]);
  assert.deepEqual(out.map((x) => x.text), ["Hello,", "world"]);
});

test("repairs missing or overlapping timestamps", () => {
  const out = normalizeWords([w("a", 0, 0.5), w("b", 0.4, NaN), w("c", NaN, NaN)]);
  for (let i = 1; i < out.length; i++) assert.ok(out[i].start >= out[i - 1].end);
  for (const x of out) assert.ok(x.end > x.start);
});

test("segment-level fallback spreads words across the segment", () => {
  const words = segmentsToWords([w(" one two three", 2, 5)]);
  assert.equal(words.length, 3);
  assert.equal(words[0].start, 2);
  assert.ok(Math.abs(words[2].end - 5) < 1e-9);
});

test("elisions stay attached to their word", () => {
  const out = groupWords([w(" J", 0, 0.1), w("'adore,", 0.1, 0.5), w(" je", 0.6, 0.7), w(" n", 0.7, 0.8), w("'aime", 0.8, 1.0), w(" pas.", 1.0, 1.3)]);
  assert.deepEqual(out.map((c) => c.text), ["J'adore,", "je n'aime", "pas."]);
});

test("languages without spaces are cut into short, timed captions", () => {
  // What offline Whisper returned for a real Japanese clip: one 6-second "word".
  const ja = "森永の美味しい牛乳は濃い青色に牛乳瓶をあしらった伝統のパック牛乳である";
  const caps = groupWords([{ text: ja, start: 0.56, end: 6.4 }]);
  assert.ok(caps.length >= 4, `split into ${caps.length}`);
  assert.equal(caps.map((c) => c.text).join(""), ja, "no text lost and no spaces added");
  for (const c of caps) {
    assert.ok([...c.text].length <= 10, `"${c.text}" fits on screen`);
    assert.ok(c.end > c.start);
  }
  assert.equal(caps[0].start, 0.56);
  assert.equal(caps[caps.length - 1].end, 6.4);
  for (let i = 1; i < caps.length; i++) assert.ok(caps[i].start >= caps[i - 1].end - 1e-6, "in order");

  // Cuts after punctuation when it can.
  const zh = groupWords([{ text: "我们今天去公园，然后一起吃晚饭。", start: 0, end: 3 }]);
  assert.equal(zh[0].text, "我们今天去公园，");

  // Latin text keeps its spaces.
  assert.equal(groupWords([{ text: "hello", start: 0, end: 0.3 }, { text: "world", start: 0.3, end: 0.6 }])[0].text, "hello world");
});

test("Caption Doctor merges Japanese captions without adding spaces", async () => {
  const { fixCaptions } = await import("../shared/captionFixer");
  const r = fixCaptions(
    [
      { id: "1", text: "牛乳は", start: 0, end: 0.1 },
      { id: "2", text: "濃い", start: 0.1, end: 1 },
    ],
    { mergeUnder: 0.3 } as any
  );
  assert.equal(r.captions[0].text, "牛乳は濃い");
});

test("flags Hindi written in Urdu script", async () => {
  const { wrongScriptHint } = await import("../src/lib/spokenLanguages");
  // What the Balanced model returned for real Hindi speech.
  assert.match(wrongScriptHint("hi", "ان دنوں میں یوھنہ ببتصمدینے والا آخر") ?? "", /Urdu script/);
  assert.equal(wrongScriptHint("hi", "उन दिनों में यूहन्ना"), null);
  assert.equal(wrongScriptHint("ur", "ان دنوں میں"), null);
  assert.equal(wrongScriptHint(null, "ان دنوں"), null);
});

test("writes Hindi captions in Hinglish when asked", async () => {
  const { toHinglish } = await import("../shared/hinglish");
  const { applySpokenScript, engineLanguage } = await import("../src/lib/spokenLanguages");
  assert.equal(engineLanguage("hinglish"), "hi");
  assert.equal(engineLanguage("en"), "en");
  assert.equal(
    toHinglish("आज हम बात करेंगे कि वीडियो को कैसे एडिट करना है।"),
    "aaj hum baat karenge ki video ko kaise edit karna hai."
  );
  assert.equal(toHinglish("मुझे समझ नहीं आया"), "mujhe samajh nahi aaya");
  assert.equal(toHinglish("रात को खाना खाया"), "raat ko khana khaya");
  assert.equal(toHinglish("बचपन में अपना सपना"), "bachpan mein apna sapna");
  assert.equal(toHinglish("यह फ़िल्म २०२४ में आई"), "yeh film 2024 mein aai");
  assert.equal(toHinglish("Hello दोस्तों, it's great"), "Hello doston, it's great");
  // nukta typed as two characters still matches
  assert.equal(toHinglish("ज\u093Cरूर"), "zaroor");
  const caps = [{ text: "चैनल को सब्सक्राइब करो", start: 0, end: 1 }];
  assert.deepEqual(applySpokenScript("hinglish", caps), [{ text: "channel ko subscribe karo", start: 0, end: 1 }]);
  assert.equal(applySpokenScript("hi", caps), caps);
});
