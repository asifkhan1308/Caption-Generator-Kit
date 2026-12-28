import express from "express";
import path from "path";
import dotenv from "dotenv";
import crypto from "crypto";
import {
  assertCanTranscribe,
  freeMode,
  getPlans,
  QuotaError,
  reserveTranscription,
  resolveEntitlement,
  usageSummary,
} from "./server/plans";
import { getLicense, pruneUsage, flush } from "./server/store";
import {
  claimCheckoutSession,
  createCheckoutSession,
  handleWebhookEvent,
  stripeEnabled,
  verifyWebhook,
} from "./server/stripe";
import { generateAfterEffectsScript } from "./shared/afterEffects";
import { wavDurationSeconds } from "./server/wav";
import { adsConfig, adsenseHeadTags, adsTxt, supportConfig } from "./server/monetization";
import fs from "fs";
import { transcribeOnServer, wavToFloat32 } from "./server/whisper";
import { applySpokenScript, engineLanguage } from "./src/lib/spokenLanguages";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Respect X-Forwarded-For when deployed behind a proxy / load balancer so
// free-tier metering keys on the real client IP.
if (process.env.TRUST_PROXY) {
  app.set("trust proxy", process.env.TRUST_PROXY === "true" ? true : process.env.TRUST_PROXY);
}

function appUrl(req: express.Request) {
  return (process.env.APP_URL && !process.env.APP_URL.startsWith("MY_")
    ? process.env.APP_URL
    : `${req.protocol}://${req.get("host")}`
  ).replace(/\/$/, "");
}

