import React, { useState } from "react";
import {
  ArrowRight,
  Check,
  Clapperboard,
  Download,
  Film,
  Languages,
  Loader2,
  Palette,
  Wand2,
  Zap,
} from "lucide-react";
import { hasSupport, startCheckout, useAppConfig } from "../lib/account";
import AdSlot from "../components/AdSlot";
import StyleShowcase from "../components/StyleShowcase";
import SupportModal, { SupportCard } from "../components/SupportModal";
import { proFeatureList } from "../components/UpgradeModal";

const FEATURES = [
  {
    icon: Wand2,
    title: "Word-perfect timing",
    body: "Upload a clip and get punchy 1–3 word captions aligned to every spoken word. Works with 99 spoken languages.",
  },
  {
    icon: Palette,
    title: "Viral-ready styles",
    body: "34 creator presets, 20 entrance animations, 5 exit transitions and built-in sound effects. Karaoke-style highlight of each word as it is spoken, automatic keyword colours and emoji, outlines, shadows, backgrounds, all live-previewed.",
  },
  {
    icon: Languages,
    title: "Caption Doctor",
    body: "One click fixes overlaps, flicker gaps, captions that are too long or too short, um/uh fillers, repeated words and capitals. Plain rules, no AI.",
  },
  {
    icon: Clapperboard,
    title: "Premiere Pro & After Effects plugin",
    body: "A free panel that captions your timeline in place: animated text layers in After Effects, an animated overlay plus an editable caption track in Premiere Pro.",
  },
  {
    icon: Film,
    title: "Burned-in video",
    body: "Render the captioned video right in your browser at full resolution, ready to post.",
  },
  {
    icon: Zap,
    title: "Works with every editor",
    body: "SRT, VTT, JSON and TXT export for Premiere Pro, DaVinci Resolve, Final Cut, CapCut and YouTube.",
  },
];

const PLUGIN_APPS = [
  {
    name: "Premiere Pro",
    short: "Pr",
    badge: "bg-[#2A0F3D] text-[#E9A3FF]",
    points: [
      "Each caption as its own animated, transparent clip on a free track: move or delete any of them",
      "Plus an editable caption track you can restyle in Premiere",
      "Sound effects placed on their own audio track",
      "Reads the audio straight from the clips on your sequence",
    ],
  },
  {
    name: "After Effects",
    short: "Ae",
    badge: "bg-[#1B1B4D] text-[#A3A8FF]",
    points: [
      "One native text layer per caption, keyframed and fully editable",
      "All 20 entrance animations and 5 exits as real AE keyframes",
      "Renders the comp audio for you, nothing to export",
      "Added in one undo step",
    ],
  },
];

/** Signed packages are published as GitHub releases by .github/workflows/plugin.yml. */
const PLUGIN_RELEASES =
  (import.meta as any).env?.VITE_PLUGIN_RELEASES_URL || "https://github.com/asifkhan1308/Caption-Generator-Kit/releases";
const PLUGIN_DOWNLOADS = [
  { id: "download-mac", label: "Download for Mac", href: `${PLUGIN_RELEASES}/latest/download/caption-studio-pro-mac.zip` },
  { id: "download-windows", label: "Download for Windows", href: `${PLUGIN_RELEASES}/latest/download/caption-studio-pro-windows.zip` },
];

const PLUGIN_STEPS = [
  { title: "Install", body: "Unzip, then double-click “Install on Mac” or “Install on Windows”. Restart the app. No settings to change." },
  { title: "Transcribe", body: "Window › Extensions › Caption Studio Pro. Pick the language or leave Auto, press Transcribe." },
  { title: "Fix & add", body: "Caption Doctor cleans timing and text automatically. Pick a style and add it to your timeline." },
];

const FREE_FAQ = [
  {
    q: "Is it really free?",
    a: "Yes. Every feature is free for everyone: no sign-up, no watermark, After Effects export included. The site shows a few ads to cover running costs, and you can support the developer directly if it helps you.",
  },
];

