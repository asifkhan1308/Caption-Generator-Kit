/**
 * Static content pages (how-to guides, About, Privacy, Contact) rendered to
 * plain HTML at build time. Search engines and AdSense reviewers read them
 * without running JavaScript, unlike the React app.
 */

export interface SitePage {
  /** URL path without a leading slash, e.g. "guides/instagram-reels-captions" */
  slug: string;
  title: string;
  description: string;
  /** Body HTML (trusted, written here) */
  body: string;
  guide?: boolean;
}

export interface SiteOptions {
  /** Absolute site URL for canonical links and the sitemap ("" when unknown) */
  siteUrl: string;
  /** Extra tags for <head> (AdSense verification + script) */
  headTags: string;
  contactEmail: string;
  /** Shown in the About page */
  ownerName: string;
}

const APP = "Caption Studio Pro";

const cta = `<p class="cta"><a class="btn" href="/app">Open the free caption editor</a></p>`;

export const GUIDES: SitePage[] = [
  {
    slug: "guides/instagram-reels-captions",
    guide: true,
    title: "How to add animated captions to Instagram Reels (free)",
    description:
      "Add accurate, animated captions to Instagram Reels for free: auto-transcribe on your device, pick a style, and export a ready-to-post video.",
    body: `
<p>Most Reels are watched with the sound off, so captions decide whether people keep watching. Here is how to add animated, word-timed captions to a Reel in a few minutes, for free and without a watermark.</p>
<h2>1. Export your Reel without text</h2>
<p>Edit the cut in your usual app (CapCut, InShot, Premiere, the Instagram editor) but leave captions off. Export it as a 9:16 video, ideally 1080&times;1920.</p>
<h2>2. Transcribe it on your device</h2>
<p>Open the <a href="/app">caption editor</a> and drop in the video. Leave the engine on <strong>On-device</strong>: speech recognition (OpenAI's Whisper model) runs inside your browser, so the video is never uploaded. Pick the spoken language, or leave it on auto-detect.</p>
<ul>
<li><strong>Fast</strong> (about 40&nbsp;MB) suits phones and clear speech.</li>
<li><strong>Balanced</strong> (about 80&nbsp;MB) is the best all-rounder on a laptop.</li>
<li><strong>Accurate</strong> (about 250&nbsp;MB) helps with accents and mixed languages.</li>
</ul>
<p>The model downloads once and is then cached, so the next video starts straight away.</p>
<h2>3. Fix any words</h2>
<p>Click a caption to correct spelling, brand names or slang. Keep captions to 2&ndash;4 words each: short chunks are easier to read on a phone and feel punchier.</p>
<h2>4. Choose a style that fits Reels</h2>
<p>Bold, high-contrast styles work best on busy footage. Good starting presets are <em>Impact Studio</em>, <em>Bold Yellow</em> and <em>Hype Shake</em>. Use an entry animation such as <em>Spring Pop</em> or <em>Kinetic Snap</em> for energy, and a gentle exit like <em>Fade</em>.</p>
<h2>5. Keep captions inside the safe zone</h2>
<p>Instagram covers the bottom of a Reel with the caption, username and buttons, and the right edge with like and share icons. Place captions roughly in the middle third of the frame so nothing is hidden.</p>
<h2>6. Export and post</h2>
<p>Export the video with captions burned in and upload it to Instagram as usual. If you prefer Instagram's own subtitles, download an <strong>SRT</strong> file instead.</p>
${cta}`,
  },
  {
    slug: "guides/youtube-shorts-subtitles",
    guide: true,
    title: "Auto subtitles for YouTube Shorts: burned-in or SRT?",
    description:
      "Two ways to subtitle YouTube Shorts: burned-in animated captions for retention, or an SRT file for YouTube's own captions. How to make both for free.",
    body: `
<p>YouTube Shorts gives you two ways to show subtitles. Here is when to use each, and how to make them automatically.</p>
<h2>Burned-in captions</h2>
<p>The words are part of the video, so every viewer sees them, on every device, with the style you chose. Animated burned-in captions are what most top Shorts use because they hold attention while the sound is off.</p>
<h2>SRT subtitle files</h2>
<p>An SRT file is a plain text list of captions with timings. Upload it in YouTube Studio under <em>Subtitles</em>. Viewers can turn it on or off, YouTube can translate it, and the text is indexed for search. You can't style it.</p>
<h2>Best of both</h2>
<p>Many creators burn in short animated captions for the Short itself and also upload an SRT so the text is searchable. With the <a href="/app">caption editor</a> you can do both from one transcript:</p>
<ol>
<li>Drop in your Short and transcribe it on your device.</li>
<li>Correct any words in the caption list.</li>
<li>Export the video with captions burned in.</li>
<li>Download the same captions as <strong>SRT</strong> (or <strong>VTT</strong>) and upload it in YouTube Studio.</li>
</ol>
<h2>Tips for Shorts</h2>
<ul>
<li>Keep the first caption on screen within the first second: that's when people decide to swipe.</li>
<li>Use 2&ndash;4 words per caption and highlight one key word with colour.</li>
<li>Stay away from the bottom 20% of the frame, where the title and channel name sit.</li>
</ul>
${cta}`,
  },
  {
    slug: "guides/after-effects-auto-captions",
    guide: true,
    title: "Auto captions in After Effects as editable text layers",
    description:
      "Generate word-timed captions in After Effects automatically: one text layer per caption, with animation, exits and sound effects you can still edit.",
    body: `
<p>After Effects has no built-in auto captions. ${APP} fills the gap: it transcribes your audio and creates real, editable text layers, already timed and animated.</p>
<h2>Two ways to use it</h2>
<ul>
<li><strong>From the website:</strong> caption your video in the <a href="/app">editor</a>, then choose <em>After Effects</em> export. You get a <code>.jsx</code> script. In After Effects, open your composition and run <em>File &rarr; Scripts &rarr; Run Script File</em>.</li>
<li><strong>With the panel:</strong> <a href="/downloads/caption-studio-pro-plugin.zip">download the free plugin</a>, run its installer, open <em>Window &rarr; Extensions &rarr; Caption Studio Pro</em> and press <em>Transcribe</em>. Speech recognition runs on your computer, so no upload or API key is needed. Then click <em>Create caption layers</em>. The <a href="/guides/premiere-pro-auto-captions">install guide</a> has the details.</li>
</ul>
<h2>What you get</h2>
<ul>
<li>One text layer per caption, trimmed to when it is spoken.</li>
<li>Keyframed entry animations (20 to choose from) and exits.</li>
<li>Optional sound effects placed on each caption.</li>
<li>Normal text layers: change the font, colour or animation like any other layer.</li>
</ul>
<h2>Tips</h2>
<ul>
<li>Pre-compose the captions if you want to move or scale them all at once.</li>
<li>For a 9:16 Reel, keep captions within the middle third so app buttons don't cover them.</li>
<li>If a word is wrong, fix it in the editor before exporting: it's faster than editing layers one by one.</li>
</ul>
${cta}`,
  },
  {
    slug: "guides/premiere-pro-auto-captions",
    guide: true,
    title: "Free animated auto captions in Premiere Pro (plugin)",
    description:
      "Install the free Caption Studio Pro panel for Premiere Pro and After Effects: offline speech recognition in 99 languages, animated caption styles and one-click fixes.",
    body: `
<p>Premiere Pro can transcribe speech, but its captions are plain text with no animation. The free ${APP} panel adds the animated, word-timed captions people expect on Reels, Shorts and TikTok, and it works in After Effects too.</p>
<h2>1. Download and install</h2>
<ol>
<li>Download the plugin for <a href="https://github.com/asifkhan1308/Caption-Generator-Kit/releases/latest/download/caption-studio-pro-mac.zip">Mac</a> or <a href="https://github.com/asifkhan1308/Caption-Generator-Kit/releases/latest/download/caption-studio-pro-windows.zip">Windows</a>.</li>
<li><strong>Mac:</strong> double-click the zip to unzip it, then double-click <em>Install on Mac.command</em>. If macOS blocks it, open <em>System Settings &rarr; Privacy &amp; Security</em>, scroll down and click <em>Open Anyway</em> (on macOS 14 or older, right-click the file and choose <em>Open</em>).</li>
<li><strong>Windows:</strong> right-click the zip and choose <em>Extract All</em>, then double-click <em>Install on Windows.bat</em> in the extracted folder.</li>
<li>Restart Premiere Pro or After Effects, then open <em>Window &rarr; Extensions &rarr; Caption Studio Pro</em>.</li>
</ol>
<p>These downloads are signed, so Premiere Pro and After Effects load the panel without any extra settings. If the panel opens blank (some Adobe versions are strict about panels that don't come from Adobe Exchange), run <em>If the panel is blank</em> from the same folder and restart the app. You can also install <code>caption-studio-pro.zxp</code> with a ZXP installer, or copy the <code>caption-studio-pro</code> folder to <code>~/Library/Application Support/Adobe/CEP/extensions/</code> on a Mac or <code>%APPDATA%\\Adobe\\CEP\\extensions\\</code> on Windows.</p>
<p>The panel tells you when a new version is available.</p>
<h2>2. Transcribe your sequence</h2>
<p>Open the sequence and press <em>Transcribe</em>. The panel reads the audio of the clips on your unmuted tracks, so there's nothing to export. Leave the language on <em>Auto-detect</em> or choose one of 99 languages, including Hindi, Tamil, Telugu, Bengali, Urdu, Spanish, Arabic, Indonesian and Japanese. Tick <em>Translate to English</em> to get English captions from any language.</p>
<p>The <em>Balanced</em> and <em>Accurate</em> speech models (Whisper) come inside the plugin, so it works with no internet and your audio never leaves your computer. <em>Fast</em> downloads once (40&nbsp;MB) if you choose it.</p>
<h2>3. Let Caption Doctor clean up</h2>
<p>Raw transcripts have small problems: captions that overlap, flash by too fast or stay up too long, lines that are too long, "um" and "uh", repeated words and missing capitals. Caption Doctor fixes all of these automatically after every transcription, using plain rules rather than AI. You can also run it again with <em>Fix all issues</em>, add your own word fixes (for example brand names), and undo any change.</p>
<h2>4. Pick a style and add it</h2>
<p>Choose one of 34 presets, an entrance animation (20 to pick from), an exit, an optional sound effect and, under <em>Spoken word</em>, a karaoke highlight that lights up each word as it is said, plus <em>Auto keywords</em> and <em>Auto emoji</em>; the panel previews the animation live. Then press <em>Add captions to sequence</em>. You get:</p>
<ul>
<li><strong>Animated captions</strong> as a transparent clip on the first free video track above your footage.</li>
<li><strong>An editable caption track</strong> with the same text, for quick edits and accessibility.</li>
<li><strong>Sound effects</strong> on their own audio track, at each caption or only on highlighted words.</li>
</ul>
<p>The panel never overwrites anything on your timeline. Its files are saved in a <em>Caption Studio</em> folder next to your project.</p>
<h2>Requirements</h2>
<ul>
<li>Premiere Pro or After Effects 2024 or newer for transcription on your computer. Older versions can still connect to a Caption Studio server.</li>
<li>macOS or Windows.</li>
</ul>
${cta}`,
  },
  {
    slug: "guides/tiktok-captions",
    guide: true,
    title: "How to make TikTok-style word-by-word captions",
    description:
      "Create the popular TikTok caption look: big bold words that pop in as they're spoken. Free, automatic and without a watermark.",
    body: `
<p>The TikTok caption look is simple: a few big, bold words at a time, popping in exactly when they're spoken. Here is how to get it automatically.</p>
<h2>The recipe</h2>
<ol>
<li><strong>Short chunks.</strong> Set 1&ndash;3 words per caption. Single-word captions feel the most energetic.</li>
<li><strong>Heavy font.</strong> Use a thick sans-serif in white or yellow with a dark outline or shadow, so it reads on any background.</li>
<li><strong>Pop animation.</strong> <em>Spring Pop</em>, <em>Impact Slam</em> or <em>Kinetic Snap</em> give the classic bounce.</li>
<li><strong>Centre placement.</strong> Keep words in the middle of the screen, away from the TikTok caption and buttons.</li>
<li><strong>Optional sound.</strong> A soft pop or click on each caption adds punch. Keep it quiet so it doesn't fight your voice.</li>
</ol>
<h2>Doing it in the editor</h2>
<p>Drop your video into the <a href="/app">caption editor</a>, transcribe it on your device, choose a preset such as <em>Hype Shake</em> or <em>Comic Burst</em>, set words per caption, and export. There is no watermark and nothing to pay.</p>
<h2>Common mistakes</h2>
<ul>
<li>Too many words on screen: viewers stop reading after about four.</li>
<li>Captions that run ahead of the voice: check timing on the preview before exporting.</li>
<li>Low contrast: thin white text vanishes on bright footage. Add an outline or a background box.</li>
</ul>
${cta}`,
  },
  {
    slug: "guides/srt-vs-vtt",
    guide: true,
    title: "SRT vs VTT subtitle files: which one should you use?",
    description:
      "The difference between SRT and WebVTT subtitle files, which platforms accept each, and how to create both automatically for free.",
    body: `
<p>SRT and VTT are both plain-text subtitle formats: a list of captions with start and end times. They look almost the same, but platforms prefer different ones.</p>
<h2>SRT (SubRip)</h2>
<ul>
<li>The most widely accepted format: YouTube, Facebook, LinkedIn, Vimeo, Premiere Pro, DaVinci Resolve and most players.</li>
<li>Numbered captions, times written like <code>00:00:01,500</code> (with a comma).</li>
<li>No styling.</li>
</ul>
<h2>VTT (WebVTT)</h2>
<ul>
<li>The web standard used by the HTML <code>&lt;video&gt;</code> element and many web players.</li>
<li>Starts with a <code>WEBVTT</code> line, times use a dot: <code>00:00:01.500</code>.</li>
<li>Supports basic positioning and styling.</li>
</ul>
<h2>What they look like</h2>
<p>The same caption in SRT:</p>
<pre><code>1
00:00:01,500 --&gt; 00:00:03,200
Captions keep people watching</code></pre>
<p>And in VTT:</p>
<pre><code>WEBVTT

00:00:01.500 --&gt; 00:00:03.200
Captions keep people watching</code></pre>
<h2>Which to choose</h2>
<p>Use <strong>SRT</strong> for social platforms and video editors. Use <strong>VTT</strong> for a video on your own website. When unsure, SRT is the safer choice.</p>
<h2>Converting between them</h2>
<p>Because the formats are so close, converting by hand only means adding the <code>WEBVTT</code> header, removing the caption numbers and swapping the commas in the times for dots. It's quicker to download whichever format you need again from the same transcript.</p>
<h2>Make both automatically</h2>
<p>In the <a href="/app">caption editor</a>, transcribe your video, fix any words, then download SRT and VTT from the export menu. Both come from the same transcript, so their timings match.</p>
${cta}`,
  },
];