// CORS for the API so the After Effects panel (which runs from a local
// file:// origin) can call it. Auth is via headers, never cookies, so a
// wildcard origin doesn't expose anything.
app.use("/downloads", (_req, res, next) => {
  // installed plugins read plugin-version.json to offer updates
  res.setHeader("Access-Control-Allow-Origin", "*");
  next();
});
app.use("/api", (req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-License-Key, X-Client-Id");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

function serverWhisperEnabled() {
  // Vercel functions are too small for the Whisper runtime (~550 MB), so it is
  // off there unless explicitly forced on.
  if (process.env.VERCEL) return process.env.SERVER_WHISPER === "true";
  return process.env.SERVER_WHISPER !== "false";
}

// Stripe webhooks need the raw body for signature verification, so this
// route is registered BEFORE the JSON body parser.
app.post("/api/billing/webhook", express.raw({ type: "application/json", limit: "1mb" }), (req, res) => {
  try {
    const event = verifyWebhook(req.body as Buffer, req.header("stripe-signature"));
    handleWebhookEvent(event);
    res.json({ received: true });
  } catch (err: any) {
    console.warn("Webhook rejected:", err.message);
    res.status(400).json({ error: err.message });
  }
});

// 16kHz mono 16-bit WAV ≈ 1.9MB/min; 15 min base64-encoded ≈ 39MB.
app.use(express.json({ limit: "60mb" }));
app.use(express.urlencoded({ limit: "1mb", extended: true }));

// Server-side transcription with Whisper (used by the plugin's server engine)
app.post("/api/transcribe", async (req, res) => {
  let refund: (() => void) | null = null;
  try {
    const { audio, mimeType } = req.body;
    if (req.body.engine && req.body.engine !== "whisper") {
      return res.status(400).json({ error: "Unknown speech engine. This server only runs Whisper.", code: "unknown_engine" });
    }
    if (!serverWhisperEnabled()) {
      return res.status(503).json({ error: "Server-side Whisper is disabled on this server.", code: "whisper_unavailable" });
    }
    if (!audio || typeof audio !== "string") {
      return res.status(400).json({ error: "No audio data provided." });
    }

    let resolvedMimeType = mimeType || "audio/wav";
    // Sanitize MIME type (remove charset if appended)
    if (resolvedMimeType.includes(";")) {
      resolvedMimeType = resolvedMimeType.split(";")[0].trim();
    }
    if (resolvedMimeType !== "audio/wav") {
      return res.status(400).json({ error: "Audio must be uploaded as 16-bit PCM WAV." });
    }

    // Server-side metering: the duration comes from the WAV header itself,
    // so the client can't under-report it.
    const padding = audio.endsWith("==") ? 2 : audio.endsWith("=") ? 1 : 0;
    const decodedBytes = Math.floor((audio.length * 3) / 4) - padding;
    const audioSeconds = wavDurationSeconds(Buffer.from(audio.slice(0, 200), "base64"), decodedBytes);
    if (audioSeconds === null) {
      return res.status(400).json({ error: "Could not read the audio track. Please try a different file." });
    }

    const entitlement = resolveEntitlement(req);
    // Whisper can only translate into English.
    const wantsTranslation = req.body.translate === true;
    assertCanTranscribe(entitlement, audioSeconds, { translating: wantsTranslation });
    refund = reserveTranscription(entitlement, audioSeconds);

    const model = ["tiny", "base", "small"].includes(req.body.whisperModel) ? req.body.whisperModel : "base";
    const maxWords = Math.min(4, Math.max(1, Number(req.body.maxWords) || 2));
    const language = typeof req.body.language === "string" ? req.body.language.slice(0, 8) : "auto";
    const result = await transcribeOnServer(wavToFloat32(Buffer.from(audio, "base64")), {
      model,
      language: engineLanguage(language),
      translate: wantsTranslation,
      maxWords,
    });
    refund = null;
    const captions = wantsTranslation ? result.captions : applySpokenScript(language, result.captions);
    res.json({ transcript: captions, language: result.language, usage: usageSummary(entitlement) });
  } catch (error: any) {
    refund?.();
    if (error instanceof QuotaError) {
      return res.status(error.status).json({ error: error.message, code: error.code });
    }
    console.error("Transcription error:", error);
    res.status(500).json({
      error: error.message || "An error occurred during audio transcription.",
    });
  }
});

// ---------- On-device transcription metering ----------
// The on-device engine runs in the browser, so the server can only meter it
// on the client's word. Quota is reserved up front and released if the
// browser reports that transcription failed.

const localClaims = new Map<string, { refund: () => void; expires: number }>();

app.post("/api/transcribe/claim", (req, res) => {
  try {
    const seconds = Number(req.body?.seconds);
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 6 * 3600) {
      return res.status(400).json({ error: "Invalid clip duration." });
    }
    const ent = resolveEntitlement(req);
    assertCanTranscribe(ent, seconds, { translating: Boolean(req.body?.translating) });
    const refund = reserveTranscription(ent, seconds);
    const claimId = crypto.randomUUID();
    localClaims.set(claimId, { refund, expires: Date.now() + 60 * 60 * 1000 });
    res.json({ claimId, usage: usageSummary(ent) });
  } catch (err: any) {
    if (err instanceof QuotaError) return res.status(err.status).json({ error: err.message, code: err.code });
    res.status(500).json({ error: "Could not start transcription." });
  }
});

app.post("/api/transcribe/release", (req, res) => {
  const claim = localClaims.get(String(req.body?.claimId || ""));
  if (claim) {
    claim.refund();
    localClaims.delete(String(req.body.claimId));
  }
  res.json({ ok: true });
});

setInterval(() => {
  const now = Date.now();
  for (const [id, c] of localClaims) if (c.expires < now) localClaims.delete(id);
}, 10 * 60 * 1000).unref();

// ---------- Account / plan ----------

// Ads.txt is how Google AdSense verifies the site owner.
app.get("/ads.txt", (_req, res) => {
  const txt = adsTxt();
  if (!txt) return res.status(404).type("text/plain").send("");
  res.type("text/plain").send(txt);
});

app.get("/api/config", (_req, res) => {
  const plans = getPlans();
  res.json({
    plans,
    freeMode: freeMode(),
    ads: adsConfig(),
    support: supportConfig([path.join(process.cwd(), "public"), path.join(process.cwd(), "dist")]),
    checkoutEnabled: stripeEnabled(),
    serverWhisper: serverWhisperEnabled(),
  });
});

app.get("/api/me", (req, res) => {
  const ent = resolveEntitlement(req);
  const supplied = req.header("x-license-key");
  const lic = supplied ? getLicense(supplied) : null;
  res.json({
    plan: ent.plan,
    usage: usageSummary(ent),
    license: ent.license
      ? { key: ent.license.key, email: ent.license.email, status: ent.license.status }
      : null,
    licenseError: supplied && (!lic || lic.status !== "active")
      ? lic?.status === "revoked"
        ? "This license has been cancelled or refunded."
        : "License key not recognised."
      : null,
  });
});

// ---------- Billing ----------

app.post("/api/billing/checkout", async (req, res) => {
  if (!stripeEnabled()) {
    return res.status(503).json({ error: "Online checkout isn't configured yet. Please contact the seller for a license key." });
  }
  try {
    res.json({ url: await createCheckoutSession(appUrl(req)) });
  } catch (err: any) {
    console.error("Checkout error:", err);
    res.status(502).json({ error: err.message || "Could not start checkout." });
  }
});

app.get("/api/billing/claim", async (req, res) => {
  if (!stripeEnabled()) return res.status(503).json({ error: "Checkout is not configured." });
  try {
    const lic = await claimCheckoutSession(String(req.query.session_id || ""));
    res.json({ key: lic.key, email: lic.email });
  } catch (err: any) {
    res.status(400).json({ error: err.message || "Could not verify payment." });
  }
});

// ---------- Pro exports ----------

app.post("/api/export/after-effects", (req, res) => {
  const ent = resolveEntitlement(req);
  if (!ent.plan.afterEffectsExport) {
    return res.status(402).json({ error: "After Effects export is a Pro feature.", code: "pro_required" });
  }
  const { captions, style, width, height, fps, duration, projectName } = req.body || {};
  if (!Array.isArray(captions) || captions.length === 0 || !style || typeof style !== "object") {
    return res.status(400).json({ error: "Captions and style are required." });
  }
  if (captions.length > 5000) {
    return res.status(413).json({ error: "Too many captions for a single export." });
  }
  try {
    const script = generateAfterEffectsScript({
      captions: captions.map((c: any, i: number) => ({
        id: String(c.id ?? i),
        text: String(c.text ?? "").slice(0, 500),
        start: Number(c.start) || 0,
        end: Number(c.end) || 0,
        ...(Array.isArray(c.words) && c.words.length <= 200
          ? { words: c.words.map((w: any) => ({ start: Number(w?.start), end: Number(w?.end) })) }
          : {}),
      })),
      style,
      width: Number(width) || 1080,
      height: Number(height) || 1920,
      fps: Number(fps) || 30,
      duration: Number(duration) || 0,
      projectName: typeof projectName === "string" ? projectName : undefined,
      silent: req.body?.silent === true,
    });
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.send(script);
  } catch (err: any) {
    console.error("AE export error:", err);
    res.status(500).json({ error: "Could not generate the After Effects script." });
  }
});

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.json({ status: "healthy", time: new Date() });
});

