/**
 * Caption Studio Pro: one CEP panel for After Effects and Premiere Pro.
 *
 * Flow: get the timeline's audio (AE renders the comp; Premiere's clips are
 * decoded and mixed here) → transcribe on this computer with Whisper (or on a
 * server) → Caption Doctor fixes timing and text → review → add to the
 * timeline: native animated text layers in AE; an animated transparent
 * overlay clip, an editable caption track and sound effects in Premiere.
 */
import { DEFAULT_PRESETS } from "../../src/constants/presets";
import { ANIMATION_OPTIONS, EXIT_OPTIONS } from "../../src/constants/motion";
import { SFX_OPTIONS, encodeWav, synthesizeSfx, sfxFires } from "../../shared/sfx";
import { TARGET_LANGUAGES } from "../../src/constants/languages";
import { applySpokenScript, engineLanguage, SPOKEN_LANGUAGES, wrongScriptHint } from "../../src/lib/spokenLanguages";
import { groupWords, segmentsToWords } from "../../src/lib/captionGrouping";
import { fixCaptions, type FixOptions } from "../../shared/captionFixer";
import { generateAfterEffectsScript, isHighlighted } from "../../shared/afterEffects";
import { drawCaption, activeCaptionAt, REFERENCE_HEIGHT } from "../../shared/renderCaption";
import { ACTIVE_WORD_OPTIONS } from "../../shared/karaoke";
import { parseSubtitles, toSrt } from "../../shared/subtitles";
import type { PresetStyle } from "../../src/types";
import { decodeAudioFile, encodeWav16, resample, toBase64 } from "./audio";
import { compareVersions } from "./version";
import { bundledModels, downloadedModels, offlineSupported, transcribeOffline, useBundledModels, type OfflineModel } from "./offline";
import { browserDecode, mixTimeline, RATE } from "./premiereAudio";

declare const __DEFAULT_SERVER_URL__: string;
declare const __PLUGIN_VERSION__: string;
declare const __SUPPORT_UPI__: string;

type Caption = { id: string; text: string; start: number; end: number; words?: { start: number; end: number }[] };
type Host = "AEFT" | "PPRO";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const w = window as any;

// ---------- Environment bridges ----------

function hostApp(): Host {
  try {
    const env = JSON.parse(w.__adobe_cep__.getHostEnvironment());
    if (env.appName === "PPRO") return "PPRO";
  } catch {
    // outside an Adobe app (tests): assume After Effects
  }
  return "AEFT";
}
const HOST: Host = hostApp();
const APP_NAME = HOST === "PPRO" ? "Premiere Pro" : "After Effects";

function evalHost(script: string): Promise<string> {
  const cep = w.__adobe_cep__;
  if (!cep) return Promise.reject(new Error(`This panel must run inside ${APP_NAME}.`));
  return new Promise((resolve, reject) =>
    cep.evalScript(script, (result: string) => {
      if (result === "EvalScript error.") reject(new Error(`${APP_NAME} reported a script error.`));
      else resolve(result);
    })
  );
}

async function hostJson<T = any>(fn: string): Promise<T> {
  const raw = await evalHost(fn);
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(`Unexpected reply from ${APP_NAME}: ${String(raw).slice(0, 120)}`);
  }
}

function nodeRequire(mod: string): any {
  const req = w.cep_node?.require || w.require;
  if (!req) throw new Error("Node.js is not enabled for this panel (check the manifest).");
  return req(mod);
}

/** Absolute path of a file inside the extension folder. */
function extensionFile(name: string): string {
  return nodeRequire("url").fileURLToPath(new URL(name, location.href));
}

function openUrl(url: string) {
  if (w.cep?.util?.openURLInDefaultBrowser) w.cep.util.openURLInDefaultBrowser(url);
  else window.open(url, "_blank");
}

function readFile(path: string): ArrayBuffer {
  const buf: Uint8Array = nodeRequire("fs").readFileSync(path);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

// ---------- Settings ----------

const store = {
  get: (k: string, d = "") => localStorage.getItem(`csp.ae.${k}`) ?? d,
  set: (k: string, v: string) => localStorage.setItem(`csp.ae.${k}`, v),
};

function serverUrl() {
  return store.get("server", __DEFAULT_SERVER_URL__).replace(/\/+$/, "");
}

function clientId() {
  let id = store.get("clientId");
  if (!id) {
    id = "ae-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
    store.set("clientId", id);
  }
  return id;
}

function headers(json = false): Record<string, string> {
  const h: Record<string, string> = { "X-Client-Id": clientId() };
  const key = store.get("license");
  if (key) h["X-License-Key"] = key;
  if (json) h["Content-Type"] = "application/json";
  return h;
}

async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(serverUrl() + path, init);
  } catch {
    throw new Error(`Can't reach ${serverUrl()}. Check the server URL, or use "This computer".`);
  }
  const type = res.headers.get("content-type") || "";
  const body = type.includes("json") ? await res.json().catch(() => ({})) : await res.text();
  if (!res.ok) {
    const err = new Error((body as any)?.error || `Server error (${res.status})`) as Error & { code?: string };
    err.code = (body as any)?.code;
    throw err;
  }
  return body as T;
}

