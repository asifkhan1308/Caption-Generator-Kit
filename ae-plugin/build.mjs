/**
 * Builds the After Effects panel into ae-plugin/dist/ (an unpacked CEP
 * extension folder). Usage:
 *   npm run build:plugin                                   # build
 *   npm run package:plugin -- --server=https://your-site.com   # build + zip
 * The server URL (also settable via PLUGIN_SERVER_URL) is the panel's default;
 * users can still change it under "Account & server".
 *   --with-model=base   puts that speech model (tiny, base or small; several
 *                       with commas) and the speech engine inside the panel,
 *                       so users never wait for a download. Files are fetched
 *                       once into ae-plugin/.model-cache.
 */
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createZip, listFiles } from "./zip.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const out = join(root, "dist");
const serverArg = process.argv.find((a) => a.startsWith("--server="));
// The website the panel links to (optional for captions). On Vercel this is
// the production URL, so the downloadable zip points at the live site.
const siteFromEnv =
  process.env.SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
const serverUrl = (serverArg?.slice(9) || process.env.PLUGIN_SERVER_URL || siteFromEnv || "http://localhost:3000").replace(/\/+$/, "");
if (!/^https?:\/\/[^/\s]+/.test(serverUrl)) {
  console.error(`Invalid server URL: ${serverUrl}`);
  process.exit(1);
}

// The plugin version comes from the manifest; the panel compares it with the
// website's plugin-version.json to tell users about updates.
const version = /ExtensionBundleVersion="([\d.]+)"/.exec(readFileSync(join(root, "CSXS/manifest.xml"), "utf8"))[1];

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

await build({
  entryPoints: [join(root, "src/panel.ts")],
  bundle: true,
  format: "iife",
  target: "chrome61", // CEP 9 (AE 2020) ships Chromium 61
  minify: true,
  outfile: join(out, "panel.js"),
  define: {
    __DEFAULT_SERVER_URL__: JSON.stringify(serverUrl),
    __PLUGIN_VERSION__: JSON.stringify(version),
    // the developer's UPI ID for the support card (override with SUPPORT_UPI_ID; "" hides it)
    __SUPPORT_UPI__: JSON.stringify(process.env.SUPPORT_UPI_ID ?? "aafatkhan666-1@okicici"),
  },
  logLevel: "info",
});

// Offline speech engine. Wrapped so `process` is undefined inside: CEP gives
// panels Node, and transformers.js would otherwise choose its Node build.
await build({
  entryPoints: [join(root, "src/whisper.worker.ts")],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "chrome91",
  minify: true,
  outfile: join(out, "whisper-worker.js"),
  banner: { js: "(function(process, require, module, exports, global){" },
  footer: { js: "})();" },
  logLevel: "warning",
});

for (const f of ["index.html", "panel.css", "host", "CSXS", ".debug"]) {
  cpSync(join(root, f), join(out, f), { recursive: true });
}
// Support QR shown in the panel when no server is connected.
cpSync(join(root, "../public/support-qr.png"), join(out, "support-qr.png"));
const modelArg = process.argv.find((a) => a.startsWith("--with-model="));
if (modelArg) await bundleModels(modelArg.slice(13).split(",").filter(Boolean));
console.log(`Built panel ${version} → ${out} (server: ${serverUrl})`);

/**
 * Copies the files the offline engine would download into dist/models, named
 * as offline.ts looks them up (cacheName there). Keys are the URLs
 * transformers.js asks its cache for.
 */
async function bundleModels(models) {
  const MODEL_FILES = [
    "config.json",
    "tokenizer_config.json",
    "preprocessor_config.json",
    "tokenizer.json",
    "generation_config.json",
    "onnx/encoder_model_quantized.onnx",
    "onnx/decoder_model_merged_quantized.onnx",
  ];
  const ortVersion = JSON.parse(readFileSync(join(root, "../node_modules/onnxruntime-web/package.json"), "utf8")).version;
  const ort = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ortVersion}/dist/`;
  const keys = [ort + "ort-wasm-simd-threaded.asyncify.mjs", ort + "ort-wasm-simd-threaded.asyncify.wasm"];
  for (const m of models) {
    if (!["tiny", "base", "small"].includes(m)) throw new Error(`Unknown model "${m}" (use tiny, base or small)`);
    for (const f of MODEL_FILES) keys.push(`https://huggingface.co/onnx-community/whisper-${m}_timestamped/resolve/main/${f}`);
  }
  const cacheName = (key) => {
    const hash = createHash("sha1").update(key).digest("hex").slice(0, 16);
    const name = (key.split("?")[0].split("/").pop() || "file").replace(/[^\w.-]/g, "_").slice(-60);
    return `${hash}-${name}`;
  };
  const cache = join(root, ".model-cache");
  const dest = join(out, "models");
  mkdirSync(cache, { recursive: true });
  mkdirSync(dest, { recursive: true });
  let bytes = 0;
  for (const key of keys) {
    const name = cacheName(key);
    const cached = join(cache, name);
    if (!existsSync(cached)) {
      let data;
      for (let attempt = 1; ; attempt++) {
        try {
          const res = await fetch(key);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          data = Buffer.from(await res.arrayBuffer());
          break;
        } catch (err) {
          if (attempt >= 4) throw new Error(`Could not download ${key}: ${err.message}`);
          await new Promise((r) => setTimeout(r, 2000 * attempt));
        }
      }
      writeFileSync(cached + ".part", data);
      cpSync(cached + ".part", cached);
      rmSync(cached + ".part");
    }
    cpSync(cached, join(dest, name));
    bytes += statSync(cached).size;
  }
  writeFileSync(join(dest, "bundled.json"), JSON.stringify({ models, onnxruntime: ortVersion }, null, 2) + "\n");
  console.log(`Bundled speech model ${models.join(", ")} (${Math.round(bytes / 1048576)} MB) → ${dest}`);
}

if (process.argv.includes("--zip")) {
  // One zip with the installers and the panel folder. The .debug file stays
  // out of customer builds.
  const inst = join(root, "installers");
  const entries = [
    ["Install on Mac.command", join(inst, "Install on Mac.command"), 0o755],
    ["Install on Windows.bat", join(inst, "Install on Windows.bat")],
    ["If the panel is blank (Mac).command", join(inst, "If the panel is blank (Mac).command"), 0o755],
    ["If the panel is blank (Windows).bat", join(inst, "If the panel is blank (Windows).bat")],
    ["README.txt", join(inst, "README.txt")],
    ...listFiles(out, "caption-studio-pro", (p) => !p.endsWith(".debug")),
  ];
  const zip = join(root, "caption-studio-pro-ae.zip");
  writeFileSync(zip, createZip(entries));
  console.log(`Packaged → ${zip}`);
  const copyArg = process.argv.find((a) => a.startsWith("--copy-to="));
  if (copyArg) {
    const dest = copyArg.slice(10);
    mkdirSync(dest, { recursive: true });
    cpSync(zip, join(dest, "caption-studio-pro-plugin.zip"));
    // Read by installed panels to offer the update.
    writeFileSync(
      join(dest, "plugin-version.json"),
      JSON.stringify({ version, download: "/#plugin" }, null, 2) + "\n"
    );
    console.log(`Copied → ${join(dest, "caption-studio-pro-plugin.zip")}`);
  }
}