// Housekeeping
pruneUsage();
setInterval(pruneUsage, 6 * 60 * 60 * 1000).unref();
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    flush();
    process.exit(0);
  });
}

// `npm start` passes --production so it works the same on Windows, macOS and Linux.
const isProduction = process.env.NODE_ENV === "production" || process.argv.includes("--production");

async function startServer() {
  // Vite integration for dev server
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
    console.log("Vite development middleware loaded.");
  } else {
    // Serve production static assets
    const distPath = path.join(process.cwd(), "dist");
    // index.html gets the AdSense verification tags in <head>.
    const indexHtml = () => {
      const html = fs.readFileSync(path.join(distPath, "index.html"), "utf8");
      // The build already adds the tags; only inject them for older builds.
      return html.includes("google-adsense-account") ? html : html.replace("</head>", adsenseHeadTags() + "</head>");
    };
    app.get(["/", "/index.html"], (_req, res) => res.type("html").send(indexHtml()));
    // extensions: /guides/x serves guides/x.html (the static content pages).
    // /guides is both a page (guides.html) and a folder, so it needs its own route.
    app.get("/guides", (_req, res) => res.sendFile(path.join(distPath, "guides.html")));
    app.use(express.static(distPath, { index: false, extensions: ["html"] }));
    // Files dropped into public/ after the build (e.g. support-qr.png) are
    // served too, so changing the QR needs no rebuild.
    app.use(express.static(path.join(process.cwd(), "public")));
    app.get("*", (_req, res) => {
      res.type("html").send(indexHtml());
    });
    console.log("Serving production static assets from:", distPath);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Caption Studio Pro running at http://localhost:${PORT} (${isProduction ? "production" : "development"} mode)`);
  });
}

// On Vercel the app is exported to a serverless function (api/index.ts) and
// the static site is served from dist/ by Vercel's CDN.
if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
  });
}

export default app;
