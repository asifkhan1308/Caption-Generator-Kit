/**
 * Runs the plugin's real installer against a made-up user folder: the .command
 * file on macOS and Linux, the .bat file on Windows. The Plugin workflow runs
 * this on both systems, with INSTALLER_ZIP set to the package customers get.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { listFiles } from "../ae-plugin/zip.mjs";

const windows = process.platform === "win32";
const installers = join(import.meta.dirname, "../ae-plugin/installers");
const script = windows ? "Install on Windows.bat" : "Install on Mac.command";

const root = mkdtempSync(join(tmpdir(), "csp-install-"));
after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

/** A small stand-in for the panel folder. */
function writePanel(dir: string, version: string, { signed = true, extra = "" } = {}) {
  const files = ["CSXS/manifest.xml", "index.html", "models/bundled.json", "panel.js"];
  if (signed) files.push("META-INF/signatures.xml");
  if (extra) files.push(extra);
  for (const name of files) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), `${name} ${version}`);
  }
}

/** Every file in a folder with a hash of its contents, to compare two copies. */
const contents = (dir: string) =>
  Object.fromEntries(
    listFiles(dir)
      .map(([name, path]: [string, string]) => [name, createHash("sha256").update(readFileSync(path)).digest("hex")])
      .sort(([a]: string[], [b]: string[]) => (a < b ? -1 : 1))
  );

let customers = 0;
/** A user folder and an extracted download, in the kind of paths that break scripts. */
function customer({ installed = true, signed = true } = {}) {
  const home = join(root, `Tom & Jerry ${++customers}`);
  const download = join(home, "Downloads", "caption-studio-pro (1)");
  const source = join(download, "caption-studio-pro");
  writePanel(source, "new", { signed });
  cpSync(join(installers, script), join(download, script));
  const appData = join(home, "AppData", "Roaming");
  const cep = join(windows ? appData : join(home, "Library", "Application Support"), "Adobe", "CEP");
  const dest = join(cep, "extensions", "caption-studio-pro");
  if (installed) writePanel(dest, "old", { extra: "models/only-in-the-old-version.onnx" });
  return { home, appData, download, source, cep, dest, before: installed ? contents(dest) : null };
}
type Customer = ReturnType<typeof customer>;

