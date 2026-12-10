/**
 * Builds the After Effects panel into ae-plugin/dist/ (an unpacked CEP
 * extension folder). Usage:
 *   npm run build:plugin                                   # build
 *   npm run package:plugin -- --server=https://your-site.com   # build + zip
 * The server URL (also settable via PLUGIN_SERVER_URL) is the panel's default;
 * users can still change it under "Account & server".
 */
import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const out = join(root, "dist");
const serverArg = process.argv.find((a) => a.startsWith("--server="));
const serverUrl = (serverArg?.slice(9) || process.env.PLUGIN_SERVER_URL || "http://localhost:3000").replace(/\/+$/, "");
if (!/^https?:\/\/[^/\s]+/.test(serverUrl)) {
  console.error(`Invalid server URL: ${serverUrl}`);
  process.exit(1);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

await build({
  entryPoints: [join(root, "src/panel.ts")],
  bundle: true,
  format: "iife",
  target: "chrome61", // CEP 9 (AE 2020) ships Chromium 61
  minify: true,
  outfile: join(out, "panel.js"),
  define: { __DEFAULT_SERVER_URL__: JSON.stringify(serverUrl) },
  logLevel: "info",
});

for (const f of ["index.html", "panel.css", "host", "CSXS", ".debug"]) {
  cpSync(join(root, f), join(out, f), { recursive: true });
}
console.log(`Built panel → ${out} (server: ${serverUrl})`);

if (process.argv.includes("--zip")) {
  // The zip holds one folder, "caption-studio-pro", ready to drop into the
  // CEP extensions folder. The .debug file stays out of customer builds.
  const zip = join(root, "caption-studio-pro-ae.zip");
  const stage = join(root, ".zip-stage");
  rmSync(zip, { force: true });
  rmSync(stage, { recursive: true, force: true });
  cpSync(out, join(stage, "caption-studio-pro"), { recursive: true, filter: (src) => !src.endsWith(".debug") });
  try {
    if (process.platform === "win32") {
      execFileSync("powershell", ["-NoProfile", "-Command", `Compress-Archive -Path '${join(stage, "caption-studio-pro")}' -DestinationPath '${zip}'`]);
    } else {
      execFileSync("zip", ["-qr", zip, "caption-studio-pro"], { cwd: stage });
    }
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
  console.log(`Packaged → ${zip}`);
}
