// Builds the site for Vercel using the Build Output API (.vercel/output):
//   static/        the Vite build (served by Vercel's CDN)
//   functions/api  the Express API bundled into one file (no node_modules)
// Run by Vercel through `npm run build:vercel` (see vercel.json).
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";

const root = process.cwd();
const out = path.join(root, ".vercel", "output");
const fn = path.join(out, "functions", "api.func");

fs.rmSync(out, { recursive: true, force: true });
execSync("npx vite build", { stdio: "inherit" });
// The free plugin download, served at /downloads/caption-studio-pro-plugin.zip,
// with the Balanced speech model inside (the signed releases also carry
// Accurate; it would make this file too big to host here). If the
// model can't be fetched, the site still deploys with a panel that downloads it.
try {
  execSync("node ae-plugin/build.mjs --zip --with-model=base --copy-to=dist/downloads", { stdio: "inherit" });
} catch {
  console.warn("Could not bundle the speech model; building the plugin without it.");
  execSync("node ae-plugin/build.mjs --zip --copy-to=dist/downloads", { stdio: "inherit" });
}

fs.mkdirSync(path.join(out, "static"), { recursive: true });
fs.cpSync(path.join(root, "dist"), path.join(out, "static"), { recursive: true });

fs.mkdirSync(fn, { recursive: true });
await build({
  entryPoints: [path.join(root, "server.ts")],
  outfile: path.join(fn, "index.js"),
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  // Server-side Whisper is too big for a Vercel function (and is off there);
  // Vite is only used by the local dev server.
  external: ["@huggingface/transformers", "vite"],
  footer: { js: "module.exports = module.exports.default || module.exports;" },
  logLevel: "warning",
});
fs.writeFileSync(path.join(fn, "package.json"), JSON.stringify({ type: "commonjs" }));
// The support card looks for the QR next to the function.
for (const name of fs.readdirSync(path.join(root, "public"))) {
  if (name.startsWith("support-qr.")) {
    fs.mkdirSync(path.join(fn, "public"), { recursive: true });
    fs.copyFileSync(path.join(root, "public", name), path.join(fn, "public", name));
  }
}
fs.writeFileSync(
  path.join(fn, ".vc-config.json"),
  JSON.stringify(
    { runtime: "nodejs22.x", handler: "index.js", launcherType: "Nodejs", shouldAddHelpers: false, maxDuration: 60 },
    null,
    2
  )
);
// Clean URLs for the static content pages: /guides/x -> guides/x.html
const overrides = {};
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full);
    else if (e.name.endsWith(".html") && e.name !== "index.html") {
      const rel = path.relative(path.join(out, "static"), full).split(path.sep).join("/");
      overrides[rel] = { path: rel.slice(0, -5), contentType: "text/html; charset=utf-8" };
    }
  }
})(path.join(out, "static"));

fs.writeFileSync(
  path.join(out, "config.json"),
  JSON.stringify(
    {
      version: 3,
      overrides,
      routes: [
        // installed plugins read /downloads/plugin-version.json to offer updates
        { src: "^/downloads/(.*)$", headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=300" }, continue: true },
        { handle: "filesystem" },
        { src: "^/api(?:/.*)?$", dest: "/api" },
        { src: "^/ads\\.txt$", dest: "/api" },
        { src: "^/.*$", dest: "/index.html" },
      ],
    },
    null,
    2
  )
);
console.log("Vercel output ready in .vercel/output");
