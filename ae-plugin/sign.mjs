/**
 * Signs the built panel with Adobe's ZXPSignCmd and packages it for users.
 *
 *   node ae-plugin/build.mjs
 *   node ae-plugin/sign.mjs --tool=/path/to/ZXPSignCmd --platform=mac|windows
 *
 * A signed panel loads in Premiere Pro and After Effects without turning on
 * PlayerDebugMode. Adobe recommends signing on the platform the package is
 * for, so CI signs once on macOS and once on Windows.
 *
 * The certificate is self-signed (CEP accepts that). Set ZXP_CERT_BASE64 and
 * ZXP_CERT_PASSWORD to reuse one certificate across releases; otherwise a new
 * one is made for each build.
 */
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createZip, listFiles, readZip } from "./zip.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const tool = arg("tool");
const platform = arg("platform");
if (!tool || !["mac", "windows"].includes(platform)) {
  console.error("Usage: node ae-plugin/sign.mjs --tool=<ZXPSignCmd> --platform=mac|windows");
  process.exit(1);
}
const dist = join(root, "dist");
if (!existsSync(join(dist, "CSXS/manifest.xml"))) {
  console.error("Build the panel first: node ae-plugin/build.mjs");
  process.exit(1);
}

const work = join(root, ".sign-stage");
rmSync(work, { recursive: true, force: true });
const stage = join(work, "src", "caption-studio-pro");
mkdirSync(stage, { recursive: true });
// Customer builds never include the .debug (remote debugging) file.
cpSync(dist, stage, { recursive: true, filter: (p) => !p.endsWith(".debug") });

const password = process.env.ZXP_CERT_PASSWORD || randomBytes(18).toString("base64url");
// keep the password out of CI logs
if (process.env.GITHUB_ACTIONS) console.log(`::add-mask::${password}`);

/** Runs ZXPSignCmd; on failure throws its own output (it reports errors on stdout), never the command line. */
const run = (args) => {
  try {
    return execFileSync(tool, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) {
    const said = `${e.stdout || ""} ${e.stderr || ""}`.replaceAll(password, "***").trim();
    throw new Error(`ZXPSignCmd ${args[0]} failed${said ? `: ${said}` : ` (exit ${e.status})`}`);
  }
};
const cert = join(work, "cert.p12");
if (process.env.ZXP_CERT_BASE64) {
  writeFileSync(cert, Buffer.from(process.env.ZXP_CERT_BASE64, "base64"));
} else {
  run(["-selfSignedCert", "IN", "MH", "Caption Studio Pro", "Caption Studio Pro", password, cert, "-validityDays", "3650"]);
}

const zxp = join(work, "caption-studio-pro.zxp");
// A timestamp keeps the signature valid after the certificate expires. Try a
// few public servers; without one it's still valid for the certificate's life.
const tsas = ["http://timestamp.digicert.com", "http://timestamp.sectigo.com", "http://timestamp.globalsign.com/tsa/r6advanced1"];
let signedOk = false;
for (const tsa of [...tsas, null]) {
  rmSync(zxp, { force: true });
  try {
    run(["-sign", stage, zxp, cert, password, ...(tsa ? ["-tsa", tsa] : [])]);
    console.log(tsa ? `Signed with timestamp from ${tsa}` : "Signed without a timestamp");
    signedOk = true;
    break;
  } catch (e) {
    if (!tsa) throw e;
    console.warn(`Timestamp from ${tsa} failed: ${e.message}`);
  }
}
if (!signedOk) process.exit(1);
const verify = run(["-verify", zxp]);
console.log(verify.trim());
if (!/verified successfully/i.test(verify)) {
  console.error("The signed package did not verify.");
  process.exit(1);
}

// The installers copy this folder, signature files included, into Adobe's
// extensions folder.
const signed = join(work, "pkg", "caption-studio-pro");
mkdirSync(signed, { recursive: true });
for (const { name, data } of readZip(readFileSync(zxp))) {
  const dest = join(signed, ...name.split("/"));
  if (!dest.startsWith(signed)) throw new Error(`Unsafe path in package: ${name}`);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, data);
}
if (!existsSync(join(signed, "META-INF", "signatures.xml"))) {
  console.error("The signed package has no META-INF/signatures.xml.");
  process.exit(1);
}

const inst = join(root, "installers");
const entries =
  platform === "mac"
    ? [
        ["Install on Mac.command", join(inst, "Install on Mac.command"), 0o755],
        ["If the panel is blank (Mac).command", join(inst, "If the panel is blank (Mac).command"), 0o755],
      ]
    : [
        ["Install on Windows.bat", join(inst, "Install on Windows.bat")],
        ["If the panel is blank (Windows).bat", join(inst, "If the panel is blank (Windows).bat")],
      ];
// The .zxp goes next to the zip as its own download: with the speech models
// inside, putting it in the zip too would double the size.
entries.push(["README.txt", join(inst, "README.txt")]);
entries.push(...listFiles(signed, "caption-studio-pro"));
const out = join(root, `caption-studio-pro-${platform}.zip`);
writeFileSync(out, createZip(entries));
cpSync(zxp, join(root, `caption-studio-pro-${platform}.zxp`));
rmSync(cert, { force: true });
console.log(`Signed package → ${out}`);