const FAQ = [
  {
    q: "Do you upload my video?",
    a: "No. Captions are generated on your own device with an open-source speech model that downloads once and is then cached. Your video and audio stay in your browser.",
  },
  {
    q: "How does the Premiere Pro and After Effects plugin work?",
    a: "Install the free panel, open Window › Extensions › Caption Studio Pro, press Transcribe. Speech recognition runs on your computer, so no account, API key or upload is needed. In After Effects you get one animated text layer per caption. In Premiere Pro you get an animated transparent caption clip on a free track, an editable caption track and optional sound effects. Nothing on your timeline is ever overwritten.",
  },
  {
    q: "Does it need internet or AI credits?",
    a: "No credits and no API key. The plugin comes with the open-source Whisper speech models inside (Balanced and Accurate), so it works offline straight after installing. On the website, the first run downloads the model once (40–250 MB). Fixing captions (timing, overlaps, fillers) uses plain rules, not AI.",
  },
  {
    q: "How does the After Effects export work?",
    a: "You download a .jsx file and run it via File › Scripts › Run Script File. It creates one styled, animated text layer per caption inside your open comp (or a new one). Works in AE CC 2018 and newer.",
  },
  {
    q: "Which languages are supported?",
    a: "Transcription works for all 99 Whisper languages, including Hindi, Tamil, Spanish, Arabic, Japanese and more. Leave it on auto-detect or pick the language. Pro can also translate any spoken language into English captions.",
  },
  {
    q: "Can I cancel anytime?",
    a: "Yes. Cancel from the Stripe receipt email link and you keep Pro until the end of the billing period.",
  },
];