/** Puts a stand-in for a command first on the PATH (macOS and Linux). */
function stub(c: Customer, command: string, body: string) {
  mkdirSync(join(c.home, "bin"), { recursive: true });
  writeFileSync(join(c.home, "bin", command), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
}

/** Double-clicks the installer in a folder and presses a key when it is done. */
function install(c: Customer, dir = c.download) {
  const file = join(dir, script);
  const options = { input: "\r\n", encoding: "utf8" as const, timeout: 120_000 };
  // `defaults` would change the real Mac's settings
  if (!windows) stub(c, "defaults", `echo "$@" >> "${c.home}/defaults.log"`);
  const run = windows
    ? spawnSync(`"${file}"`, { ...options, shell: true, env: { ...process.env, APPDATA: c.appData } })
    : spawnSync(file, { ...options, env: { ...process.env, HOME: c.home, PATH: `${join(c.home, "bin")}${delimiter}${process.env.PATH}` } });
  if (run.error) throw run.error;
  return { status: run.status, said: run.stdout + run.stderr };
}

/** Keeps a file open while `during` runs, the way an app does (Windows). */
async function whileOpen(file: string, share: "None" | "Read", during: () => void) {
  const holder = spawn(
    "powershell",
    ["-NoProfile", "-Command", "$f = [IO.File]::Open($env:HOLD, 'Open', 'Read', $env:SHARE); 'open'; Start-Sleep 90"],
    { env: { ...process.env, HOLD: file, SHARE: share }, stdio: ["ignore", "pipe", "inherit"] }
  );
  try {
    await once(holder.stdout, "data");
    during();
  } finally {
    holder.kill();
    await once(holder, "exit");
  }
}

function assertInstalled(c: Customer, run: ReturnType<typeof install>) {
  assert.equal(run.status, 0, run.said);
  assert.match(run.said, /Done\. Restart After Effects or Premiere Pro/);
  assert.deepEqual(contents(c.dest), contents(c.source));
  assert.deepEqual(readdirSync(c.cep), ["extensions"], "nothing is left behind next to the extensions folder");
}

function assertUntouched(c: Customer, run: ReturnType<typeof install>, why: RegExp) {
  assert.equal(run.status, 1, run.said);
  assert.match(run.said, /NOT INSTALLED/);
  assert.match(run.said, why);
  assert.doesNotMatch(run.said, /Done/);
  if (c.before) {
    assert.deepEqual(contents(c.dest), c.before, "the installed version still has all its files");
    assert.match(run.said, /version you already had is still installed/);
    assert.deepEqual(readdirSync(c.cep), ["extensions"], "nothing is left behind next to the extensions folder");
  } else {
    assert.ok(!existsSync(c.dest));
    assert.doesNotMatch(run.said, /already had/);
  }
}

test("installs for the first time", () => {
  const c = customer({ installed: false });
  assertInstalled(c, install(c));
});

test("replaces an older version without leaving its files behind", () => {
  const c = customer();
  assertInstalled(c, install(c));
});

for (const installed of [true, false]) {
  test(`started from inside the zip ${installed ? "with a version installed" : "on a new computer"}: says to extract it and changes nothing`, () => {
    const c = customer({ installed });
    // the system unpacks only the file that was double-clicked
    const temp = join(c.home, "Temp1_caption-studio-pro.zip");
    mkdirSync(temp);
    cpSync(join(installers, script), join(temp, script));
    assertUntouched(c, install(c, temp), windows ? /Extract All/ : /[Uu]nzip/);
  });
}

test("a copy that fails leaves the old version working", async () => {
  const c = customer();
  const attempt = () => assertUntouched(c, install(c), /could not be copied/);
  if (windows) await whileOpen(join(c.source, "panel.js"), "None", attempt);
  else {
    stub(c, "cp", '/bin/cp "$@"; echo "cp: No space left on device" >&2; exit 1');
    attempt();
  }
});

test("asks to close the Adobe app when it is using the old version", { skip: !windows && "only Windows locks open files" }, async () => {
  const c = customer();
  await whileOpen(join(c.dest, "panel.js"), "Read", () => assertUntouched(c, install(c), /Close After Effects and Premiere Pro/));
  // and works once the app is closed
  assertInstalled(c, install(c));
});

test("turns on Adobe's setting for unsigned panels only when the copy is unsigned", { skip: windows && !process.env.CI && "changes the registry" }, () => {
  const versions = [9, 10, 11, 12, 13];
  const setting = (c: Customer) =>
    windows
      ? versions.filter((v) => /PlayerDebugMode\s+REG_SZ\s+1/.test(spawnSync("reg", ["query", `HKCU\\Software\\Adobe\\CSXS.${v}`, "/v", "PlayerDebugMode"], { encoding: "utf8" }).stdout))
      : versions.filter((v) => existsSync(join(c.home, "defaults.log")) && readFileSync(join(c.home, "defaults.log"), "utf8").includes(`write com.adobe.CSXS.${v} PlayerDebugMode 1\n`));
  const signed = customer();
  assertInstalled(signed, install(signed));
  assert.deepEqual(setting(signed), []);
  const unsigned = customer({ signed: false });
  assertInstalled(unsigned, install(unsigned));
  assert.deepEqual(setting(unsigned), versions);
});

test("installer files have the line endings their system needs", () => {
  for (const name of readdirSync(installers)) {
    const text = readFileSync(join(installers, name), "latin1");
    if (name.endsWith(".bat")) assert.doesNotMatch(text, /(^|[^\r])\n/, `${name} needs Windows line endings`);
    if (name.endsWith(".command")) assert.doesNotMatch(text, /\r/, `${name} needs Unix line endings`);
    assert.doesNotMatch(text, /[^\x00-\x7f]/, `${name} should be plain ASCII, which shows the same in every window`);
  }
});

test("the package customers download installs", { skip: !process.env.INSTALLER_ZIP && "INSTALLER_ZIP is not set" }, () => {
  const c = customer({ installed: false });
  rmSync(c.download, { recursive: true });
  const zip = resolve(process.env.INSTALLER_ZIP!);
  if (windows) execFileSync("powershell", ["-NoProfile", "-Command", "Expand-Archive -LiteralPath $env:ZIP -DestinationPath $env:TO"], { env: { ...process.env, ZIP: zip, TO: c.download } });
  else if (process.platform === "darwin") execFileSync("ditto", ["-x", "-k", zip, c.download]);
  else execFileSync("unzip", ["-q", zip, "-d", c.download]);
  assertInstalled(c, install(c));
  assert.ok(existsSync(join(c.dest, "META-INF", "signatures.xml")), "the installed copy is signed");
});
