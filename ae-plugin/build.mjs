/**
 * Builds the After Effects panel into ae-plugin/dist/ (an unpacked CEP
 * extension folder). Usage:
 *   npm run build:plugin                                   # build
 *   npm run package:plugin -- --server=https://your-site.com   # build + zip
 * The server URL (also settable via PLUGIN_SERVER_URL) is the panel's default;
 * users can still change it under "Account & server".
 */
import { build } from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
console.log(`Built panel ${version} → ${out} (server: ${serverUrl})`);

if (process.argv.includes("--zip")) {
  // One zip with the installers and the panel folder. The .debug file stays
  // out of customer builds.
  const inst = join(root, "installers");
  const entries = [
    ["Install on Mac.command", join(inst, "Install on Mac.command"), 0o755],
    ["Install on Windows.bat", join(inst, "Install on Windows.bat")],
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