export default function Landing() {
  const config = useAppConfig();
  const cloud = Boolean(config?.cloudTranscription);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const free = config?.plans.free;
  const pro = config?.plans.pro;
  const freeMode = Boolean(config?.freeMode);
  const support = hasSupport(config?.support);
  const [supportOpen, setSupportOpen] = useState(false);
  const faq = freeMode
    ? [...FREE_FAQ, ...FAQ.filter((f) => !/cancel/i.test(f.q))].map((f) =>
        /languages/i.test(f.q) ? { ...f, a: f.a.replace("Pro can also", "You can also") } : f
      )
    : FAQ;

  const buy = async () => {
    setBusy(true);
    setErr(null);
    try {
      await startCheckout();
    } catch (e: any) {
      setErr(e.message);
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-black text-[#F5F5F7] font-sans antialiased">
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#1C1C1E]/75 backdrop-blur-2xl">
        <div className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between">
          <a href="/" className="font-semibold tracking-tight">Caption Studio Pro</a>
          <nav className="flex items-center gap-6 text-xs text-[#86868B]">
            <a href="#features" className="hidden sm:inline hover:text-[#F5F5F7]">Features</a>
            <a href="#pricing" className="hidden sm:inline hover:text-[#F5F5F7]">{freeMode ? "Free" : "Pricing"}</a>
            <a href="#plugin" className="hidden sm:inline hover:text-[#F5F5F7]">Plugin</a>
            <a href="#faq" className="hidden sm:inline hover:text-[#F5F5F7]">FAQ</a>
            <a href="/guides" className="hidden sm:inline hover:text-[#F5F5F7]">Guides</a>
            <a href="/app" className="px-4 py-2 rounded-lg bg-[#0A84FF] hover:bg-[#0071E3] text-white font-medium">
              Open Studio
            </a>
          </nav>
        </div>
      </header>

      <section className="max-w-6xl mx-auto px-6 pt-24 pb-20 text-center">
        <p className="text-xs font-semibold text-[#FFD60A] tracking-wide uppercase">Auto captions · Premiere Pro · After Effects · Web</p>
        <h1 className="mt-4 text-4xl sm:text-6xl font-bold tracking-tight leading-[1.05]">
          Scroll-stopping captions.
          <br />
          <span className="text-[#0A84FF]">In under a minute.</span>
        </h1>
        <p className="mt-6 max-w-2xl mx-auto text-base text-[#86868B] leading-relaxed">
          Turn raw footage into perfectly timed, animated captions in 99 languages. Use it in your browser, or right
          inside Premiere Pro and After Effects with the free plugin. Offline, no API key.
        </p>
        <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-3">
          <a
            href="/app"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#0A84FF] hover:bg-[#0071E3] text-white text-sm font-medium"
          >
            Caption a video free <ArrowRight className="w-4 h-4" />
          </a>
          <a
            href="#plugin"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#1C1C1E] border border-white/[0.08] text-sm font-medium hover:bg-[#2C2C2E]"
          >
            <Download className="w-4 h-4" /> Get the Premiere &amp; AE plugin
          </a>
        </div>
        <p className="mt-4 text-xs text-[#86868B]">
          {freeMode
            ? "No sign-up · No watermark · Free for everyone"
            : `No sign-up needed · ${free?.dailyTranscriptions ?? 3} free videos a day`}
        </p>
      </section>

      <section id="plugin" className="max-w-6xl mx-auto px-6 py-16 scroll-mt-16">
        <p className="text-xs font-semibold text-[#30D158] tracking-wide uppercase text-center">Free plugin</p>
        <h2 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-center">
          Captions inside Premiere Pro and After Effects
        </h2>
        <p className="mt-3 max-w-2xl mx-auto text-center text-sm text-[#86868B] leading-relaxed">
          One panel for both apps. It listens to your timeline, writes the captions on your computer and adds them,
          animated, in one click. No upload, no account, no API key.
        </p>
        <div className="mt-10 grid md:grid-cols-2 gap-4">
          {PLUGIN_APPS.map((a) => (
            <div key={a.name} className="bg-[#1C1C1E] border border-white/[0.08] rounded-2xl p-6">
              <div className="flex items-center gap-3">
                <span className={`w-10 h-10 rounded-lg grid place-items-center font-bold ${a.badge}`}>{a.short}</span>
                <h3 className="text-lg font-semibold">{a.name}</h3>
              </div>
              <ul className="mt-4 space-y-2 text-sm text-[#D1D1D6]">
                {a.points.map((pt) => (
                  <li key={pt} className="flex gap-2">
                    <Check className="w-4 h-4 mt-0.5 shrink-0 text-[#30D158]" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-6 grid md:grid-cols-3 gap-4 text-sm">
          {PLUGIN_STEPS.map((st, i) => (
            <div key={st.title} className="bg-[#1C1C1E]/60 border border-white/[0.06] rounded-xl p-5">
              <p className="text-xs font-mono text-[#0A84FF]">Step {i + 1}</p>
              <p className="mt-1 font-semibold">{st.title}</p>
              <p className="mt-1 text-[#86868B] leading-relaxed">{st.body}</p>
            </div>
          ))}
        </div>
        <div className="mt-8 flex flex-col items-center gap-3">
          <div className="flex flex-col sm:flex-row gap-3">
            {PLUGIN_DOWNLOADS.map((d) => (
              <a
                key={d.id}
                id={d.id}
                href={d.href}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#30D158] hover:bg-[#28b84c] text-black text-sm font-semibold"
              >
                <Download className="w-4 h-4" /> {d.label}
              </a>
            ))}
          </div>
          <p className="text-xs text-[#86868B] text-center">
            Signed by the developer · Needs Premiere Pro or After Effects 2024+ for on-computer transcription ·{" "}
            <a href="/guides/premiere-pro-auto-captions" className="underline hover:text-[#F5F5F7]">Install guide</a> ·{" "}
            <a href="/downloads/caption-studio-pro-plugin.zip" id="download-plugin" download className="underline hover:text-[#F5F5F7]">
              Unsigned build (any OS)
            </a>
          </p>
        </div>
      </section>

      <section id="styles" className="max-w-5xl mx-auto px-6 py-16 scroll-mt-16">
        <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-center mb-10">See the styles move</h2>
        <StyleShowcase />
      </section>

      <section id="features" className="max-w-6xl mx-auto px-6 py-16 scroll-mt-16">
        <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-center">Everything a short-form editor needs</h2>
        <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {FEATURES.map(({ icon: Icon, title, body }) => (
            <div key={title} className="bg-[#1C1C1E] border border-white/[0.08] rounded-2xl p-6">
              <Icon className="w-5 h-5 text-[#0A84FF]" />
              <h3 className="mt-4 text-sm font-semibold">{title}</h3>
              <p className="mt-2 text-xs text-[#86868B] leading-relaxed">{body}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="max-w-4xl mx-auto px-6">
        <AdSlot placement="banner" onSupport={() => setSupportOpen(true)} />
      </div>

      {freeMode ? (
        <section id="pricing" className="max-w-4xl mx-auto px-6 py-16 scroll-mt-16">
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-center">Free for everyone</h2>
          <p className="mt-3 max-w-2xl mx-auto text-center text-sm text-[#86868B] leading-relaxed">
            I kept Caption Studio free: every style, every export, no watermark, no sign-up. To keep the lights on, the
            site shows a few ads, and you can support the developer directly if it helps your work.
          </p>
          <div className={`mt-10 grid grid-cols-1 ${support ? "md:grid-cols-2" : ""} gap-4`}>
            <div className="bg-[#1C1C1E] border border-white/[0.08] rounded-2xl p-7 flex flex-col">
              <h3 className="text-sm font-semibold text-[#30D158]">Everything included</h3>
              <p className="mt-2 text-4xl font-bold">$0</p>
              <ul className="mt-6 space-y-2.5 text-xs flex-1">
                {[
                  "Unlimited caption styles, animations & sound effects",
                  `Clips up to ${Math.round((pro?.maxClipSeconds ?? 900) / 60)} minutes`,
                  "1080p video export with no watermark",
                  "After Effects layers export",
                  "SRT / VTT / JSON / TXT export",
                  "Translation into English",
                ].map((f) => (
                  <li key={f} className="flex gap-2"><Check className="w-3.5 h-3.5 text-[#30D158] shrink-0" />{f}</li>
                ))}
              </ul>
              <a href="/app" className="mt-8 text-center py-3 rounded-xl bg-[#0A84FF] hover:bg-[#0071E3] text-white text-sm font-medium">
                Open the Studio
              </a>
            </div>
            {support && (
              <div className="bg-[#1C1C1E] border border-[#FF375F]/40 rounded-2xl p-7" id="support">
                <SupportCard compact />
              </div>
            )}
          </div>
        </section>
      ) : (
      <section id="pricing" className="max-w-4xl mx-auto px-6 py-16 scroll-mt-16">
        <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-center">Simple pricing</h2>
        <p className="mt-2 text-center text-sm text-[#86868B]">Start free. Upgrade when captions become part of your workflow.</p>
        <div className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-[#1C1C1E] border border-white/[0.08] rounded-2xl p-7 flex flex-col">
            <h3 className="text-sm font-semibold text-[#86868B]">Free</h3>
            <p className="mt-2 text-4xl font-bold">$0</p>
            <ul className="mt-6 space-y-2.5 text-xs flex-1">
              {[
                `${free?.dailyTranscriptions ?? 3} transcriptions per day`,
                `Clips up to ${free?.maxClipSeconds ?? 60} seconds`,
                "All caption styles & animations",
                "SRT / VTT / JSON / TXT export",
                "Video export with watermark",
              ].map((f) => (
                <li key={f} className="flex gap-2"><Check className="w-3.5 h-3.5 text-[#86868B] shrink-0" />{f}</li>
              ))}
            </ul>
            <a href="/app" className="mt-8 text-center py-3 rounded-xl bg-[#2C2C2E] hover:bg-[#3A3A3C] text-sm font-medium">
              Start free
            </a>
          </div>

          <div className="relative bg-[#1C1C1E] border border-[#0A84FF]/60 rounded-2xl p-7 flex flex-col shadow-[0_0_60px_rgba(10,132,255,0.15)]">
            <span className="absolute -top-3 left-7 px-2.5 py-1 rounded-full bg-[#0A84FF] text-[10px] font-semibold uppercase tracking-wide">
              Most popular
            </span>
            <h3 className="text-sm font-semibold text-[#0A84FF]">Pro</h3>
            <p className="mt-2 text-4xl font-bold">{pro?.priceLabel ?? "$12/mo"}</p>
            <ul className="mt-6 space-y-2.5 text-xs flex-1">
              {proFeatureList(pro, cloud).map((f) => (
                <li key={f} className="flex gap-2"><Check className="w-3.5 h-3.5 text-[#30D158] shrink-0" />{f}</li>
              ))}
            </ul>
            {config?.checkoutEnabled ? (
              <button
                type="button"
                onClick={buy}
                disabled={busy}
                className="mt-8 flex items-center justify-center gap-2 py-3 rounded-xl bg-[#0A84FF] hover:bg-[#0071E3] disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />} Get Pro
              </button>
            ) : (
              <a href="/app" className="mt-8 text-center py-3 rounded-xl bg-[#0A84FF] hover:bg-[#0071E3] text-white text-sm font-medium">
                Enter license key in the Studio
              </a>
            )}
            {err && <p className="mt-3 text-xs text-[#FF453A]">{err}</p>}
          </div>
        </div>
      </section>
      )}

      <section id="faq" className="max-w-3xl mx-auto px-6 py-16 scroll-mt-16">
        <h2 className="text-2xl font-semibold tracking-tight text-center">Questions</h2>
        <div className="mt-8 divide-y divide-white/[0.08] border-y border-white/[0.08]">
          {faq.map(({ q, a }) => (
            <details key={q} className="group py-4">
              <summary className="cursor-pointer text-sm font-medium list-none flex justify-between items-center">
                {q}
                <span className="text-[#86868B] group-open:rotate-45 transition-transform text-lg leading-none">+</span>
              </summary>
              <p className="mt-3 text-xs text-[#86868B] leading-relaxed">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <footer className="border-t border-white/[0.06] py-8 text-center text-xs text-[#86868B]">
        © {new Date().getFullYear()} Caption Studio Pro
        {" · "}
        <a href="/guides" className="hover:text-[#F5F5F7]">Guides</a>
        {" · "}
        <a href="/about" className="hover:text-[#F5F5F7]">About</a>
        {" · "}
        <a href="/privacy" className="hover:text-[#F5F5F7]">Privacy</a>
        {" · "}
        <a href="/contact" className="hover:text-[#F5F5F7]">Contact</a>
        {freeMode && support && (
          <>
            {" · "}
            <button type="button" onClick={() => setSupportOpen(true)} className="text-[#FF375F] hover:underline cursor-pointer">
              Support the developer
            </button>
          </>
        )}
      </footer>
      <SupportModal open={supportOpen} onClose={() => setSupportOpen(false)} />
    </div>
  );
}