// ---------- State ----------

interface Timeline {
  name: string;
  width: number;
  height: number;
  duration: number;
  fps: number;
  audioCount: number;
  audioClips?: { path: string; start: number; end: number; inPoint: number; speed: number }[];
  projectPath?: string;
}

let config: any = null;
let timeline: Timeline | null = null;
let captions: Caption[] = [];
let beforeFix: Caption[] | null = null;
let busy = false;
let cancelled = false;
let chosenFile: string | null = null;

function setStatus(el: string, msg: string, kind: "" | "error" | "ok" = "") {
  const node = $(el);
  node.textContent = msg;
  node.className = "hint" + (kind ? " " + kind : "");
}

function setBusy(on: boolean) {
  busy = on;
  $("progress").hidden = !on;
  ($("transcribe") as HTMLButtonElement).disabled = on;
  ($("create") as HTMLButtonElement).disabled = on || captions.length === 0;
}

const fmt = (t: number) => {
  const m = Math.floor(t / 60);
  const s = (t % 60).toFixed(1).padStart(4, "0");
  return `${m}:${s}`;
};

let idSeq = 0;
const withIds = (list: { text: string; start: number; end: number; words?: Caption["words"] }[]): Caption[] =>
  list.map((c) => ({
    id: `c${++idSeq}`,
    text: c.text,
    start: Number(c.start),
    end: Number(c.end),
    ...(Array.isArray(c.words) ? { words: c.words.map((w) => ({ start: Number(w.start), end: Number(w.end) })) } : {}),
  }));

// ---------- Support the developer ----------

function renderSupport(cfg: any) {
  const s = cfg?.support;
  if (s?.message) $("support-msg").textContent = s.message;
  const img = $("support-qr") as HTMLImageElement;
  if (s?.qrUrl) img.src = /^https?:/i.test(s.qrUrl) ? s.qrUrl : serverUrl() + s.qrUrl;
  img.onerror = () => (img.hidden = true);
  const upiId = s ? s.upiId : __SUPPORT_UPI__;
  const upi = $("support-upi");
  upi.hidden = !upiId;
  upi.textContent = upiId ? `UPI: ${upiId}` : "";
  const links: { label: string; url: string }[] = s?.links?.length
    ? s.links
    : s?.link
      ? [{ label: s.linkLabel || "Support on the web", url: s.link }]
      : [];
  const box = $("support-links");
  box.innerHTML = "";
  for (const l of links) {
    const b = document.createElement("button");
    b.className = "primary";
    b.textContent = l.label;
    b.onclick = () => openUrl(l.url);
    box.appendChild(b);
  }
  box.hidden = !links.length;
  const today = new Date().toISOString().slice(0, 10);
  if (store.get("supportSeen") !== today) {
    ($("support") as HTMLDetailsElement).open = true;
    store.set("supportSeen", today);
  }
}

// ---------- Server (optional) ----------

async function refreshServer() {
  const badge = $("plan-badge");
  const gem = document.querySelector<HTMLInputElement>("input[name=engine][value=gemini]")!;
  const wsp = document.querySelector<HTMLInputElement>("input[name=engine][value=whisper]")!;
  try {
    config = await api("/api/config");
    const me = await api("/api/me", { headers: headers() }).catch(() => null);
    badge.textContent = "Server connected";
    badge.className = "badge pro";
    setStatus("account-msg", me?.licenseError || `Connected to ${serverUrl()}.`, me?.licenseError ? "error" : "ok");
    gem.disabled = !config.cloudTranscription;
    wsp.disabled = config.serverWhisper === false;
    $("gemini-off").hidden = !!config.cloudTranscription;
    $("whisper-off").hidden = config.serverWhisper !== false;
    renderSupport(config);
  } catch (e: any) {
    config = null;
    badge.textContent = "Offline mode";
    badge.className = "badge";
    gem.disabled = true;
    wsp.disabled = true;
    setStatus("account-msg", `No server (${e.message}). Everything except Gemini works without one.`);
    renderSupport(null);
  }
  if ((gem.checked && gem.disabled) || (wsp.checked && wsp.disabled)) {
    document.querySelector<HTMLInputElement>("input[name=engine][value=offline]")!.checked = true;
  }
  syncEngine();
}

// ---------- Timeline ----------

async function refreshTimeline() {
  try {
    if (HOST === "PPRO") {
      const info = await hostJson("csp_pr_getSequenceInfo()");
      if (!info.ok) throw new Error(info.error);
      timeline = { ...info, audioCount: info.audioClips.length };
    } else {
      const info = await hostJson("csp_getCompInfo()");
      if (!info.ok) throw new Error(info.error);
      timeline = { ...info, audioCount: info.audioLayers };
    }
    const t = timeline!;
    const what = HOST === "PPRO" ? "audio clip" : "audio layer";
    setStatus(
      "comp-info",
      `${t.name} · ${t.width}×${t.height} · ${t.fps} fps · ${t.duration.toFixed(1)}s · ${t.audioCount} ${what}${t.audioCount === 1 ? "" : "s"}`,
      t.audioCount || chosenFile ? "" : "error"
    );
    sizePreview();
  } catch (e: any) {
    timeline = null;
    setStatus("comp-info", e.message, "error");
  }
}

