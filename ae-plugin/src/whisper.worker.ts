/// <reference lib="webworker" />
/**
 * Offline speech recognition for the panel (After Effects and Premiere Pro):
 * Whisper running in WebAssembly inside the panel itself. No server, no API
 * key, nothing uploaded. The speech model and engine are downloaded once and
 * kept on disk by the panel (see offline.ts), so later runs work offline.
 *
 * The build wraps this file so `process` is undefined here: CEP panels run
 * with Node enabled, and transformers.js would otherwise pick its Node build.
 */
import { pipeline, env, Tensor } from "@huggingface/transformers";
import { asrChunks, detectLanguage } from "../../shared/whisperLanguage";

export type OfflineModel = "tiny" | "base" | "small";

export type ToWorker =
  | { type: "transcribe"; audio: Float32Array; model: OfflineModel; language: string; task: "transcribe" | "translate" }
  | { type: "cache-result"; id: number; data: ArrayBuffer | null };

export type FromWorker =
  | { type: "progress"; stage: string; progress: number }
  | { type: "result"; chunks: { text: string; start: number; end: number }[]; wordLevel: boolean; language: string }
  | { type: "error"; message: string }
  | { type: "cache-get"; id: number; key: string }
  | { type: "cache-put"; key: string; data: ArrayBuffer };

const post = (msg: FromWorker, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(msg, transfer);

// --- disk cache, kept by the panel through messages -------------------------
let nextId = 1;
const pending = new Map<number, (data: ArrayBuffer | null) => void>();

const diskCache = {
  async match(request: string | Request) {
    const key = typeof request === "string" ? request : request.url;
    const id = nextId++;
    const data = await new Promise<ArrayBuffer | null>((resolve) => {
      pending.set(id, resolve);
      post({ type: "cache-get", id, key });
    });
    return data ? new Response(data, { status: 200 }) : undefined;
  },
  async put(request: string | Request, response: Response) {
    const key = typeof request === "string" ? request : request.url;
    const data = await response.arrayBuffer();
    post({ type: "cache-put", key, data }, [data]);
  },
};

env.allowLocalModels = false;
env.useBrowserCache = false;
env.useCustomCache = true;
env.customCache = diskCache as any;
const onnx = (env.backends as any).onnx;
if (onnx?.wasm) {
  onnx.wasm.numThreads = 1; // no SharedArrayBuffer in CEP panels
  onnx.wasm.proxy = false;
}

// --- model ------------------------------------------------------------------
const loaded = new Map<string, Promise<any>>();

async function load(size: OfflineModel) {
  // *_timestamped exports have the alignment heads needed for word timing.
  const candidates = [`onnx-community/whisper-${size}_timestamped`, `onnx-community/whisper-${size}`];
  let lastErr: unknown;
  for (const model of candidates) {
    if (!loaded.has(model)) {
      const files: Record<string, { loaded: number; total: number }> = {};
      loaded.set(
        model,
        pipeline("automatic-speech-recognition", model, {
          device: "wasm",
          dtype: "q8",
          progress_callback: (p: any) => {
            if (p.status === "progress" && p.file && p.total) {
              files[p.file] = { loaded: p.loaded, total: p.total };
              const all = Object.values(files);
              const pct = all.reduce((a, f) => a + f.loaded, 0) / all.reduce((a, f) => a + f.total, 0);
              const mb = (n: number) => Math.round(n / 1048576);
              const got = all.reduce((a, f) => a + f.loaded, 0);
              const size = all.reduce((a, f) => a + f.total, 0);
              post({
                type: "progress",
                stage: `Downloading the speech model, one time only: ${mb(got)} of ${mb(size)} MB…`,
                progress: Math.round(pct * 100),
              });
            }
          },
        } as any)
      );
    }
    try {
      return await loaded.get(model)!;
    } catch (err) {
      loaded.delete(model);
      lastErr = err;
    }
  }
  const why = lastErr instanceof Error ? lastErr.message : String(lastErr);
  throw new Error(
    `Could not load the speech model (${why}). The first run needs internet to download it; after that it works offline.`
  );
}

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const msg = e.data;
  if (msg.type === "cache-result") {
    pending.get(msg.id)?.(msg.data);
    pending.delete(msg.id);
    return;
  }
  if (msg.type !== "transcribe") return;
  try {
    post({ type: "progress", stage: "Loading speech model…", progress: 0 });
    const asr = await load(msg.model);

    let language = msg.language;
    if (!language || language === "auto") {
      post({ type: "progress", stage: "Detecting spoken language…", progress: 100 });
      language = await detectLanguage(asr, msg.audio, Tensor as any);
    }

    post({ type: "progress", stage: "Transcribing on this computer…", progress: 100 });
    const base = { chunk_length_s: 30, stride_length_s: 5, task: msg.task, language };
    let wordLevel = true;
    let out: any;
    try {
      out = await asr(msg.audio, { ...base, return_timestamps: "word" });
    } catch {
      wordLevel = false;
      out = await asr(msg.audio, { ...base, return_timestamps: true });
    }
    post({ type: "result", chunks: asrChunks(out), wordLevel, language });
  } catch (err: any) {
    post({ type: "error", message: err?.message || String(err) });
  }
};
