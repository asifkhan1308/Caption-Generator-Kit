# Caption Studio Pro

**Animated, word-timed captions for Reels, Shorts and TikTok.** A product you can sell, with two parts that share one account system:

| | **Website** (`/app`) | **Plugin for Premiere Pro and After Effects** (`ae-plugin/`) |
|---|---|---|
| Who it's for | Anyone with a video | Editors in Premiere Pro and motion designers in After Effects |
| What it does | Upload a video → captions → style → export | Transcribe the open sequence or comp **on the computer, offline** → captions added to the timeline |
| Output | MP4 with burned-in captions and sound effects, SRT, VTT, JSON, TXT, AE script | **AE:** animated text layers + SFX layers in one undo step. **Premiere:** animated transparent caption clip on a free track + editable caption track + SFX track |
| Styles | 34 presets · 20 entrance animations · 5 exit transitions · 6 sound effects · karaoke word highlight · auto keywords and emoji | Same |
| Languages | 99 Whisper languages, auto-detect, translate to English | Same |
| Clean-up | **Caption Doctor**: one click fixes overlaps, flicker gaps, too long/short captions, fillers, repeated words, capitals, your own word list. Rule-based, no AI | Same, runs automatically after transcription |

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
| Languages | Detects and transcribes 99 languages, plus **Hinglish** (Hindi written in English letters: "aaj hum baat karenge"); can translate **into English** | Better on mixed/Hinglish speech; translates **into 40+ languages** |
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

## 5. The Premiere Pro and After Effects plugin

One panel works in both apps (Premiere Pro 2021+ and After Effects 2020+). Speech recognition runs **inside the panel on the user's computer** (Whisper via transformers.js in a Web Worker), so it needs no server, account or API key. The signed releases carry the Balanced and Accurate models and the speech engine inside the panel (`node ae-plugin/build.mjs --with-model=base,small`); the website's unsigned zip carries Balanced (`--with-model=base`). Either way it works offline straight after installing. Models not inside download once on first use (Fast ≈ 40 MB, Accurate ≈ 250 MB) to `~/Library/Application Support/CaptionStudioPro/models` (macOS) or `%APPDATA%\CaptionStudioPro\models` (Windows); after that it works offline. Offline mode needs WebAssembly SIMD, which Adobe's 2024 and newer apps have. In older versions the panel says so and the user can switch the engine to a Caption Studio server (Whisper or Gemini).

**Using it** (*Window › Extensions › Caption Studio Pro*):
1. **Timeline**: open a sequence (Premiere) or a comp with audio (After Effects).
2. **Transcribe**: pick the language (or Auto) and model. In Premiere the panel reads the audio of the clips on unmuted tracks; in After Effects it renders the comp audio. You can also pick an audio/video file, or import an existing SRT/VTT.
3. **Review**: Caption Doctor has already fixed the transcript. Edit any word, add word fixes, *Fix all issues* again or *Undo*.
4. **Add**: pick a preset, animation, exit, sound effect, text case and height (the preview animates live), then:
   - **After Effects** → *Create caption layers*: one styled, animated text layer per caption, in one undo step.
   - **Premiere Pro** → *Add captions to sequence*: one animated transparent clip per caption (a short PNG sequence; repeated frames are hard links, so it uses little disk) on the first free video track above your footage, an editable caption track, and sound effects on a free audio track. Nothing on the timeline is overwritten; the files go in a `Caption Studio` folder next to the project.

Long captions shrink automatically to stay inside the frame. Fonts that aren't installed fall back to Arial.

**Sound effects** are generated in code (no audio files to license). The plugin saves the chosen sound as a small WAV in a `Caption Studio SFX` folder next to your project (or in Documents if the project isn't saved), imports it once, and adds an audio layer at the start of each caption (or only captions with highlight words). This needs *Preferences › Scripting & Expressions › Allow Scripts to Write Files and Access Network*; if it's off, the captions are still created and the panel tells you how to turn it on.

**Download for users (signed).** The *Plugin* GitHub workflow (`.github/workflows/plugin.yml`) builds the panel, signs it with Adobe's ZXPSignCmd on macOS and on Windows (Adobe recommends signing on the platform it's for), and on every push to `main` publishes `caption-studio-pro-mac.zip` and `caption-studio-pro-windows.zip` as the latest GitHub release (`plugin-v<version>`). The landing page's **Download for Mac / Windows** buttons link there. A signed panel loads without `PlayerDebugMode`, so the installers only turn that setting on for unsigned copies; each package also has an *If the panel is blank* script for the Adobe versions that still reject it, and the release also has each platform's `.zxp` for ZXP installers.

- Optional repository settings: variable `SITE_URL` (your live site, so the panel links to it and checks it for updates), and secrets `ZXP_CERT_BASE64` + `ZXP_CERT_PASSWORD` to sign every release with the same certificate (otherwise each build makes a new self-signed one).
- To release a new version, raise `ExtensionBundleVersion` in `ae-plugin/CSXS/manifest.xml`. Installed panels read `/downloads/plugin-version.json` from the site and show an update banner.
- `npm run build` and `npm run build:vercel` still serve an unsigned build for any OS at `/downloads/caption-studio-pro-plugin.zip`.

**Installing it yourself while testing**:
1. Build the panel and the zip:
   ```bash
   npm run package:plugin
   ```
2. Unzip `ae-plugin/caption-studio-pro-ae.zip` and run the installer for your OS, or do it by hand:
   - Allow unsigned panels (one time). On macOS:
     ```bash
     for v in 9 10 11 12 13; do defaults write com.adobe.CSXS.$v PlayerDebugMode 1; done
     ```
     On Windows, in Command Prompt:
     ```bash
     for %v in (9 10 11 12 13) do reg add HKCU\Software\Adobe\CSXS.%v /v PlayerDebugMode /t REG_SZ /d 1 /f
     ```
   - Copy `ae-plugin/dist` to the extensions folder as `caption-studio-pro`: `~/Library/Application Support/Adobe/CEP/extensions/` (macOS) or `%APPDATA%\Adobe\CEP\extensions\` (Windows).
3. Restart Premiere Pro or After Effects. A server is only needed for the Whisper-server and Gemini engines (`npm run dev`, set under **Account & server**).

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
| "Could not load the speech model" | Fast and Accurate (and Balanced in builds without `--with-model`) download from Hugging Face on first use; check the internet connection. After that they're cached. |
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