// ---------- Audio ----------

/** 16 kHz mono audio of the timeline (or of the chosen file). */
async function getAudio(): Promise<Float32Array> {
  if (chosenFile) {
    setStatus("status", "Reading the file…");
    const bytes = readFile(chosenFile);
    if (/\.(wav|aif|aiff)$/i.test(chosenFile)) {
      try {
        const d = decodeAudioFile(bytes.slice(0));
        return resample(d.samples, d.sampleRate, RATE);
      } catch {
        // fall through to the browser decoder
      }
    }
    try {
      return await browserDecode(bytes);
    } catch {
      throw new Error("This file's audio can't be read. Try a WAV, MP3, MP4 or M4A file.");
    }
  }

  await refreshTimeline();
  if (!timeline) throw new Error(HOST === "PPRO" ? "Open a sequence first." : "Open or select a composition first.");

  if (HOST === "PPRO") {
    if (!timeline.audioClips?.length) throw new Error("This sequence has no audio clips on unmuted tracks.");
    const { audio, failed } = await mixTimeline(timeline.audioClips, timeline.duration, readFile, browserDecode, (d, n) =>
      setStatus("status", `Reading audio clips (${d}/${n})…`)
    );
    if (failed.length === new Set(timeline.audioClips.map((c) => c.path)).size) {
      throw new Error(
        "The audio in this sequence can't be read here. Export the audio as WAV (File › Export › Media) and use “Use an audio or video file…”."
      );
    }
    if (failed.length) setStatus("status", `Skipped ${failed.length} file(s) that can't be read.`);
    return audio;
  }

  setStatus("status", "Rendering comp audio in After Effects…");
  const rendered = await hostJson("csp_renderAudio()");
  if (!rendered.ok) throw new Error(rendered.error);
  try {
    const d = decodeAudioFile(readFile(rendered.path));
    return resample(d.samples, d.sampleRate, RATE);
  } finally {
    try {
      nodeRequire("fs").unlinkSync(rendered.path);
    } catch {
      evalHost(`csp_deleteFile(${JSON.stringify(rendered.path)})`).catch(() => {});
    }
  }
}

// ---------- Updates ----------

