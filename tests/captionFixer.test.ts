import { test } from "node:test";
import assert from "node:assert/strict";
import { fixCaptions, parseDictionary } from "../shared/captionFixer";

const c = (text: string, start: number, end: number, id?: string) => ({ id: id ?? text, text, start, end });
const texts = (r: { captions: { text: string }[] }) => r.captions.map((x) => x.text);

test("removes fillers, stutters and non-speech tags", () => {
  const r = fixCaptions([c("um, so I I think", 0, 1), c("[Music]", 1, 2), c("uh the the plan", 2, 3)]);
  assert.deepEqual(texts(r), ["So I think", "the plan"]);
  const keys = r.report.map((x) => x.key);
  for (const k of ["removed", "fillers", "stutters", "casing"]) assert.ok(keys.includes(k), k);
});

test("does not remove real words that look like fillers", () => {
  const r = fixCaptions([c("I like umbrellas and the summer", 0, 2)], { maxChars: 0 });
  assert.deepEqual(texts(r), ["I like umbrellas and the summer"]);
});

test("tidies punctuation and fixes casing across captions", () => {
  const r = fixCaptions([c("wow !!! this is great.", 0, 1), c("and i love it", 1, 2)]);
  assert.deepEqual(texts(r), ["Wow! This is great.", "And I love it"]);
});

test("applies the dictionary as whole words", () => {
  assert.deepEqual(parseDictionary("gonna => going to\nAE=After Effects"), [["gonna", "going to"], ["AE", "After Effects"]]);
  const r = fixCaptions([c("I'm gonna open AE now", 0, 2)], { dictionary: "gonna => going to\nAE=After Effects", maxChars: 0 });
  assert.deepEqual(texts(r), ["I'm going to open After Effects now"]);
  const r2 = fixCaptions([c("AEON stays", 0, 2)], { dictionary: "AE=After Effects" });
  assert.deepEqual(texts(r2), ["AEON stays"]);
});

test("masks profanity only when asked", () => {
  assert.deepEqual(texts(fixCaptions([c("what the fuck", 0, 1)])), ["What the fuck"]);
  assert.deepEqual(texts(fixCaptions([c("what the fuck", 0, 1)], { maskProfanity: true })), ["What the f***"]);
});

test("fixes overlaps, minimum and maximum duration, and flicker gaps", () => {
  const r = fixCaptions(
    [c("one", 0, 1.5), c("two", 1.0, 1.1), c("three", 1.3, 9), c("four", 9.1, 10)],
    { mergeUnder: 0, fixCasing: false }
  );
  const [a, b, d, e] = r.captions;
  assert.equal(a.end, 1.0, "overlap trimmed");
  assert.equal(b.end, 1.3, "too short: extended up to the next caption");
  assert.equal(d.end, 6.3, "capped at 5 s");
  assert.equal(e.start, 9.1);
  for (let i = 0; i < r.captions.length - 1; i++) assert.ok(r.captions[i].end <= r.captions[i + 1].start + 1e-9);
  const keys = r.report.map((x) => x.key);
  for (const k of ["overlaps", "tooShort", "tooLong"]) assert.ok(keys.includes(k), k);
});

test("captions starting at the same time are separated", () => {
  const r = fixCaptions([c("a b", 1, 2), c("c d", 1, 2)], { mergeUnder: 0, fixCasing: false });
  assert.ok(r.captions[0].end > r.captions[0].start);
  assert.ok(r.captions[1].start >= r.captions[0].end);
  assert.ok(r.captions[1].end > r.captions[1].start);
});

test("splits long captions with proportional timing and keeps ids unique", () => {
  const long = "this is a very long caption that should be split into parts";
  const r = fixCaptions([c(long, 0, 6, "x")], { fixCasing: false });
  assert.ok(r.captions.length >= 2);
  for (const p of r.captions) assert.ok(p.text.length <= 32, p.text);
  assert.equal(r.captions.map((p) => p.text).join(" "), long);
  assert.equal(r.captions[0].start, 0);
  assert.equal(r.captions[r.captions.length - 1].end, 6);
  assert.equal(new Set(r.captions.map((p) => p.id)).size, r.captions.length);
});

test("splits by word count", () => {
  const r = fixCaptions([c("one two three four five", 0, 2)], { maxWords: 2, maxChars: 0, fixCasing: false });
  assert.deepEqual(texts(r), ["one two", "three four", "five"]);
});

test("merges a caption that flashes by", () => {
  const r = fixCaptions([c("Hello", 0, 0.5), c("there", 0.5, 0.6), c("friend.", 2, 3)], { fixCasing: false });
  assert.deepEqual(texts(r), ["Hello there", "friend."]);
});

test("repairs broken times and leaves good captions alone", () => {
  const r = fixCaptions([c("Bad", 3, 2), c("Nan", NaN, NaN)] as any);
  for (const x of r.captions) assert.ok(Number.isFinite(x.start) && x.end > x.start);
  const good = [c("Hello there.", 0, 1), c("How are you?", 1, 2)];
  const g = fixCaptions(good);
  assert.equal(g.total, 0);
  assert.deepEqual(g.captions, good);
  assert.notEqual(g.captions[0], good[0], "input objects are not mutated");
});

test("works on non-Latin scripts", () => {
  const r = fixCaptions([c("नमस्ते   दोस्तों", 0, 1), c("आज हम सीखेंगे", 1, 2)]);
  assert.deepEqual(texts(r), ["नमस्ते दोस्तों", "आज हम सीखेंगे"]);
});
