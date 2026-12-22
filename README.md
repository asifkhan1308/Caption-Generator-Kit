# Caption Studio Pro

**Animated, word-timed captions for Reels, Shorts and TikTok.** A product you can sell, with two parts that share one account system:

| | **Website** (`/app`) | **After Effects plugin** (`ae-plugin/`) |
|---|---|---|
| Who it's for | Anyone with a video | Motion designers in After Effects 2020+ |
| What it does | Upload a video → captions → style → export | Transcribe the open comp → captions become native AE text layers |
| Exports | MP4 video with burned-in captions and sound effects, SRT, VTT, JSON, TXT, AE script | Animated text layers and sound-effect layers, added in one undo step |
| Styles | 16 presets · 20 entrance animations · 5 exit transitions · 6 sound effects | Same |

Both run on **free speech recognition (Whisper)** out of the box, so no API key and no per-minute bill. **Gemini** can be switched on as a second option, and is better for Hinglish and for translating into 40+ languages.

**It's free for everyone by default.** Every feature is unlocked with no watermark and no sign-up, and the site makes money from **ads** (Google AdSense or a direct sponsor) and a **"Support the developer"** button that shows your payment QR code. If you'd rather sell it, set `FREE_MODE=false` to switch to free and Pro plans with license keys sold through Stripe or any store.

---

## 1. Try it in 2 minutes