/** GET a small JSON file with Node (no CORS from the panel's file:// page). */
function getJson(url: string, timeoutMs = 5000): Promise<any> {
  return new Promise((resolve, reject) => {
    let lib: any;
    try {
      lib = nodeRequire(url.startsWith("https:") ? "https" : "http");
    } catch (e) {
      return reject(e);
    }
    const req = lib.get(url, { timeout: timeoutMs }, (res: any) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return getJson(new URL(res.headers.location, url).toString(), timeoutMs).then(resolve, reject);
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (d: string) => (body += d.length + body.length < 65536 ? d : ""));
      res.on("end", () => {
        try {
          resolve(JSON.parse(body));
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
  });
}

/** Shows a banner when the website has a newer plugin. Silent on any failure. */
async function checkForUpdate() {
  $("plugin-version").textContent = `v${__PLUGIN_VERSION__}`;
  const site = serverUrl();
  if (/localhost|127\.0\.0\.1/.test(site)) return;
  try {
    const info = await getJson(`${site}/downloads/plugin-version.json`);
    if (typeof info?.version !== "string" || compareVersions(info.version, __PLUGIN_VERSION__) <= 0) return;
    $("update-text").textContent = `Caption Studio ${info.version} is available (you have ${__PLUGIN_VERSION__}).`;
    $("update-banner").hidden = false;
    const link = typeof info.download === "string" ? new URL(info.download, site + "/").toString() : site;
    $("update-get").onclick = () => openUrl(link);
  } catch {
    /* offline or no site: nothing to say */
  }
}

// ---------- Transcription ----------

function engine(): "offline" | "whisper" | "gemini" {
  return (document.querySelector<HTMLInputElement>("input[name=engine]:checked")?.value as any) || "offline";
}

function syncEngine() {
  const e = engine();
  $("whisper-opts").hidden = e === "gemini";
  $("gemini-opts").hidden = e !== "gemini";
  $("offline-hint").hidden = e !== "offline";
  store.set("engine", e);
  labelModels();
}

function labelModels() {
  const have = HOST && engine() === "offline" ? safeDownloaded() : new Set<OfflineModel>();
  const sel = $("whisper-model") as HTMLSelectElement;
  const sizes: Record<string, string> = { tiny: "40 MB", base: "80 MB", small: "250 MB" };
  const names: Record<string, string> = { tiny: "Fast", base: "Balanced", small: "Accurate" };
  for (const o of Array.from(sel.options)) {
    o.textContent = `${names[o.value]} (${have.has(o.value as OfflineModel) ? "downloaded" : sizes[o.value]})`;
  }
  updateModelNote(have);
}

/** Languages the small models handle noticeably worse than English. */
const HARD_LANGUAGES = new Set(["hi", "hinglish", "ta", "te", "bn", "ur", "mr", "gu", "kn", "ml", "pa", "ne", "si", "my", "km", "lo", "am", "yo", "sw", "th", "vi", "ar", "fa"]);

/** Tells the user what the next transcription will download, and when a bigger model helps. */
function updateModelNote(have = safeDownloaded()) {
  const note = $("model-note");
  const btn = $("transcribe");
  const model = ($("whisper-model") as HTMLSelectElement).value;
  const lang = ($("spoken-language") as HTMLSelectElement).value;
  const names: Record<string, string> = { tiny: "Fast", base: "Balanced", small: "Accurate" };
  const sizes: Record<string, string> = { tiny: "40 MB", base: "80 MB", small: "250 MB" };
  const parts: string[] = [];
  const offline = engine() === "offline";
  const needsDownload = offline && !have.has(model as OfflineModel);
  if (offline) {
    parts.push(
      needsDownload
        ? `${names[model]} isn't downloaded yet: the first transcription downloads about ${sizes[model]} once, then it works offline.`
        : bundledModels().has(model as OfflineModel)
          ? `${names[model]} comes with the plugin and works offline.`
          : `${names[model]} is downloaded and works offline.`
    );
  }
  if (model !== "small" && HARD_LANGUAGES.has(lang)) {
    parts.push("For this language, Accurate gives much better captions than the smaller models.");
  }
  note.textContent = parts.join(" ");
  note.hidden = !parts.length;
  btn.textContent = needsDownload ? `Download ${names[model]} (${sizes[model]}) & transcribe` : "Transcribe";
}

function safeDownloaded(): Set<OfflineModel> {
  try {
    return downloadedModels();
  } catch {
    return new Set();
  }
}

function doctorOptions(): FixOptions {
  return {
    removeFillers: ($("fx-fillers") as HTMLInputElement).checked,
    removeStutters: ($("fx-stutters") as HTMLInputElement).checked,
    fixCasing: ($("fx-casing") as HTMLInputElement).checked,
    maskProfanity: ($("fx-profanity") as HTMLInputElement).checked,
    maxChars: Number(($("fx-maxchars") as HTMLInputElement).value) || 0,
    minDuration: Number(($("fx-min") as HTMLInputElement).value) || 0,
    dictionary: ($("fx-dict") as HTMLTextAreaElement).value,
    maxWords: Number(($("max-words") as HTMLSelectElement).value) || 0,
  };
}

/** Applies the Caption Doctor and reports what it changed. */
function runDoctor(auto: boolean) {
  if (!captions.length) return;
  const result = fixCaptions(captions, doctorOptions());
  beforeFix = captions;
  captions = result.captions;
  $("undo-fix").hidden = result.total === 0;
  const summary = result.report.map((r) => `${r.label}: ${r.count}`).join(" · ");
  setStatus(
    "fix-report",
    result.total === 0 ? "No issues found." : `${auto ? "Auto-fixed: " : "Fixed: "}${summary}`,
    "ok"
  );
  renderCaptions();
}

async function transcribe() {
  if (busy) return;
  setBusy(true);
  setStatus("fix-report", "");
  try {
    const e = engine();
    const pcm = await getAudio();
    if (pcm.length < RATE * 0.3) throw new Error("There's less than a second of audio to transcribe.");
    const maxWords = Number(($("max-words") as HTMLSelectElement).value);
    const chosenLanguage = ($("spoken-language") as HTMLSelectElement).value;
    const language = engineLanguage(chosenLanguage);
    const translate = ($("translate-en") as HTMLInputElement).checked;
    let detected: string | undefined;

    if (e === "offline") {
      const model = ($("whisper-model") as HTMLSelectElement).value as OfflineModel;
      const res = await transcribeOffline(extensionFile("whisper-worker.js"), pcm, {
        model,
        language,
        translate,
        onProgress: (stage, pct) => setStatus("status", pct && pct < 100 ? `${stage} ${pct}%` : stage),
      });
      const words = res.wordLevel ? res.chunks : segmentsToWords(res.chunks);
      captions = withIds(groupWords(words, { maxWords, maxChars: maxWords > 3 ? 32 : 18 }));
      detected = res.language;
      labelModels();
    } else {
      setStatus("status", e === "whisper" ? "Transcribing on the server…" : "Transcribing with Gemini…");
      const audio = toBase64(encodeWav16(pcm, RATE));
      const body =
        e === "whisper"
          ? { engine: "whisper", audio, mimeType: "audio/wav", whisperModel: ($("whisper-model") as HTMLSelectElement).value, language, translate, maxWords }
          : {
              engine: "gemini",
              audio,
              mimeType: "audio/wav",
              targetLanguage: ($("target-language") as HTMLSelectElement).value,
              promptContext: `Split into captions of at most ${maxWords} words.`,
            };
      const res = await api<{ transcript: Caption[]; language?: string }>("/api/transcribe", {
        method: "POST",
        headers: headers(true),
        body: JSON.stringify(body),
      });
      captions = withIds(res.transcript);
      detected = res.language;
    }

    if (!translate) captions = applySpokenScript(chosenLanguage, captions);
    // Whisper can stretch the last word into trailing silence: keep every
    // caption inside the audio.
    const audioEnd = pcm.length / RATE;
    captions = captions
      .map((c) => ({ ...c, end: Math.min(c.end, audioEnd) }))
      .filter((c) => c.start < c.end && c.text.trim());
    if (!captions.length) throw new Error("No speech was found in the audio.");
    runDoctor(true);
    const lang = detected ? SPOKEN_LANGUAGES.find((l) => l.code === detected)?.name ?? detected : null;
    const autoDetected = ($("spoken-language") as HTMLSelectElement).value === "auto";
    const scriptHint = wrongScriptHint(detected, captions.map((c) => c.text).join(" "));
    setStatus(
      "status",
      `Done: ${captions.length} captions${lang ? ` · ${lang}` : ""}.` +
        (scriptHint
          ? ` ${scriptHint}`
          : lang && autoDetected
            ? ` Wrong language? Choose it under Spoken language and transcribe again.`
            : ""),
      scriptHint ? "error" : "ok"
    );
  } catch (err: any) {
    setStatus("status", err.message || String(err), "error");
    if (err.code === "whisper_unavailable") $("whisper-off").hidden = false;
  } finally {
    setBusy(false);
  }
}

function renderCaptions() {
  const list = $("captions");
  list.innerHTML = "";
  captions.forEach((c, i) => {
    const row = document.createElement("div");
    row.className = "cap";
    const time = document.createElement("time");
    time.textContent = fmt(c.start);
    time.title = `${fmt(c.start)} → ${fmt(c.end)}`;
    const input = document.createElement("input");
    input.value = c.text;
    input.setAttribute("aria-label", `Caption ${i + 1}`);
    input.addEventListener("input", () => (captions[i].text = input.value));
    const del = document.createElement("button");
    del.textContent = "×";
    del.title = "Remove caption";
    del.addEventListener("click", () => {
      captions.splice(i, 1);
      renderCaptions();
    });
    row.append(time, input, del);
    list.append(row);
  });
  $("captions-card").hidden = captions.length === 0;
  $("caption-count").textContent = `${captions.length} captions`;
  ($("create") as HTMLButtonElement).disabled = busy || captions.length === 0;
}

// ---------- Style & preview ----------

function currentStyle(): PresetStyle {
  const preset = DEFAULT_PRESETS.find((p) => p.id === ($("preset") as HTMLSelectElement).value) || DEFAULT_PRESETS[0];
  const textCase = ($("text-case") as HTMLSelectElement).value;
  const exit = ($("exit") as HTMLSelectElement).value;
  return {
    ...preset,
    animationType: ($("animation") as HTMLSelectElement).value as PresetStyle["animationType"],
    exitTransition: exit !== "off",
    exitType: (exit === "off" ? preset.exitType : exit) as PresetStyle["exitType"],
    sfxType: ($("sfx") as HTMLSelectElement).value as PresetStyle["sfxType"],
    yOffset: Number(($("y-offset") as HTMLInputElement).value),
    activeWordMode: ($("active-word") as HTMLSelectElement).value as PresetStyle["activeWordMode"],
    activeWordColor: ($("active-color") as HTMLInputElement).value,
    autoKeywords: ($("auto-keywords") as HTMLInputElement).checked,
    autoEmoji: ($("auto-emoji") as HTMLInputElement).checked,
    ...(textCase ? { textCase: textCase as PresetStyle["textCase"] } : {}),
  };
}

function sizePreview() {
  const canvas = $("preview") as HTMLCanvasElement;
  const W = 320;
  const aspect = timeline ? timeline.height / timeline.width : 9 / 16;
  canvas.width = aspect > 1 ? Math.round(W / 1.6) : W;
  canvas.height = Math.round(canvas.width * Math.min(aspect, 1.78));
}

function startPreview() {
  const canvas = $("preview") as HTMLCanvasElement;
  const ctx = canvas.getContext("2d")!;
  const loop = 1.8;
  const t0 = performance.now();
  const frame = () => {
    const t = ((performance.now() - t0) / 1000) % loop;
    const cw = canvas.width;
    const ch = canvas.height;
    const g = ctx.createLinearGradient(0, 0, cw, ch);
    g.addColorStop(0, "#3a3f4b");
    g.addColorStop(1, "#1d2027");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cw, ch);
    const sample = captions.find((c) => c.text.trim())?.text || "Your caption here";
    const cap = { text: sample, start: 0.15, end: 1.55 };
    if (t >= cap.start && t <= cap.end) drawCaption(ctx, cap, t, currentStyle(), cw, ch, ch / REFERENCE_HEIGHT);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// ---------- Add to timeline ----------

async function createAfterEffects() {
  await refreshTimeline();
  if (!timeline) throw new Error("Open or select a composition first.");
  setStatus("create-msg", "Building caption layers…");
  const script = generateAfterEffectsScript({
    captions: captions.filter((c) => c.text.trim()),
    style: currentStyle(),
    width: timeline.width,
    height: timeline.height,
    fps: timeline.fps,
    duration: timeline.duration,
    projectName: timeline.name,
    silent: true,
  });
  const result = await evalHost(script);
  if (!result.startsWith("ok:")) throw new Error(result.replace(/^error:/, "") || "After Effects didn't create the layers.");
  const [count, note] = result.slice(3).split("|");
  setStatus(
    "create-msg",
    `Added ${count} caption layers to "${timeline.name}".${note ? ` ${note[0].toUpperCase()}${note.slice(1)}.` : ""}`,
    note && /skipped/.test(note) ? "error" : "ok"
  );
}

function outputFolder(): string {
  const path = nodeRequire("path");
  const os = nodeRequire("os");
  const fs = nodeRequire("fs");
  const base = timeline?.projectPath ? path.dirname(timeline.projectPath) : path.join(os.homedir(), "Documents");
  const safe = (timeline?.name || "Sequence").replace(/[^\w -]+/g, "_").slice(0, 40);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const dir = path.join(base, "Caption Studio", `${safe} ${stamp}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function hash32(data: Uint8ClampedArray): number {
  const u = new Uint32Array(data.buffer, data.byteOffset, data.byteLength >> 2);
  let h = 2166136261;
  for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619);
  return h >>> 0;
}

function canvasPng(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(async (b) => {
      if (!b) return reject(new Error("Could not encode a frame."));
      resolve(new Uint8Array(await b.arrayBuffer()));
    }, "image/png")
  );
}

interface OverlayClip {
  first: string;
  start: number;
  duration: number;
}

/**
 * Renders each caption as its own short transparent PNG sequence (one folder
 * per caption). Frames between captions aren't written at all, and frames
 * that repeat the one before (the caption holding still) are hard links, so
 * they take no extra disk space.
 */
async function renderOverlay(dir: string, style: PresetStyle): Promise<{ clips: OverlayClip[]; bytes: number }> {
  const fs = nodeRequire("fs");
  const path = nodeRequire("path");
  const t = timeline!;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(t.width / 2) * 2;
  canvas.height = Math.round(t.height / 2) * 2;
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  const list = captions.filter((c) => c.text.trim()).sort((a, b) => a.start - b.start);
  const fps = t.fps || 30;
  const px = canvas.height / REFERENCE_HEIGHT;
  const total = list.reduce((n, c) => n + Math.max(1, Math.round((c.end - c.start) * fps)), 0);
  const clips: OverlayClip[] = [];
  let bytes = 0;
  let doneFrames = 0;

  for (let i = 0; i < list.length; i++) {
    const cap = list[i];
    const first = Math.round(cap.start * fps);
    // never run into the next caption's first frame
    const nextStart = i + 1 < list.length ? Math.round(list[i + 1].start * fps) : Infinity;
    const last = Math.min(Math.max(first + 1, Math.round(cap.end * fps)), Math.max(first + 1, nextStart));
    const folder = path.join(dir, "frames", `c${String(i + 1).padStart(4, "0")}`);
    fs.mkdirSync(folder, { recursive: true });
    const name = (n: number) => path.join(folder, `caption_${String(n).padStart(5, "0")}.png`);
    let lastHash = -1;
    for (let f = first; f < last; f++) {
      if (cancelled) throw new Error("Cancelled.");
      const n = f - first;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // sample mid-frame so the first frame already shows the entrance starting
      drawCaption(ctx, cap, Math.max(cap.start, f / fps), style, canvas.width, canvas.height, px);
      const h = hash32(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
      if (h === lastHash && n > 0) {
        try {
          fs.linkSync(name(n - 1), name(n));
        } catch {
          fs.copyFileSync(name(n - 1), name(n));
        }
      } else {
        const png = await canvasPng(canvas);
        fs.writeFileSync(name(n), png);
        bytes += png.length;
        lastHash = h;
      }
      if (++doneFrames % 15 === 0) {
        setStatus("create-msg", `Rendering animated captions… ${Math.round((doneFrames / total) * 100)}%`);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    clips.push({ first: name(0), start: first / fps, duration: (last - first) / fps });
  }
  return { clips, bytes };
}

async function createPremiere() {
  await refreshTimeline();
  if (!timeline) throw new Error("Open a sequence first.");
  const doOverlay = ($("pr-overlay") as HTMLInputElement).checked;
  const doTrack = ($("pr-track") as HTMLInputElement).checked;
  const style = currentStyle();
  const doSfx = ($("pr-sfx") as HTMLInputElement).checked && style.sfxType && style.sfxType !== "none";
  if (!doOverlay && !doTrack && !doSfx) throw new Error("Pick at least one thing to add.");

  const fs = nodeRequire("fs");
  const path = nodeRequire("path");
  const dir = outputFolder();
  const list = captions.filter((c) => c.text.trim());
  const done: string[] = [];
  const problems: string[] = [];

  if (doTrack) {
    setStatus("create-msg", "Adding the caption track…");
    const srt = path.join(dir, "captions.srt");
    fs.writeFileSync(srt, toSrt(list), "utf8");
    const r = await hostJson(`csp_pr_addCaptionTrack(${JSON.stringify(srt)})`);
    if (r.ok) done.push("caption track");
    else problems.push(r.error);
  }

  if (doOverlay) {
    const { clips, bytes } = await renderOverlay(dir, style);
    setStatus("create-msg", `Placing ${clips.length} animated captions…`);
    const r = await hostJson(`csp_pr_placeOverlays(${JSON.stringify(JSON.stringify(clips))}, ${timeline.fps})`);
    if (r.ok) done.push(`${r.count} animated captions on V${r.track} (${(bytes / 1048576).toFixed(1)} MB)`);
    else problems.push(r.error);
  }

  if (doSfx) {
    const times = list.filter((c) => sfxFires(style, isHighlighted(c.text, style.highlightTriggerWords))).map((c) => c.start);
    if (times.length) {
      const samples = synthesizeSfx(style.sfxType!, 44100);
      const vol = style.sfxVolume ?? 0.6;
      for (let i = 0; i < samples.length; i++) samples[i] *= vol;
      const wav = path.join(dir, `sfx-${style.sfxType}.wav`);
      fs.writeFileSync(wav, encodeWav(samples, 44100));
      const r = await hostJson(`csp_pr_placeSfx(${JSON.stringify(wav)}, ${JSON.stringify(JSON.stringify(times))})`);
      if (r.ok) done.push(`${r.count} sound effects`);
      else problems.push(r.error);
    }
  }

  const msg = (done.length ? `Added ${done.join(", ")}. ` : "") + problems.join(" ");
  setStatus("create-msg", msg || "Nothing was added.", problems.length ? "error" : "ok");
}

async function create() {
  if (busy || !captions.length) return;
  setBusy(true);
  cancelled = false;
  $("cancel").hidden = HOST !== "PPRO";
  try {
    if (HOST === "PPRO") await createPremiere();
    else await createAfterEffects();
  } catch (err: any) {
    setStatus("create-msg", err.message || String(err), "error");
  } finally {
    $("cancel").hidden = true;
    setBusy(false);
  }
}

// ---------- Files ----------

function pickFile(title: string, types: string[]): string | null {
  const dlg = w.cep?.fs?.showOpenDialogEx || w.cep?.fs?.showOpenDialog;
  if (!dlg) return null;
  const r = dlg(false, false, title, "", types);
  return r?.data?.[0] || null;
}

function useFile() {
  const f = pickFile("Choose an audio or video file", ["wav", "mp3", "mp4", "m4a", "aac", "mov", "aif", "aiff", "flac", "ogg", "webm"]);
  if (!f) return;
  chosenFile = f;
  setStatus("status", `Using ${f.split(/[\\/]/).pop()}. Transcribe to start (Refresh to go back to the timeline).`);
}

function importSrt() {
  const f = pickFile("Choose a subtitle file", ["srt", "vtt"]);
  if (!f) return;
  try {
    const cues = parseSubtitles(nodeRequire("fs").readFileSync(f, "utf8"));
    if (!cues.length) throw new Error("No subtitles found in that file.");
    captions = withIds(cues);
    runDoctor(true);
    setStatus("status", `Imported ${captions.length} captions.`, "ok");
  } catch (e: any) {
    setStatus("status", e.message, "error");
  }
}

function exportSrt() {
  const save = w.cep?.fs?.showSaveDialogEx;
  const path = save ? save("Save subtitles", "", ["srt"], `${timeline?.name || "captions"}.srt`)?.data : null;
  if (!path) return;
  nodeRequire("fs").writeFileSync(path, toSrt(captions), "utf8");
  setStatus("fix-report", `Saved ${path}`, "ok");
}

// ---------- Init ----------

function fillSelect(id: string, options: [string, string][], value?: string) {
  const sel = $(id) as HTMLSelectElement;
  sel.innerHTML = "";
  for (const [v, label] of options) {
    const o = document.createElement("option");
    o.value = v;
    o.textContent = label;
    sel.append(o);
  }
  if (value !== undefined && options.some(([v]) => v === value)) sel.value = value;
}

function persist(id: string, key: string) {
  const el = $(id) as HTMLInputElement | HTMLSelectElement;
  const saved = store.get(key);
  if (saved !== "") {
    if (el.type === "checkbox") (el as HTMLInputElement).checked = saved === "true";
    else el.value = saved;
  }
  el.addEventListener("change", () => store.set(key, el.type === "checkbox" ? String((el as HTMLInputElement).checked) : el.value));
}

async function loadPremiereHost() {
  // host.jsx (shared JSON helpers) is the manifest's ScriptPath; add the
  // Premiere functions on top.
  await evalHost(`$.evalFile(${JSON.stringify(extensionFile("host/premiere.jsx"))})`);
}

function init() {
  try {
    useBundledModels(extensionFile("models"));
  } catch {
    // no Node: the server mode still works
  }
  $("host-name").textContent = HOST === "PPRO" ? "for Premiere Pro" : "for After Effects";
  if (HOST === "PPRO") {
    $("timeline-title").textContent = "1 · Sequence";
    $("comp-info").textContent = "Open a sequence with audio.";
    $("ppro-opts").hidden = false;
    ($("create") as HTMLButtonElement).textContent = "Add captions to sequence";
    $("footer-note").textContent = "Files are saved in a “Caption Studio” folder next to your project.";
  }

  fillSelect("spoken-language", SPOKEN_LANGUAGES.map((l) => [l.code, l.name]), store.get("spokenLanguage", "auto"));
  fillSelect(
    "target-language",
    TARGET_LANGUAGES.map((l) => [l.code, l.code === "original" ? "Original (as spoken)" : l.name]),
    store.get("targetLanguage", "original")
  );
  fillSelect("preset", DEFAULT_PRESETS.map((p) => [p.id, p.name]), store.get("preset", DEFAULT_PRESETS[0].id));
  const applyPresetDefaults = () => {
    const p = DEFAULT_PRESETS.find((x) => x.id === ($("preset") as HTMLSelectElement).value) || DEFAULT_PRESETS[0];
    fillSelect("animation", ANIMATION_OPTIONS.map((a) => [a.value, a.label]), p.animationType);
    fillSelect("exit", [["off", "None"], ...EXIT_OPTIONS.map((e): [string, string] => [e.value, e.label])], p.exitTransition ? p.exitType || "shrink" : "off");
    fillSelect("sfx", SFX_OPTIONS.map((o) => [o.value, o.label]), p.sfxType || "none");
    ($("y-offset") as HTMLInputElement).value = String(p.yOffset);
    fillSelect("active-word", ACTIVE_WORD_OPTIONS.map((o) => [o.value, o.label]), p.activeWordMode || "off");
    const color = p.activeWordColor || p.highlightColor;
    ($("active-color") as HTMLInputElement).value = /^#[0-9a-f]{6}$/i.test(color) ? color : "#FFE600";
    ($("auto-keywords") as HTMLInputElement).checked = !!p.autoKeywords;
    ($("auto-emoji") as HTMLInputElement).checked = !!p.autoEmoji;
  };
  applyPresetDefaults();
  $("preset").addEventListener("change", applyPresetDefaults);

  ($("whisper-model") as HTMLSelectElement).value = store.get("whisperModel", "base");
  const eng = store.get("engine", "offline");
  const radio = document.querySelector<HTMLInputElement>(`input[name=engine][value=${eng}]`);
  if (radio) radio.checked = true;
  document.querySelectorAll("input[name=engine]").forEach((r) => r.addEventListener("change", syncEngine));
  $("whisper-model").addEventListener("change", () => updateModelNote());
  $("spoken-language").addEventListener("change", () => {
    // Accurate is far better for Hindi, Hinglish and similar languages: pick
    // it when it's already on this computer (the release builds carry it).
    const lang = ($("spoken-language") as HTMLSelectElement).value;
    const model = $("whisper-model") as HTMLSelectElement;
    if (HARD_LANGUAGES.has(lang) && model.value !== "small" && safeDownloaded().has("small")) {
      model.value = "small";
      store.set("whisperModel", "small");
    }
    updateModelNote();
  });
  syncEngine();

  for (const [id, key] of [
    ["spoken-language", "spokenLanguage"],
    ["target-language", "targetLanguage"],
    ["preset", "preset"],
    ["whisper-model", "whisperModel"],
    ["max-words", "maxWords"],
    ["fx-fillers", "fxFillers"],
    ["fx-stutters", "fxStutters"],
    ["fx-casing", "fxCasing"],
    ["fx-profanity", "fxProfanity"],
    ["fx-maxchars", "fxMaxChars"],
    ["fx-min", "fxMin"],
    ["fx-dict", "fxDict"],
    ["pr-overlay", "prOverlay"],
    ["pr-track", "prTrack"],
    ["pr-sfx", "prSfx"],
  ]) {
    persist(id, key);
  }

  if (!offlineSupported()) {
    setStatus(
      "offline-hint",
      `On-computer transcription needs ${APP_NAME} 2024 or newer. Update the app, or connect a server under “Server (optional)”.`,
      "error"
    );
  }

  ($("server-url") as HTMLInputElement).value = serverUrl();
  ($("license-key") as HTMLInputElement).value = store.get("license");
  $("save-account").addEventListener("click", () => {
    store.set("server", ($("server-url") as HTMLInputElement).value.trim());
    store.set("license", ($("license-key") as HTMLInputElement).value.trim().toUpperCase());
    refreshServer();
  });
  $("open-site").addEventListener("click", () => openUrl(serverUrl()));
  $("plan-badge").addEventListener("click", () => (($("account") as HTMLDetailsElement).open = true));
  $("refresh-comp").addEventListener("click", () => {
    chosenFile = null;
    refreshTimeline();
  });
  $("transcribe").addEventListener("click", transcribe);
  $("use-file").addEventListener("click", useFile);
  $("import-srt").addEventListener("click", importSrt);
  $("fix-all").addEventListener("click", () => runDoctor(false));
  $("undo-fix").addEventListener("click", () => {
    if (!beforeFix) return;
    captions = beforeFix;
    beforeFix = null;
    $("undo-fix").hidden = true;
    setStatus("fix-report", "Undone.");
    renderCaptions();
  });
  $("export-srt").addEventListener("click", exportSrt);
  $("create").addEventListener("click", create);
  $("cancel").addEventListener("click", () => (cancelled = true));

  renderSupport(null);
  sizePreview();
  startPreview();
  refreshServer();
  checkForUpdate();
  (HOST === "PPRO" ? loadPremiereHost() : Promise.resolve())
    .catch((e) => setStatus("comp-info", `Couldn't load the Premiere Pro script: ${e.message}`, "error"))
    .then(refreshTimeline);
}

init();
