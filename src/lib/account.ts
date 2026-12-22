import { useCallback, useEffect, useState } from "react";

export interface PlanLimits {
  id: "free" | "pro";
  name: string;
  priceLabel: string;
  maxClipSeconds: number;
  dailyTranscriptions: number;
  monthlyMinutes: number;
  translation: boolean;
  watermark: boolean;
  afterEffectsExport: boolean;
  customPrompt: boolean;
  everythingFree?: boolean;
}

export interface Usage {
  period: "day" | "month";
  used: number;
  limit: number;
  unit: "transcriptions" | "minutes";
}

export interface AccountState {
  plan: PlanLimits;
  usage: Usage;
  license: { key: string; email: string | null; status: string } | null;
  licenseError: string | null;
}

export interface AppConfig {
  plans: { free: PlanLimits; pro: PlanLimits };
  checkoutEnabled: boolean;
  /** true when the server has a Gemini key configured */
  cloudTranscription: boolean;
  /** No paywall: every feature is free, funded by ads and support */
  freeMode?: boolean;
  ads?: AdsConfig;
  support?: SupportConfig;
}

export interface AdsConfig {
  adsenseClient: string;
  slots: { banner: string; sidebar: string; export: string };
  sponsor: { image: string; link: string; label: string } | null;
}

export interface SupportConfig {
  qrUrl: string;
  upiId: string;
  link: string;
  linkLabel: string;
  links?: { label: string; url: string }[];
  name: string;
  message: string;
}

/** True when the support card has something to show (QR, UPI or link). */
export function hasSupport(s?: SupportConfig | null): s is SupportConfig {
  return !!s && !!(s.qrUrl || s.upiId || s.link || s.links?.length);
}

const LICENSE_KEY = "csp.licenseKey";
const CLIENT_ID = "csp.clientId";

export function getClientId(): string {
  let id = localStorage.getItem(CLIENT_ID);
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem(CLIENT_ID, id);
  }
  return id;
}

export function getStoredLicense(): string | null {
  return localStorage.getItem(LICENSE_KEY);
}

export function storeLicense(key: string | null) {
  if (key) localStorage.setItem(LICENSE_KEY, key.trim().toUpperCase());
  else localStorage.removeItem(LICENSE_KEY);
  window.dispatchEvent(new Event("csp:license-changed"));
}

export function authHeaders(): Record<string, string> {
  const h: Record<string, string> = { "X-Client-Id": getClientId() };
  const key = getStoredLicense();
  if (key) h["X-License-Key"] = key;
  return h;
}

let configPromise: Promise<AppConfig | null> | null = null;

/** /api/config, fetched once per page and shared by every component. */
export function useAppConfig() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  useEffect(() => {
    configPromise ||= fetch("/api/config")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    let alive = true;
    configPromise.then((c) => alive && setConfig(c));
    return () => {
      alive = false;
    };
  }, []);
  return config;
}

export function useAccount() {
  const [account, setAccount] = useState<AccountState | null>(null);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/me", { headers: authHeaders() });
      if (r.ok) setAccount(await r.json());
    } catch {
      /* offline: keep last state */
    }
  }, []);

  useEffect(() => {
    refresh();
    const onChange = () => refresh();
    window.addEventListener("csp:license-changed", onChange);
    return () => window.removeEventListener("csp:license-changed", onChange);
  }, [refresh]);

  return { account, refresh, isPro: account?.plan.id === "pro" };
}

export async function startCheckout(): Promise<void> {
  const r = await fetch("/api/billing/checkout", { method: "POST" });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.url) throw new Error(data.error || "Could not start checkout.");
  window.location.href = data.url;
}
