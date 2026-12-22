import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { mixTimeline, RATE } from "../ae-plugin/src/premiereAudio";

const TICKS = 254016000000;
const tk = (s: number) => ({ seconds: s, ticks: String(s * TICKS) });

/** Mock Premiere Pro DOM: a 1080×1920, 29.97 fps sequence. */
function loadPremiere(opts: { videoUsed?: number[]; audioUsed?: number[]; noSeq?: boolean; noCaptionApi?: boolean } = {}) {
  const calls: string[] = [];
  const mkClip = (path: string, start: number, end: number, inPoint = 0) => ({
    start: tk(start),
    end: tk(end),
    inPoint: tk(inPoint),
    getSpeed: () => 1,
    projectItem: { getMediaPath: () => path },
  });
  const mkTrack = (name: string, clips: any[], muted = false) => {
    const list: any = [...clips];
    list.numItems = clips.length;
    return {
      name,
      clips: list,
      isMuted: () => muted,
      overwriteClip(item: any, t: any) {
        calls.push(`${name}.overwrite(${item.name}@${t.seconds})`);
        list.push(mkClip(item.getMediaPath(), t.seconds, t.seconds + 1));
        list.numItems = list.length;
      },
    };
  };
  const tracks = (kind: string, n: number, used: number[], clip: (i: number) => any) => {
    const t: any = [];
    for (let i = 0; i < n; i++) t.push(mkTrack(`${kind}${i + 1}`, used.includes(i) ? [clip(i)] : [], kind === "A" && i === 2));
    t.numTracks = n;
    return t;
  };
  const videoUsed = opts.videoUsed ?? [0];
  const audioUsed = opts.audioUsed ?? [0, 1, 2];
  const seq: any = opts.noSeq
    ? null
    : {
        name: "Reel 01",
        frameSizeHorizontal: 1080,
        frameSizeVertical: 1920,
        timebase: String(Math.round(TICKS / 29.97)),
        end: String(20 * TICKS),
        videoTracks: tracks("V", 3, videoUsed, () => mkClip("/media/a.mp4", 0, 20)),
        audioTracks: tracks("A", 3, audioUsed, (i) => mkClip(i === 0 ? "/media/a.mp4" : "/media/music.mp3", 2, 12, 5)),
      };
  if (seq && !opts.noCaptionApi) {
    seq.createCaptionTrack = (item: any, start: number, fmt: number) => {
      calls.push(`captionTrack(${item.name},${start},${fmt})`);
      return true;
    };
  }
  const bin: any = { name: "Caption Studio", type: 2, children: Object.assign([], { numItems: 0 }) };
  const root: any = {
    children: Object.assign([], { numItems: 0 }),
    createBin(name: string) {
      calls.push(`createBin(${name})`);
      root.children.push(bin);
      root.children.numItems = root.children.length;
      return bin;
    },
  };
  function File(this: any, p: string) {
    this.name = encodeURI(p.split("/").pop()!);
  }
  function Time(this: any) {
    this.seconds = 0;
  }
  const ctx: any = {
    app: {
      project: {
        activeSequence: seq,
        rootItem: root,
        path: "/Users/me/Projects/reel.prproj",
        importFiles(paths: string[], _suppress: boolean, target: any, stills: boolean) {
          calls.push(`import(${paths[0]},stills=${stills})`);
          const p = paths[0];
          const item = {
            name: p.split("/").pop(),
            getMediaPath: () => p,
            setOverrideFrameRate: (f: number) => calls.push(`fps(${f})`),
          };
          target.children.push(item);
          target.children.numItems = target.children.length;
          return true;
        },
      },
      enableQE() {},
    },
    qe: { project: { getActiveSequence: () => ({ addTracks: () => calls.push("qe.addTracks") }) } },
    Sequence: { CAPTION_FORMAT_SUBTITLE: 5 },
    File,
    Time,
  };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(join(import.meta.dirname, "../ae-plugin/host/host.jsx"), "utf8"), ctx);
  vm.runInContext(readFileSync(join(import.meta.dirname, "../ae-plugin/host/premiere.jsx"), "utf8"), ctx);
  return { ctx, calls, seq };
}

test("premiere.jsx reports the sequence and its unmuted audio clips", () => {
  const { ctx } = loadPremiere();
  const info = JSON.parse(ctx.csp_pr_getSequenceInfo());
  assert.equal(info.ok, true);
  assert.equal(info.name, "Reel 01");
  assert.equal(info.width, 1080);
  assert.equal(info.height, 1920);
  assert.ok(Math.abs(info.fps - 29.97) < 0.01, String(info.fps));
  assert.equal(info.duration, 20);
  // track A3 is muted, so only two clips
  assert.equal(info.audioClips.length, 2);
  assert.deepEqual(info.audioClips[0], { path: "/media/a.mp4", start: 2, end: 12, inPoint: 5, speed: 1, track: 0 });
  assert.equal(info.projectPath, "/Users/me/Projects/reel.prproj");
});

test("premiere.jsx explains when no sequence is open", () => {
  const { ctx } = loadPremiere({ noSeq: true });
  const info = JSON.parse(ctx.csp_pr_getSequenceInfo());
  assert.equal(info.ok, false);
  assert.match(info.error, /sequence/i);
});

test("premiere.jsx adds an SRT as a caption track in its own bin", () => {
  const { ctx, calls } = loadPremiere();
  const r = JSON.parse(ctx.csp_pr_addCaptionTrack("/out/captions.srt"));
  assert.equal(r.ok, true);
  assert.deepEqual(calls, ["createBin(Caption Studio)", "import(/out/captions.srt,stills=false)", "captionTrack(captions.srt,0,5)"]);
});

