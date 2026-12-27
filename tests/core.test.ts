import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { wavDurationSeconds } from "../server/wav";
import { generateAfterEffectsScript, parseColor, resolveFonts } from "../shared/afterEffects";
import { DEFAULT_PRESETS } from "../src/constants/presets";
import { ANIMATION_OPTIONS, EXIT_OPTIONS } from "../src/constants/motion";
import { SFX_TYPES, encodeWav, synthesizeSfx, toBase64 } from "../shared/sfx";

function wav(seconds: number, rate = 16000) {
  const data = Buffer.alloc(Math.round(rate * seconds) * 2);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

test("wav duration is read from the header", () => {
  const buf = wav(12.5);
  assert.equal(wavDurationSeconds(buf.subarray(0, 150), buf.length), 12.5);
});

test("wav duration can't be under-reported via the header", () => {
  const buf = wav(90);
  buf.writeUInt32LE(32000, 40); // claim 1 second of data
  assert.equal(wavDurationSeconds(buf.subarray(0, 150), buf.length), 90);
});

test("wav duration ignores a streaming placeholder size in the header", () => {
  const buf = wav(11);
  buf.writeUInt32LE(0xffffffff, 40); // data chunk size as written by ffmpeg to a pipe
  assert.equal(wavDurationSeconds(buf.subarray(0, 150), buf.length), 11);
});

test("non-wav input is rejected", () => {
  assert.equal(wavDurationSeconds(Buffer.from("not a wav file at all".repeat(5)), 200), null);
});

test("colors parse", () => {
  assert.deepEqual(parseColor("#FFD60A")?.rgb.map((v) => Math.round(v * 255)), [255, 214, 10]);
  assert.equal(parseColor("rgba(0,0,0,0.5)")?.alpha, 0.5);
  assert.equal(parseColor("transparent"), null);
});

test("font stacks map to PostScript names with fallback", () => {
  assert.deepEqual(resolveFonts('"Impact", "Arial Black", sans-serif', true, false), ["Impact", "Arial-Black", "ArialMT"]);
  assert.deepEqual(resolveFonts('"Unknown Font"', false, false), ["ArialMT"]);
});

/** Minimal stand-in for the After Effects scripting DOM. */
/** Values created inside the vm sandbox have foreign prototypes. */
const plain = (v: unknown) => JSON.parse(JSON.stringify(v));

interface MockFS {
  files: Map<string, string>;
  writable: boolean;
  items: any[];
}

function runInMockAE(script: string, fs: MockFS = { files: new Map(), writable: true, items: [] }) {
  const alerts: string[] = [];
  const layers: any[] = [];
  const prop = (): any => {
    const p: any = {
      props: {} as Record<string, any>,
      keys: [] as any[],
      numKeys: 0,
      propertyValueType: 2,
      expression: "",
      setValue(v: any) { p.value = v; },
      setValueAtTime(t: number, v: any) {
        if (!Number.isFinite(t)) throw new Error("bad keyframe time");
        p.keys.push([t, v]);
        p.numKeys = p.keys.length;
      },
      setTemporalEaseAtKey() {},
      setInterpolationTypeAtKey(k: number, t: unknown) { (p.interp ||= [])[k] = t; },
      property(n: string) { return (p.props[n] ||= prop()); },
      addProperty(n: string) { const c = prop(); p.props[`${n}#${Object.keys(p.props).length}`] = c; return c; },
    };
    return p;
  };
  const layer = (text?: string) => {
    const l = prop();
    l.moveAfter = () => {};
    // Text width grows with font size and length, like real glyph layout.
    l.sourceRectAtTime = () => {
      const doc = l.props["ADBE Text Properties"]?.props["ADBE Text Document"]?.value;
      const w = doc?.text ? doc.text.length * (doc.fontSize || 40) * 0.6 : 100;
      return { left: -w / 2, top: -20, width: w, height: 40 };
    };
    if (text !== undefined) l.property("ADBE Text Properties").property("ADBE Text Document").value = { text, resetCharStyle() {} };
    layers.push(l);
    return l;
  };
  class CompItem {
    width = 1080; height = 1920; duration = 1; frameDuration = 1 / 30; name = "Comp";
    layers = {
      addText: (t: string) => layer(t),
      addShape: () => layer(),
      add: (item: any) => { const l = layer(); l.source = item; l.isAudio = true; return l; },
    };
    openInViewer() {}
  }
  class MockFile {
    fsName: string; encoding = "UTF-8"; private buf = "";
    constructor(p: string) { this.fsName = p; }
    get name() { return this.fsName.split("/").pop(); }
    get exists() { return fs.files.has(this.fsName); }
    open() { return fs.writable; }
    write(s: string) { this.buf += s; }
    close() { fs.files.set(this.fsName, this.buf); }
  }
  class MockFolder {
    fsName: string;
    static myDocuments = new MockFolder("/Users/me/Documents");
    constructor(p: string) { this.fsName = p; }
    get exists() { return true; }
    create() { return true; }
  }
  const project = {
    activeItem: null,
    file: null,
    items: { addComp: () => new CompItem() },
    get numItems() { return fs.items.length; },
    item: (i: number) => fs.items[i - 1],
    importFile: (o: any) => {
      const it = { name: o.file.name, hasAudio: true, file: o.file, imported: true };
      fs.items.push(it);
      return it;
    },
  };
  const result = vm.runInNewContext(script, {
    File: MockFile,
    Folder: MockFolder,
    ImportOptions: function (this: any, f: any) { this.file = f; },
    alert: (m: unknown) => alerts.push(String(m)),
    CompItem,
    ParagraphJustification: { LEFT_JUSTIFY: 1, RIGHT_JUSTIFY: 2, CENTER_JUSTIFY: 3 },
    PropertyValueType: { OneD: 1, TwoD: 2, ThreeD: 3 },
    KeyframeEase: function () {},
    KeyframeInterpolationType: { LINEAR: 6612, BEZIER: 6613, HOLD: 6614 },
    app: { project, beginUndoGroup() {}, endUndoGroup() {} },
  });
  return { alerts, layers, fs, result };
}

const ANIMS = ANIMATION_OPTIONS.map((a) => a.value);

test("every animation is offered in the UI and handled by the After Effects generator", () => {
  assert.equal(ANIMS.length, 20);
  const src = generateAfterEffectsScript({
    captions: [{ id: "1", text: "x", start: 0, end: 1 }],
    style: DEFAULT_PRESETS[0], width: 1080, height: 1920, fps: 30, duration: 1,
  });
  for (const a of ANIMS) if (a !== "none") assert.ok(src.includes(`case "${a}"`), `AE handles ${a}`);
});

test("After Effects script runs for every preset × animation, including tricky text", () => {
  const captions = [
    { id: "1", text: 'Say "hello" \\ world', start: 0, end: 1 },
    { id: "2", text: "line break\nhere", start: 1, end: 2 },
    { id: "3", text: "*/ </script>", start: 2, end: 3 },
  ];
  for (const preset of DEFAULT_PRESETS) {
    for (const animationType of ANIMS) {
      const script = generateAfterEffectsScript({
        captions,
        style: { ...preset, animationType, backgroundOpacity: 0.6 },
        width: 1080, height: 1920, fps: 30, duration: 3,
      });
      const { alerts } = runInMockAE(script);
      assert.match(alerts.join(), /imported 3 caption layers/, `${preset.id}/${animationType}: ${alerts.join()}`);
    }
  }
});

test("After Effects script tolerates a partial style object", () => {
  const script = generateAfterEffectsScript({
    captions: [{ id: "1", text: "hi", start: 0, end: 1 }],
    style: {} as any,
    width: 1920, height: 1080, fps: 24, duration: 1,
  });
  assert.match(runInMockAE(script).alerts.join(), /imported 1 caption layers/);
});

test("After Effects script shrinks captions that would overflow the frame", () => {
  const script = generateAfterEffectsScript({
    captions: [
      { id: "1", text: "hi", start: 0, end: 1 },
      { id: "2", text: "SUPERCALIFRAGILISTIC", start: 1, end: 2 },
    ],
    style: { ...DEFAULT_PRESETS[0], fontSize: 7 },
    width: 1080, height: 1920, fps: 30, duration: 2,
  });
  const { layers } = runInMockAE(script);
  const docs = layers
    .map((l) => l.props["ADBE Text Properties"]?.props["ADBE Text Document"]?.value)
    .filter((d) => d?.text);
  const short = docs.find((d) => d.text.toLowerCase() === "hi");
  const long = docs.find((d) => /supercali/i.test(d.text));
  assert.ok(Math.abs(short.fontSize - 1920 * 0.07) < 0.01, "short caption keeps its size");
  const width = long.text.length * long.fontSize * 0.6;
  assert.ok(width <= 1080 * 0.9 + 0.01, `long caption fits (${width.toFixed(0)}px)`);
  assert.ok(long.fontSize < short.fontSize);
});

test("After Effects script runs for every animation × exit transition", () => {
  const captions = [
    { id: "1", text: "first one", start: 0, end: 1.2 },
    { id: "2", text: "tiny", start: 1.2, end: 1.35 },
    { id: "3", text: "third caption here", start: 1.35, end: 3 },
  ];
  for (const animationType of ANIMS) {
    for (const exit of EXIT_OPTIONS) {
      const script = generateAfterEffectsScript({
        captions,
        style: { ...DEFAULT_PRESETS[1], animationType, exitTransition: true, exitType: exit.value },
        width: 1920, height: 1080, fps: 25, duration: 3,
      });
      const { alerts, layers } = runInMockAE(script);
      assert.match(alerts.join(), /imported 3 caption layers/, `${animationType}/${exit.value}: ${alerts.join()}`);
      for (const l of layers) {
        for (const p of Object.values<any>(l.props["ADBE Transform Group"]?.props ?? {})) {
          for (const [t] of p.keys) assert.ok(t >= 0 && t <= 3 + 1e-9, `${animationType}/${exit.value}: key at ${t}`);
        }
      }
    }
  }
});

test("exit transitions add their own keyframes", () => {
  const run = (exitType: any) => {
    const { layers } = runInMockAE(generateAfterEffectsScript({
      captions: [{ id: "1", text: "hello", start: 0, end: 2 }],
      style: { ...DEFAULT_PRESETS[0], animationType: "none", exitTransition: true, exitType },
      width: 1080, height: 1920, fps: 30, duration: 2,
    }));
    const tr = layers[0].props["ADBE Transform Group"].props;
    return { scale: tr["ADBE Scale"].keys, pos: tr["ADBE Position"].keys, opa: tr["ADBE Opacity"].keys, fx: layers[0].props["ADBE Effect Parade"] };
  };
  assert.deepEqual(plain(run("shrink").scale.at(-1)), [2, [85, 85]]);
  assert.deepEqual(plain(run("pop-out").scale.at(-1)), [2, [135, 135]]);
  assert.ok(run("slide-down").pos.at(-1)[1][1] > 1920 * 0.72);
  assert.ok(Object.keys(run("blur").fx.props).some((k) => k.startsWith("ADBE Gaussian Blur 2")));
  const fade = run("fade");
  assert.equal(fade.scale.length, 0);
  assert.deepEqual(plain(fade.opa.at(-1)), [2, 0]);
});

test("sound effects are synthesized deterministically and normalized", () => {
  assert.equal(SFX_TYPES.length, 6);
  for (const t of SFX_TYPES) {
    const a = synthesizeSfx(t, 22050);
    const b = synthesizeSfx(t, 22050);
    assert.ok(a.length > 22050 * 0.03 && a.length < 22050 * 1.2, `${t} length`);
    assert.deepEqual(a, b, `${t} deterministic`);
    let peak = 0;
    for (const v of a) { assert.ok(Number.isFinite(v)); peak = Math.max(peak, Math.abs(v)); }
    assert.ok(peak > 0.85 && peak <= 0.9, `${t} peak ${peak}`);
  }
  assert.equal(synthesizeSfx("none").length, 0);
});

test("wav encoding and base64 are byte-exact", () => {
  const samples = synthesizeSfx("pop", 22050);
  const wavBytes = encodeWav(samples, 22050);
  const buf = Buffer.from(wavBytes);
  assert.equal(buf.toString("ascii", 0, 4), "RIFF");
  assert.equal(buf.readUInt32LE(24), 22050);
  assert.equal(buf.readUInt32LE(40), samples.length * 2);
  assert.equal(wavDurationSeconds(buf, buf.length), samples.length / 22050);
  for (const n of [0, 1, 2, 3, 4, 5]) {
    const bytes = wavBytes.subarray(0, 40 + n);
    assert.equal(toBase64(bytes), Buffer.from(bytes).toString("base64"));
  }
});

function sfxScript(extra: Record<string, unknown> = {}) {
  return generateAfterEffectsScript({
    captions: [
      { id: "1", text: "this is crazy", start: 0.5, end: 1.5 },
      { id: "2", text: "calm words", start: 1.5, end: 2.5 },
      { id: "3", text: "viral again", start: 2.5, end: 3.5 },
    ],
    style: { ...DEFAULT_PRESETS[0], sfxType: "whoosh", sfxVolume: 0.5, ...extra } as any,
    width: 1080, height: 1920, fps: 30, duration: 4,
  });
}

test("After Effects writes the embedded sound effect byte-for-byte and places it under every caption", () => {
  const { alerts, layers, fs } = runInMockAE(sfxScript());
  assert.match(alerts.join(), /imported 3 caption layers/);
  assert.match(alerts.join(), /3 sound effects added/);
  const [[path, data]] = [...fs.files];
  assert.equal(path, "/Users/me/Documents/Caption Studio SFX/caption-studio-whoosh.wav");
  const expected = Buffer.from(encodeWav(synthesizeSfx("whoosh", 22050), 22050));
  assert.ok(Buffer.from(data, "latin1").equals(expected), "decoded WAV matches the synthesized one");
  const audio = layers.filter((l) => l.isAudio);
  assert.deepEqual(audio.map((l) => l.startTime).sort(), [0.5, 1.5, 2.5]);
  const db = audio[0].props["ADBE Audio Group"].props["ADBE Audio Levels"].value;
  assert.deepEqual(plain(db), [-6, -6]);
});

test("keyword-only sound effects follow the highlight words, and the footage is imported once", () => {
  const fs: MockFS = { files: new Map(), writable: true, items: [] };
  runInMockAE(sfxScript({ sfxMode: "keywords" }), fs);
  const { layers, alerts } = runInMockAE(sfxScript({ sfxMode: "keywords" }), fs);
  assert.match(alerts.join(), /2 sound effects added/);
  assert.equal(layers.filter((l) => l.isAudio).length, 2);
  assert.equal(fs.items.length, 1, "second run reuses the imported footage");
});

test("captions still import when After Effects can't write files; the reason is reported", () => {
  const { alerts } = runInMockAE(sfxScript(), { files: new Map(), writable: false, items: [] });
  assert.match(alerts.join(), /imported 3 caption layers/);
  assert.match(alerts.join(), /sound effects skipped.*Allow Scripts to Write Files/);
});

test("silent mode returns ok with the sound-effect note", () => {
  const script = generateAfterEffectsScript({
    captions: [{ id: "1", text: "hey", start: 0, end: 1 }],
    style: { ...DEFAULT_PRESETS[0], sfxType: "pop" },
    width: 1080, height: 1920, fps: 30, duration: 1, silent: true,
  });
  const { result, alerts } = runInMockAE(script);
  assert.equal(result, "ok:1|1 sound effects added");
  assert.equal(alerts.length, 0);
});

test("unknown sound-effect names never reach the file system", () => {
  const script = sfxScript({ sfxType: "../../evil" });
  const { fs, layers } = runInMockAE(script);
  assert.equal(fs.files.size, 0);
  assert.equal(layers.filter((l) => l.isAudio).length, 0);
  assert.ok(!script.includes("evil"));
});

test("After Effects steps a word highlight through each caption on hold keyframes", () => {
  const { layers, alerts } = runInMockAE(generateAfterEffectsScript({
    captions: [{ id: "1", text: "one two three", start: 1, end: 3, words: [{ start: 1, end: 1.4 }, { start: 1.5, end: 2 }, { start: 2.2, end: 3 }] }],
    style: { ...DEFAULT_PRESETS[0], animationType: "none", activeWordMode: "color", activeWordColor: "#FFE600" },
    width: 1080, height: 1920, fps: 30, duration: 3,
  }));
  assert.match(alerts[0], /imported 1 caption/);
  const animators = layers[0].props["ADBE Text Properties"].props["ADBE Text Animators"].props;
  const anim: any = Object.entries(animators).find(([k]) => k.startsWith("ADBE Text Animator"))![1];
  const fill: any = Object.entries(anim.props["ADBE Text Animator Properties"].props).find(([k]) => k.startsWith("ADBE Text Fill Color"))![1];
  assert.deepEqual(plain(fill.value), [1, 230 / 255, 0]);
  const sel: any = Object.values(anim.props["ADBE Text Selectors"].props)[0];
  assert.equal(sel.props["ADBE Text Range Advanced"].props["ADBE Text Range Units"].value, 2);
  assert.equal(sel.props["ADBE Text Range Advanced"].props["ADBE Text Range Type2"].value, 3);
  assert.deepEqual(plain(sel.props["ADBE Text Index Start"].keys), [[1, 0], [1.5, 1], [2.2, 2]]);
  assert.deepEqual(plain(sel.props["ADBE Text Index End"].keys), [[1, 1], [1.5, 2], [2.2, 3]]);
  assert.deepEqual(plain(sel.props["ADBE Text Index Start"].interp.slice(1)), [6614, 6614, 6614]);

  // off: no animator
  const off = runInMockAE(generateAfterEffectsScript({
    captions: [{ id: "1", text: "one two", start: 0, end: 1 }],
    style: { ...DEFAULT_PRESETS[0], animationType: "none" },
    width: 1080, height: 1920, fps: 30, duration: 1,
  }));
  assert.equal(Object.keys(off.layers[0].props["ADBE Text Properties"].props["ADBE Text Animators"]?.props || {}).length, 0);
});

test("After Effects colours keyword words with an animator and adds an emoji layer", () => {
  const { layers, alerts } = runInMockAE(generateAfterEffectsScript({
    captions: [{ id: "1", text: "I made 5000 dollars", start: 0, end: 2 }, { id: "2", text: "and so it is", start: 2, end: 3 }],
    style: { ...DEFAULT_PRESETS[0], animationType: "none", highlightTriggerWords: "", highlightColor: "#FFE600", autoKeywords: true, autoEmoji: true },
    width: 1080, height: 1920, fps: 30, duration: 3,
  }));
  assert.match(alerts[0], /imported 2 caption/);
  const textOf = (l: any) => l.props["ADBE Text Properties"]?.props["ADBE Text Document"]?.value?.text;
  const textLayers = layers.filter((l) => textOf(l) !== undefined);
  const caption = textLayers.find((l) => String(textOf(l)).toLowerCase() === "i made 5000 dollars")!;
  const doc = caption.props["ADBE Text Properties"].props["ADBE Text Document"].value;
  assert.notDeepEqual(plain(doc.fillColor), [1, 230 / 255, 0]); // the line stays the text colour
  const anim: any = Object.values(caption.props["ADBE Text Properties"].props["ADBE Text Animators"].props)[0];
  assert.equal(anim.name, "Keywords");
  const sel: any = Object.values(anim.props["ADBE Text Selectors"].props)[0];
  assert.equal(sel.props["ADBE Text Index Start"].value, 2);
  assert.equal(sel.props["ADBE Text Index End"].value, 3);

  const emoji = textLayers.filter((l) => textOf(l) === "💰");
  assert.equal(emoji.length, 1); // only the money caption gets one
  assert.equal(emoji[0].parent, caption);
  assert.deepEqual(plain(emoji[0].props["ADBE Transform Group"].props["ADBE Scale"].keys.at(-1)), [0.28, [100, 100]]);
});
