/**
 * Panel side of offline transcription: starts the Whisper worker and keeps
 * the downloaded model and engine files on disk, so later runs need no
 * internet. Files live in:
 *   macOS:   ~/Library/Application Support/CaptionStudioPro/models
 *   Windows: %APPDATA%\CaptionStudioPro\models
 * Builds made with `build.mjs --with-model=…` also carry a model inside the
 * extension's own models/ folder, so it works with no download at all.
 */
import type { FromWorker, OfflineModel, ToWorker } from "./whisper.worker";

function require(mod: string): any {
  const w = window as any;
  const req = w.cep_node?.require || w.require;
  if (!req) throw new Error("Node.js is not enabled for this panel.");
  return req(mod);
}

export type { OfflineModel };

export interface OfflineResult {
  chunks: { text: string; start: number; end: number }[];
  wordLevel: boolean;
  language: string;
}

/** WebAssembly SIMD: needed by the speech engine (Chromium 91+, i.e. 2024+ Adobe apps). */
export function offlineSupported(): boolean {
  try {
    // (module (func (result v128) i32.const 0 i8x16.splat i8x16.popcnt))
    const simd = new Uint8Array([
      0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11,
    ]);
    return typeof WebAssembly === "object" && WebAssembly.validate(simd) && typeof Worker === "function";
  } catch {
    return false;
  }
}

function modelDir(): string {
  const path = require("path");
  const os = require("os");
  const base =
    os.platform() === "win32"
      ? require("process").env.APPDATA || path.join(os.homedir(), "AppData", "Roaming")
      : path.join(os.homedir(), "Library", "Application Support");
  return path.join(base, "CaptionStudioPro", "models");
}

// build.mjs names bundled files the same way; keep the two in step.
function cacheName(key: string): string {
  const crypto = require("crypto");
  const hash = crypto.createHash("sha1").update(key).digest("hex").slice(0, 16);
  const name = (key.split("?")[0].split("/").pop() || "file").replace(/[^\w.-]/g, "_").slice(-60);
  return `${hash}-${name}`;
}

function cacheFile(key: string): string {
  return require("path").join(modelDir(), cacheName(key));
}

/** The extension's own models/ folder (set by the panel), for bundled models. */
let bundledDir = "";
export function useBundledModels(dir: string) {
  bundledDir = dir;
}

function readFile(file: string): ArrayBuffer | null {
  try {
    const buf: Uint8Array = require("fs").readFileSync(file);
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  } catch {
    return null;
  }
}

function readCache(key: string): ArrayBuffer | null {
  return readFile(cacheFile(key)) ?? (bundledDir ? readFile(require("path").join(bundledDir, cacheName(key))) : null);
}

/** Models shipped inside the extension, listed in models/bundled.json. */
export function bundledModels(): Set<OfflineModel> {
  const out = new Set<OfflineModel>();
  if (!bundledDir) return out;
  try {
    const list = JSON.parse(require("fs").readFileSync(require("path").join(bundledDir, "bundled.json"), "utf8"));
    for (const m of list.models || []) out.add(m);
  } catch {
    // this build carries no model
  }
  return out;
}

function writeCache(key: string, data: ArrayBuffer) {
  const fs = require("fs");
  try {
    fs.mkdirSync(modelDir(), { recursive: true });
    const file = cacheFile(key);
    // write then rename, so an interrupted download never leaves a half file
    fs.writeFileSync(file + ".part", new Uint8Array(data));
    fs.renameSync(file + ".part", file);
  } catch (err) {
    console.warn("Could not save model file", err);
  }
}

/** Models already on disk, so the panel can say "no download needed". */
export function downloadedModels(): Set<OfflineModel> {
  const out = bundledModels();
  try {
    const index = readCache("__index__");
    if (index) for (const m of JSON.parse(new TextDecoder().decode(index))) out.add(m);
  } catch {
    // no index yet
  }
  return out;
}

function markDownloaded(model: OfflineModel) {
  if (bundledModels().has(model)) return;
  const set = downloadedModels();
  for (const m of bundledModels()) set.delete(m);
  set.add(model);
  writeCache("__index__", new TextEncoder().encode(JSON.stringify([...set])).buffer as ArrayBuffer);
}

let worker: Worker | null = null;
let busy = false;

function getWorker(workerPath: string): Worker {
  if (worker) return worker;
  // A blob URL works under file:// without extra browser flags.
  const fs = require("fs");
  const code: string = fs.readFileSync(workerPath, "utf8");
  const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
  worker = new Worker(url);
  worker.addEventListener("message", (e: MessageEvent<FromWorker>) => {
    const msg = e.data;
    if (msg.type === "cache-get") {
      const data = readCache(msg.key);
      const reply: ToWorker = { type: "cache-result", id: msg.id, data };
      worker!.postMessage(reply, data ? [data] : []);
    } else if (msg.type === "cache-put") {
      writeCache(msg.key, msg.data);
    }
  });
  return worker;
}

/** Transcribes 16 kHz mono audio on this computer. */
export function transcribeOffline(
  workerPath: string,
  audio: Float32Array,
  opts: { model: OfflineModel; language: string; translate?: boolean; onProgress?: (stage: string, pct: number) => void }
): Promise<OfflineResult> {
  if (busy) return Promise.reject(new Error("A transcription is already running."));
  if (!offlineSupported()) {
    return Promise.reject(
      new Error(
        "Offline mode needs After Effects or Premiere Pro 2024 or newer. Update the app, or switch to Server mode."
      )
    );
  }
  busy = true;
  const w = getWorker(workerPath);
  return new Promise((resolve, reject) => {
    const done = () => {
      busy = false;
      w.removeEventListener("message", onMessage);
      w.removeEventListener("error", onError);
    };
    const onMessage = (e: MessageEvent<FromWorker>) => {
      const msg = e.data;
      if (msg.type === "progress") opts.onProgress?.(msg.stage, msg.progress);
      else if (msg.type === "error") {
        done();
        reject(new Error(msg.message));
      } else if (msg.type === "result") {
        done();
        markDownloaded(opts.model);
        resolve(msg);
      }
    };
    const onError = (e: ErrorEvent) => {
      done();
      worker?.terminate();
      worker = null;
      reject(new Error(e.message || "The speech engine stopped unexpectedly."));
    };
    w.addEventListener("message", onMessage);
    w.addEventListener("error", onError);
    const req: ToWorker = {
      type: "transcribe",
      audio,
      model: opts.model,
      language: opts.language || "auto",
      task: opts.translate ? "translate" : "transcribe",
    };
    w.postMessage(req);
  });
}