export function infoPages(o: SiteOptions): SitePage[] {
  const contact = o.contactEmail
    ? `<p>Email: <a href="mailto:${esc(o.contactEmail)}">${esc(o.contactEmail)}</a>. I usually reply within a few days.</p>`
    : `<p>Use the <a href="/#support">support section</a> on the home page to reach the developer.</p>`;
  return [
    {
      slug: "about",
      title: `About ${APP}`,
      description: `${APP} is a free tool for animated captions on short videos, made by an independent developer.`,
      body: `
<p>${APP} is a free tool that turns speech in your videos into animated captions for Reels, Shorts and TikTok, and into editable layers for After Effects.</p>
<p>It was made${o.ownerName ? ` by ${esc(o.ownerName)}` : ""}, an independent developer, because good captions shouldn't need a subscription or leave a watermark on your work.</p>
<h2>How it stays free</h2>
<p>Transcription runs on your own device, so it costs almost nothing to serve. The site shows a few ads, and some people choose to support the developer directly. That covers hosting and new features.</p>
<h2>What it does</h2>
<ul>
<li>Automatic, word-timed transcription in many languages.</li>
<li>20 caption animations, exits, presets and optional sound effects.</li>
<li>Exports: video with burned-in captions, SRT and VTT files, and After Effects layers.</li>
</ul>
<p>Read the <a href="/guides">guides</a> to get started.</p>`,
    },
    {
      slug: "privacy",
      title: "Privacy policy",
      description: `How ${APP} handles your videos and data, cookies and advertising.`,
      body: `
<p>Last updated: ${new Date().toISOString().slice(0, 10)}</p>
<h2>Your videos</h2>
<p>On this website, your video and audio are processed in your browser and are not uploaded: speech recognition (Whisper) runs on your own device. The Premiere Pro and After Effects plugin also works on your own computer. Only if you switch the plugin to its optional Server engine is the audio sent to the server you entered, where it is transcribed and not stored.</p>
<h2>What this site stores</h2>
<p>To apply fair-use limits, the server keeps a count of minutes used per anonymous browser ID or IP address. Your settings (such as chosen style) are kept in your own browser's local storage. There are no user accounts.</p>
<h2>Advertising and cookies</h2>
<p>This site uses Google AdSense to show ads. Third-party vendors, including Google, use cookies to serve ads based on your prior visits to this and other websites. Google's use of advertising cookies enables it and its partners to serve ads to you based on those visits. You can opt out of personalised advertising in <a href="https://www.google.com/settings/ads" rel="noopener">Google Ads Settings</a>, or opt out of some third-party vendors' cookies at <a href="https://www.aboutads.info/choices/" rel="noopener">aboutads.info</a>. For more, see <a href="https://policies.google.com/technologies/partner-sites" rel="noopener">how Google uses information from sites that use its services</a>.</p>
<h2>Payments</h2>
<p>Support payments (UPI, PayPal and similar) are handled entirely by those services. This site never sees your card or bank details.</p>
<h2>Contact</h2>
<p>Questions about privacy? See the <a href="/contact">contact page</a>.</p>`,
    },
    {
      slug: "contact",
      title: "Contact",
      description: `Get in touch with the developer of ${APP}.`,
      body: `
<p>Found a bug, have a feature idea or a question about the site? I'd like to hear from you.</p>
${contact}
<p>When reporting a problem, please mention your browser, device and what you were doing, and attach a screenshot if you can.</p>`,
    },
  ];
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

const CSS = `
*{box-sizing:border-box}body{margin:0;background:#000;color:#F5F5F7;font:16px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
a{color:#0A84FF}header,footer{border-color:rgba(255,255,255,.06)}
header{border-bottom:1px solid rgba(255,255,255,.06)}footer{border-top:1px solid rgba(255,255,255,.06);margin-top:64px}
.bar{max-width:760px;margin:0 auto;padding:16px 20px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.brand{color:#F5F5F7;text-decoration:none;font-weight:600}
nav a{color:#86868B;text-decoration:none;margin-left:16px;font-size:14px}nav a:hover{color:#F5F5F7}
main{max-width:760px;margin:0 auto;padding:40px 20px}
h1{font-size:34px;line-height:1.2;letter-spacing:-.02em;margin:0 0 12px}h2{font-size:22px;margin:36px 0 8px}
p,li{color:#D1D1D6}.lead{color:#86868B;font-size:18px}code{background:#1C1C1E;padding:2px 6px;border-radius:6px;font-size:.9em}pre{background:#1C1C1E;border-radius:12px;padding:14px 16px;overflow-x:auto}pre code{padding:0;background:none}
.btn{display:inline-block;background:#0A84FF;color:#fff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:600}
.cta{margin-top:36px}.ad{margin:32px 0;min-height:90px}
.cards{list-style:none;padding:0}.cards li{background:#1C1C1E;border:1px solid rgba(255,255,255,.08);border-radius:16px;padding:18px 20px;margin:12px 0}
.cards a{color:#F5F5F7;font-weight:600;text-decoration:none}.cards p{margin:6px 0 0;font-size:14px;color:#86868B}
footer .bar{font-size:13px;color:#86868B}footer a{color:#86868B;margin-right:14px}`;

function layout(page: SitePage, o: SiteOptions, related: SitePage[]) {
  const canonical = o.siteUrl ? `<link rel="canonical" href="${o.siteUrl}/${page.slug}">` : "";
  const more = related.length
    ? `<h2>More guides</h2><ul>${related.map((g) => `<li><a href="/${g.slug}">${esc(g.title)}</a></li>`).join("")}</ul>`
    : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(page.title.includes(APP) ? page.title : `${page.title} · ${APP}`)}</title>
<meta name="description" content="${esc(page.description)}">
<meta property="og:title" content="${esc(page.title)}">
<meta property="og:description" content="${esc(page.description)}">
<meta property="og:type" content="article">
<meta name="theme-color" content="#000000">
${canonical}
<style>${CSS}</style>
${o.headTags}</head>
<body>
<header><div class="bar"><a class="brand" href="/">${APP}</a><nav><a href="/guides">Guides</a><a href="/about">About</a><a href="/app">Open editor</a></nav></div></header>
<main>
<h1>${esc(page.title)}</h1>
<p class="lead">${esc(page.description)}</p>
${page.body}
${more}
</main>
<footer><div class="bar"><span>&copy; ${new Date().getFullYear()} ${APP}</span><span><a href="/guides">Guides</a><a href="/about">About</a><a href="/privacy">Privacy</a><a href="/contact">Contact</a></span></div></footer>
</body>
</html>
`;
}

function guidesIndex(): SitePage {
  return {
    slug: "guides",
    title: "Caption guides",
    description: "Short, practical guides to captions for Reels, Shorts, TikTok and After Effects.",
    body: `<ul class="cards">${GUIDES.map(
      (g) => `<li><a href="/${g.slug}">${esc(g.title)}</a><p>${esc(g.description)}</p></li>`
    ).join("")}</ul>${cta}`,
  };
}

/** Every static page as { "guides/x": html }. */
export function renderSitePages(o: SiteOptions): Record<string, string> {
  const out: Record<string, string> = {};
  const index = guidesIndex();
  out[index.slug] = layout(index, o, []);
  for (const g of GUIDES) {
    out[g.slug] = layout(g, o, GUIDES.filter((x) => x !== g).slice(0, 3));
  }
  for (const p of infoPages(o)) out[p.slug] = layout(p, o, []);
  return out;
}

export function sitemapXml(siteUrl: string, slugs: string[]): string {
  const urls = ["", "app", ...slugs].map((s) => `  <url><loc>${siteUrl}/${s}</loc></url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function robotsTxt(siteUrl: string): string {
  return `User-agent: *\nAllow: /\nDisallow: /api/\n${siteUrl ? `Sitemap: ${siteUrl}/sitemap.xml\n` : ""}`;
}

/** SITE_URL, else Vercel's production domain (set during Vercel builds), else "". */
export function siteUrlFromEnv(env: Record<string, string | undefined>): string {
  const raw = env.SITE_URL || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  return /^https?:\/\/[^\s/]+/i.test(raw) ? raw.replace(/\/+$/, "") : "";
}
