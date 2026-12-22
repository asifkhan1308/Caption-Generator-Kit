/**
 * Ads and "support the developer" settings, read from the environment so the
 * site owner can change them without touching code.
 */
import fs from "node:fs";
import path from "node:path";

const clean = (v: string | undefined, max = 300) => (v || "").trim().slice(0, max);
const httpUrl = (v: string | undefined) => {
  const s = clean(v, 1000);
  return /^https?:\/\//i.test(s) ? s : "";
};

export interface AdsConfig {
  /** Google AdSense publisher id, e.g. ca-pub-1234567890123456 */
  adsenseClient: string;
  /** AdSense ad-unit slot ids per placement (empty = auto ad unit) */
  slots: { banner: string; sidebar: string; export: string };
  /** A direct sponsor: image + link, shown when AdSense isn't set up */
  sponsor: { image: string; link: string; label: string } | null;
}

export interface SupportConfig {
  /** URL of the QR image to scan (served from the site), or "" */
  qrUrl: string;
  upiId: string;
  link: string;
  linkLabel: string;
  /** Ways to pay from outside India (PayPal, Ko-fi, Buy Me a Coffee, your own link) */
  links: { label: string; url: string }[];
  name: string;
  message: string;
}

/** Accepts a full URL, "paypal.me/you" style, or a bare username for a known service. */
function serviceUrl(v: string | undefined, host: string): string {
  const s = clean(v, 200);
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  if (s.toLowerCase().startsWith(host)) return "https://" + s;
  return /^[\w.-]{1,60}$/.test(s) ? `https://${host}/${s.replace(/^@/, "")}` : "";
}

/** International payment links, in the order shown. */
export function supportLinks(): { label: string; url: string }[] {
  const links = [
    { label: "PayPal", url: serviceUrl(process.env.SUPPORT_PAYPAL, "paypal.me") },
    { label: "Ko-fi", url: serviceUrl(process.env.SUPPORT_KOFI, "ko-fi.com") },
    { label: "Buy me a coffee", url: serviceUrl(process.env.SUPPORT_BMC, "buymeacoffee.com") },
    {
      label: clean(process.env.SUPPORT_LINK_LABEL, 40) || "Support on the web",
      url: httpUrl(process.env.SUPPORT_LINK_URL),
    },
  ];
  return links.filter((l) => l.url);
}

/** The developer's AdSense publisher id; ADSENSE_CLIENT overrides it ("" turns ads off). */
const DEFAULT_ADSENSE_CLIENT = "ca-pub-1961648443244773";

export function adsConfig(): AdsConfig {
  const client = clean(process.env.ADSENSE_CLIENT ?? DEFAULT_ADSENSE_CLIENT, 40);
  const image = httpUrl(process.env.SPONSOR_IMAGE_URL);
  const link = httpUrl(process.env.SPONSOR_LINK_URL);
  return {
    adsenseClient: /^ca-pub-\d{10,20}$/.test(client) ? client : "",
    slots: {
      banner: clean(process.env.ADSENSE_SLOT_BANNER, 20).replace(/\D/g, ""),
      sidebar: clean(process.env.ADSENSE_SLOT_SIDEBAR, 20).replace(/\D/g, ""),
      export: clean(process.env.ADSENSE_SLOT_EXPORT, 20).replace(/\D/g, ""),
    },
    sponsor: image && link ? { image, link, label: clean(process.env.SPONSOR_LABEL, 80) || "Sponsor" } : null,
  };
}

/** The developer's own details; override with SUPPORT_UPI_ID / SUPPORT_NAME (set to "" to hide). */
const DEFAULT_UPI_ID = "aafatkhan666-1@okicici";
const DEFAULT_NAME = "Asif Khan";

const QR_NAMES = ["support-qr.png", "support-qr.jpg", "support-qr.jpeg", "support-qr.webp", "support-qr.svg"];

/** Finds the QR image: SUPPORT_QR_URL, or a support-qr.* file in public/ (or dist/). */
export function supportConfig(roots: string[]): SupportConfig {
  let qrUrl = httpUrl(process.env.SUPPORT_QR_URL);
  if (!qrUrl) {
    outer: for (const root of roots) {
      for (const name of QR_NAMES) {
        if (fs.existsSync(path.join(root, name))) {
          qrUrl = "/" + name;
          break outer;
        }
      }
    }
  }
  return {
    qrUrl,
    upiId: clean(process.env.SUPPORT_UPI_ID ?? DEFAULT_UPI_ID, 80),
    link: httpUrl(process.env.SUPPORT_LINK_URL),
    linkLabel: clean(process.env.SUPPORT_LINK_LABEL, 40) || "Support on the web",
    links: supportLinks(),
    name: clean(process.env.SUPPORT_NAME ?? DEFAULT_NAME, 60),
    message:
      clean(process.env.SUPPORT_MESSAGE, 600) ||
      "I've kept Caption Studio free for everyone, with no paywall and no watermark. Running the servers and building new features still costs money, so the site shows a few ads. If it saved you time, please consider supporting the developer. Every contribution keeps it free.",
  };
}

/** ads.txt line Google requires for AdSense, or null when not configured. */
export function adsTxt(): string | null {
  const c = adsConfig().adsenseClient;
  return c ? `google.com, ${c.replace(/^ca-/, "")}, DIRECT, f08c47fec0942fa0\n` : null;
}

/**
 * Tags AdSense looks for in the page <head> when it verifies the site:
 * the account meta tag and the AdSense script.
 */
export function adsenseHeadTags(): string {
  const c = adsConfig().adsenseClient;
  if (!c) return "";
  return (
    `<meta name="google-adsense-account" content="${c}">\n` +
    `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${c}" crossorigin="anonymous"></script>\n`
  );
}