test("premiere.jsx falls back with advice on old versions", () => {
  const { ctx } = loadPremiere({ noCaptionApi: true });
  const r = JSON.parse(ctx.csp_pr_addCaptionTrack("/out/captions.srt"));
  assert.equal(r.ok, false);
  assert.match(r.error, /drag it onto the timeline/);
});

test("premiere.jsx places the overlay on the first free track above the footage", () => {
  const { ctx, calls } = loadPremiere({ videoUsed: [0] });
  const r = JSON.parse(ctx.csp_pr_placeOverlay("/out/captions_00000.png", 29.97, 0, 12));
  assert.equal(r.ok, true);
  assert.equal(r.track, 2);
  assert.ok(calls.includes("import(/out/captions_00000.png,stills=true)"));
  assert.ok(calls.includes("fps(29.97)"));
  assert.ok(calls.includes("V2.overwrite(captions_00000.png@0)"));
});

test("premiere.jsx never overwrites a used track: adds one when all are full", () => {
  const { ctx, calls } = loadPremiere({ videoUsed: [0, 1, 2] });
  const r = JSON.parse(ctx.csp_pr_placeOverlay("/out/captions_00000.png", 30, 0, 12));
  assert.ok(calls.includes("qe.addTracks"));
  assert.equal(r.ok, false, "mock QE adds no real track, so it must refuse rather than overwrite");
  assert.match(r.error, /track/);
  assert.ok(!calls.some((c) => /overwrite/.test(c)));
});

test("premiere.jsx skips a lower empty track that sits under used ones", () => {
  // V2 empty but V3 used: the overlay must go above V3, never under it
  const { ctx, calls } = loadPremiere({ videoUsed: [0, 2] });
  const r = JSON.parse(ctx.csp_pr_placeOverlay("/out/c_00000.png", 30, 0, 5));
  assert.equal(r.ok, false);
  assert.ok(!calls.some((c) => /V2\.overwrite/.test(c)));
});

test("premiere.jsx places one overlay clip per caption on one free track", () => {
  const { ctx, calls } = loadPremiere({ videoUsed: [0] });
  const clips = [
    { first: "/out/c001_00000.png", start: 0.5, duration: 1.2 },
    { first: "/out/c002_00000.png", start: 2, duration: 0.8 },
  ];
  const r = JSON.parse(ctx.csp_pr_placeOverlays(JSON.stringify(clips), 25));
  assert.equal(r.ok, true);
  assert.equal(r.count, 2);
  assert.equal(r.track, 2);
  assert.deepEqual(
    calls.filter((c) => /overwrite/.test(c)),
    ["V2.overwrite(c001_00000.png@0.5)", "V2.overwrite(c002_00000.png@2)"]
  );
});

test("premiere.jsx places sound effects on a free audio track", () => {
  const { ctx, calls } = loadPremiere({ audioUsed: [0] });
  const r = JSON.parse(ctx.csp_pr_placeSfx("/out/sfx-pop.wav", JSON.stringify([0.5, 1.25, 3])));
  assert.equal(r.ok, true);
  assert.equal(r.count, 3);
  assert.deepEqual(
    calls.filter((c) => /overwrite/.test(c)),
    ["A2.overwrite(sfx-pop.wav@0.5)", "A2.overwrite(sfx-pop.wav@1.25)", "A2.overwrite(sfx-pop.wav@3)"]
  );
});

test("mixTimeline places clips at their timeline position from their in-point", async () => {
  // source: a ramp, value = seconds into the file / 100
  const src = new Float32Array(RATE * 10).map((_, i) => i / RATE / 100);
  const { audio, failed } = await mixTimeline(
    [
      { path: "a", start: 1, end: 3, inPoint: 4, speed: 1 },
      { path: "broken", start: 0, end: 1, inPoint: 0, speed: 1 },
    ],
    5,
    (p) => (p === "broken" ? new ArrayBuffer(1) : new ArrayBuffer(8)),
    async (b) => {
      if (b.byteLength === 1) throw new Error("bad");
      return src;
    }
  );
  assert.deepEqual(failed, ["broken"]);
  assert.equal(audio.length, RATE * 3);
  assert.equal(audio[RATE * 0.5], 0, "silence before the clip");
  assert.ok(Math.abs(audio[RATE * 1] - 0.04) < 1e-4, "timeline 1 s = source 4 s");
  assert.ok(Math.abs(audio[RATE * 2.5] - 0.055) < 1e-4, "timeline 2.5 s = source 5.5 s");
});

test("mixTimeline averages overlapping clips and honours speed", async () => {
  const one = new Float32Array(RATE * 4).fill(1);
  const ramp = new Float32Array(RATE * 8).map((_, i) => i / RATE / 100);
  const { audio } = await mixTimeline(
    [
      { path: "one", start: 0, end: 2, inPoint: 0, speed: 1 },
      { path: "one", start: 0, end: 2, inPoint: 0, speed: 1 },
      { path: "ramp", start: 2, end: 3, inPoint: 0, speed: 2 },
    ],
    10,
    (p) => new TextEncoder().encode(p).buffer as ArrayBuffer,
    async (b) => (new TextDecoder().decode(b) === "one" ? one : ramp)
  );
  assert.equal(audio[100], 1, "two full-scale clips average to 1, not 2");
  assert.ok(Math.abs(audio[RATE * 2.5] - 0.01) < 1e-4, "0.5 s into a 2× clip = 1 s of source");
});