You need [Node.js 20 or newer](https://nodejs.org).

```bash
npm install
npm run dev
```

Open **http://localhost:3000** and you'll see the landing page. Click **Try it free**, upload a video, and captions appear in a few seconds. The first run downloads the speech model (~80 MB) once.

To test Pro features, make yourself a license key and paste it into **Upgrade → Already have a license key?**:

```bash
npm run license -- create you@example.com
```

---

## 2. How it works

```
Video ─▶ audio (16 kHz) ─▶ speech recognition ─▶ word timings ─▶ 1–3 word captions ─▶ style & animate ─▶ export
                              │
                              ├─ Whisper in the browser   (website · free · audio never leaves the device)
                              ├─ Whisper on your server   (AE plugin · free · runs on your server's CPU)
                              └─ Gemini on your server    (optional · paid per minute · best for Hinglish & translation)
```

| | Whisper (default) | Gemini (optional) |
|---|---|---|
| Cost to you | **$0** | Google bills per audio minute |
| Setup | Nothing | Put `GEMINI_API_KEY` in `.env` |
| Languages | Detects and transcribes 90+ languages; can translate **into English** | Better on mixed/Hinglish speech; translates **into 40+ languages** |
| Model sizes | Fast (~40 MB), Balanced (~80 MB), Accurate (~250 MB) | — |

Gemini always shows in the engine switch; it's greyed out ("Not enabled") until you add a key.

---

## 3. Making money: free mode, ads and support

Free mode is on by default (`FREE_MODE=true`). Everyone gets every feature, including After Effects export, with no watermark. Each visitor gets 600 transcription minutes a month (`FREE_MODE_MONTHLY_MINUTES`) so nobody can overload your server.

**Support the developer (your QR code):** it's already set up with your UPI QR (`public/support-qr.png`) and UPI ID `aafatkhan666-1@okicici`. On phones there's also a "Pay with UPI app" button. To change it:
1. Replace `public/support-qr.png` (`.jpg`, `.webp` and `.svg` work too). No rebuild is needed.
2. Optionally set `SUPPORT_UPI_ID`, `SUPPORT_PAYPAL`, `SUPPORT_KOFI`, `SUPPORT_BMC` (a username or link each, shown as "Outside India? Pay by card"), `SUPPORT_LINK_URL` and `SUPPORT_MESSAGE` in `.env`.
3. Restart. A ❤ **Support** button appears in the studio header, landing page and footer, and in the AE plugin. After each video render, a small "Your video is ready" note asks for support. The default message says the tool is kept free and that support keeps it that way.

**Ads**, in three spots: a banner on the landing page and under the studio, a box in the Export panel, and one shown while a video renders.
- **Google AdSense:** already set up with your publisher ID `ca-pub-1961648443244773`. The server puts the AdSense verification tag and script in every page's `<head>` and publishes `/ads.txt`, so AdSense's "verify site" step passes as soon as the site is live. Ads start showing once Google approves the site. `ADSENSE_CLIENT` overrides the ID, and `ADSENSE_CLIENT=""` turns ads off. Ad-unit ids (`ADSENSE_SLOT_BANNER`, `_SIDEBAR`, `_EXPORT`) are optional; without them AdSense picks sizes automatically.
- **A direct sponsor:** set `SPONSOR_IMAGE_URL` and `SPONSOR_LINK_URL` to show their banner (used when AdSense isn't set).
- With neither, those spots show a small "This tool is free, support the developer" card instead (or nothing if support isn't set up).

The After Effects plugin doesn't show ads; it shows the support card instead.

## 3b. Plans (only when `FREE_MODE=false`)

| | Free | Pro ($12/mo by default) |
|---|---|---|
| Transcriptions | 3 per day | 600 minutes per month |
| Longest clip | 60 seconds | 15 minutes |
| Watermark on video | Yes | No |
| Translation | — | ✓ |
| After Effects export & plugin layers | — | ✓ |
| Custom phrasing instructions (Gemini) | — | ✓ |

Every number and the price label can be changed in `.env` (see `.env.example`).

**How strict is it?**
- Gemini and the AE plugin send audio to your server, so the server checks clip length from the audio itself and nobody can fake it.
- In-browser Whisper runs on the user's machine, so the server trusts the clip length the browser reports, and the watermark is drawn in the browser too. A technical user could bypass that. It costs you nothing (no API bill), only a possible upgrade.

---

## 4. Launch checklist (to start selling)

1. **Deploy the website**: any Node host works (Render, Railway, Fly.io, a VPS).
   ```bash
   npm install
   npm run build
   npm start
   ```
   - Copy `.env.example` to `.env` and set `APP_URL` to your public address, e.g. `https://captions.example.com`.
   - Give the server a **persistent disk** and point `DATA_DIR` at it. Licenses and usage are saved in `DATA_DIR/db.json`.
   - Behind a proxy or load balancer, set `TRUST_PROXY=true`.
2. **Take payments** (pick one):
   - **Stripe (automatic):**
     - Create a Product with a monthly Price, then set `STRIPE_SECRET_KEY` and `STRIPE_PRICE_ID`.
     - Add a webhook to `https://YOUR_SITE/api/billing/webhook` for `customer.subscription.updated` and `customer.subscription.deleted`, plus `charge.refunded` if you use `STRIPE_MODE=payment`. Then set `STRIPE_WEBHOOK_SECRET`.
     - Buyers click **Get Pro**, pay, and get a key straight away. Cancelling or refunding switches the key off.
   - **Any other store:** sell on Gumroad, Lemon Squeezy, etc. and email buyers a key:
     ```bash
     npm run license -- create buyer@example.com
     npm run license -- list
     npm run license -- revoke CSP-XXXX-XXXX-XXXX-XXXX
     ```
3. **Package the plugin** with your site's address baked in:
   ```bash
   npm run package:plugin -- --server=https://captions.example.com
   ```
   This makes `ae-plugin/caption-studio-pro-ae.zip`, which contains one folder, `caption-studio-pro`.
4. **Sign the plugin** so customers can install it normally. Use Adobe's [ZXPSignCmd](https://github.com/Adobe-CEP/CEP-Resources/tree/master/ZXPSignCMD), which runs on Windows/macOS. Unzip first, then:
   ```bash
   ZXPSignCmd -selfSignedCert US CA "Your Company" "Caption Studio Pro" <password> cert.p12
   ZXPSignCmd -sign caption-studio-pro caption-studio-pro.zxp cert.p12 <password> -tsa http://timestamp.digicert.com
   ```
   Customers install the `.zxp` with a free ZXP installer (e.g. aescripts ZXP Installer) and enter their Pro key in the panel. You can also list it on Adobe Exchange.

**Running costs:** with Whisper only, it's just the hosting. The AE plugin's transcription runs on your server's CPU, one job at a time, with one model in memory: plan for about 1 GB of RAM (1.5 GB if users pick Accurate). An 11-second clip takes 2–7 s depending on model size. With Gemini on, you also pay Google per audio minute. Tune the free limits in `.env` against that bill.

---

## 4b. Hosting on Vercel

The repo deploys to Vercel as-is: import it in Vercel (or push to a linked repo) and it builds with `npm run build:vercel` (set in `vercel.json`). That produces the static site plus one small API function.

- **Website:** works fully. Captions run on-device in the visitor's browser, and ads, support and the AE script export all work.
- **AdSense:** `index.html` already carries your verification tag, and `/ads.txt` is served.
- **After Effects plugin:** server-side Whisper is too big for a Vercel function, so it is off there. Point the plugin at Vercel only if you set `GEMINI_API_KEY` in Vercel and pick Gemini in the panel; otherwise run the server elsewhere (`npm start` on any VPS) for the plugin.
- **Data:** Vercel has no lasting disk, so fair-use counters and license keys live in `/tmp` and reset now and then. That is fine in free mode; for paid plans, host with a real disk (`DATA_DIR`).
- **Upload size:** Vercel caps requests at 4.5 MB, which limits Gemini uploads to a few minutes of audio.
- **Settings to add in Vercel** (*Project › Settings › Environment Variables*, then redeploy): `CONTACT_EMAIL` for the Contact page, and optionally `SUPPORT_PAYPAL` / `SUPPORT_KOFI` / `SUPPORT_BMC`, `GEMINI_API_KEY`.
- **Plugin pointing at your site:** build it with your address baked in, `npm run package:plugin -- --server=https://your-site.vercel.app`. The panel then greys out Whisper and explains what to do if the server can't run it.

## 4c. Guides, About, Privacy and Contact pages

Every build writes static pages that search engines and AdSense reviewers can read without JavaScript: `/guides` (5 how-to articles), `/about`, `/privacy` (with Google's required ad-cookie wording), `/contact`, plus `/robots.txt` and `/sitemap.xml`. Edit or add articles in `shared/sitePages.ts`. Submit `/sitemap.xml` in Google Search Console to get them indexed.

## 5. The After Effects plugin

**Using it** (*Window › Extensions › Caption Studio Pro*):
1. **Composition**: open a comp with audio.
2. **Transcribe**: the panel renders the comp's audio, sends it to your server and returns word-timed captions. Pick Whisper (any language, optional translate-to-English) or Gemini.
3. **Review**: fix any word, or delete a caption.
4. **Create layers** (Pro): pick a style, animation, exit, sound effect, text case and height. Every caption becomes a styled, animated text layer, all in one undo step.

Long captions shrink automatically to stay inside the frame. Fonts that aren't installed fall back to Arial.

**Sound effects** are generated in code (no audio files to license). The plugin saves the chosen sound as a small WAV in a `Caption Studio SFX` folder next to your project (or in Documents if the project isn't saved), imports it once, and adds an audio layer at the start of each caption (or only captions with highlight words). This needs *Preferences › Scripting & Expressions › Allow Scripts to Write Files and Access Network*; if it's off, the captions are still created and the panel tells you how to turn it on.

**Installing it yourself while testing** (without signing):
1. Build the panel:
   ```bash
   npm run build:plugin
   ```
2. Allow unsigned panels (one time).
   - On macOS:
     ```bash
     for v in 9 10 11 12; do defaults write com.adobe.CSXS.$v PlayerDebugMode 1; done
     ```
   - On Windows, in Command Prompt:
     ```bash
     for %v in (9 10 11 12) do reg add HKCU\Software\Adobe\CSXS.%v /v PlayerDebugMode /t REG_SZ /d 1 /f
     ```
3. Copy `ae-plugin/dist` to the extensions folder as `caption-studio-pro`:
   - macOS: `~/Library/Application Support/Adobe/CEP/extensions/caption-studio-pro`
   - Windows: `%APPDATA%\Adobe\CEP\extensions\caption-studio-pro`
4. Restart After Effects. Keep `npm run dev` running: the panel talks to `http://localhost:3000` unless you change it under **Account & server**.

**The website's AE export** (`.jsx`) is the alternative to the plugin for users who don't want to install anything. Download it in the Export tab, then in After Effects choose *File › Scripts › Run Script File*. It works in After Effects CC 2018+.

---

## 6. Settings (`.env`)

Everything is optional. Copy `.env.example` to `.env` and uncomment what you need.

| Setting | What it does |
|---|---|
| `GEMINI_API_KEY` | Turns on the Gemini engine |
| `APP_URL` | Your public site address (used for Stripe redirects) |
| `PORT`, `DATA_DIR`, `TRUST_PROXY` | Server port, where licenses are stored, proxy support |
| `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_MODE` | Stripe checkout (`subscription` or one-time `payment`) |
| `FREE_DAILY_TRANSCRIPTIONS`, `FREE_MAX_CLIP_SECONDS` | Free plan limits (default 3, 60) |
| `PRO_MONTHLY_MINUTES`, `PRO_MAX_CLIP_SECONDS`, `PRO_PRICE_LABEL` | Pro plan limits and price shown (default 600, 900, "$12/mo") |
| `SERVER_WHISPER` | `false` turns off server-side Whisper (the AE plugin then needs Gemini) |
| `GEMINI_MODELS` | Gemini models to try in order |
| `FREE_MODE`, `FREE_MODE_MONTHLY_MINUTES` | Everything free (default on) and the per-visitor monthly minutes |
| `ADSENSE_CLIENT`, `ADSENSE_SLOT_*` | Google AdSense ads |
| `SPONSOR_IMAGE_URL`, `SPONSOR_LINK_URL`, `SPONSOR_LABEL` | A direct sponsor banner |
| `SUPPORT_QR_URL`, `SUPPORT_UPI_ID`, `SUPPORT_PAYPAL`, `SUPPORT_KOFI`, `SUPPORT_BMC`, `SUPPORT_LINK_URL`, `SUPPORT_LINK_LABEL`, `SUPPORT_NAME`, `SUPPORT_MESSAGE` | The "Support the developer" card (or drop your QR at `public/support-qr.png`) |
| `CONTACT_EMAIL`, `SITE_URL` | Email on the Contact page; absolute site URL for the sitemap (auto on Vercel) |

---

## 7. Troubleshooting

| Problem | Fix |
|---|---|
| "Could not load the speech model" | The first run downloads the model from Hugging Face; check the internet connection. After that it's cached. |
| Gemini is greyed out | Add `GEMINI_API_KEY` to `.env` and restart. |
| Plugin isn't under *Window › Extensions* | Unsigned panels aren't allowed yet (step 2 above), or the folder is nested one level too deep. `CSXS/manifest.xml` must be directly inside `caption-studio-pro`. |
| Plugin says "Can't reach …" | The server isn't running, or the URL under **Account & server** is wrong. |
| Plugin: "No audio output template found" | In After Effects: *Edit › Templates › Output Module*, add a template named **WAV** with audio output only. |
| Downloaded video is `.webm` | The browser can't record MP4 (e.g. Firefox). Chrome, Edge and Safari produce MP4. |
| Free limit reached while testing | Create a Pro key with `npm run license -- create`. |

---

## For developers

```bash
npm test             # 52 tests: free mode, ads & support settings, metering, caption grouping, AE script in a mock After Effects
                     # (every style × animation × exit, sound-effect files byte-for-byte),
                     # sound synthesis, plugin audio decoding vs ffmpeg, plugin render logic
npm run lint         # TypeScript check
npm run build        # website + server → dist/
npm run build:plugin # AE panel → ae-plugin/dist/
```

```
server.ts                    API: transcription, plans, billing, exports
server/plans.ts              Plan limits and quota checks
server/store.ts              License and usage storage (JSON file; swap for a database here)
server/stripe.ts             Checkout, license claim, webhook verification
server/whisper.ts            Whisper on the server (used by the AE plugin)
shared/afterEffects.ts       After Effects script generator (website export and plugin)
shared/whisperLanguage.ts    Spoken-language detection (browser and server)
src/App.tsx                  The caption studio
src/workers/whisper.worker.ts  Whisper in the browser
src/lib/captionGrouping.ts   Word timings → short captions
src/pages/                   Landing and checkout-success pages
scripts/license.ts           License key command line
ae-plugin/                   After Effects panel: manifest, host script, panel UI, build script
public/demo.mp4              Demo clip shown before a user uploads
```
