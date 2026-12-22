import { useState } from "react";
import { Copy, Check, Heart, X, ExternalLink } from "lucide-react";
import { hasSupport, useAppConfig } from "../lib/account";

/** "Support the developer" card: the owner's QR code, UPI id and/or link. */
export function SupportCard({ compact = false }: { compact?: boolean }) {
  const config = useAppConfig();
  const s = config?.support;
  const [copied, setCopied] = useState(false);
  if (!hasSupport(s)) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(s.upiId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard blocked: the id is still visible to copy by hand
    }
  };

  return (
    <div className="text-center" id="support-card">
      <div className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-[#FF375F]/15">
        <Heart className="w-5 h-5 text-[#FF375F]" fill="currentColor" />
      </div>
      <h3 className={`mt-3 font-semibold tracking-tight ${compact ? "text-base" : "text-xl"}`}>
        Support the developer{s.name ? ` · ${s.name}` : ""}
      </h3>
      <p className="mt-2 text-xs text-[#86868B] leading-relaxed max-w-sm mx-auto">{s.message}</p>
      {s.qrUrl && (
        <div className="mt-5 inline-block p-3 bg-white rounded-2xl">
          <img
            src={s.qrUrl}
            alt="Scan to support the developer"
            className={compact ? "w-40 h-40" : "w-52 h-52"}
            style={{ objectFit: "contain" }}
            id="support-qr"
          />
        </div>
      )}
      {s.qrUrl && <p className="mt-2 text-[11px] text-[#86868B]">In India: scan with any UPI app</p>}
      {s.upiId && (
        <button
          type="button"
          onClick={copy}
          className="mt-3 inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#2C2C2E] hover:bg-[#3A3A3C] text-xs font-mono cursor-pointer"
          id="support-upi"
        >
          {s.upiId}
          {copied ? <Check className="w-3.5 h-3.5 text-[#30D158]" /> : <Copy className="w-3.5 h-3.5 text-[#86868B]" />}
        </button>
      )}
      {s.upiId && (
        <div className="mt-3 sm:hidden">
          <a
            href={`upi://pay?pa=${encodeURIComponent(s.upiId)}${s.name ? `&pn=${encodeURIComponent(s.name)}` : ""}&cu=INR`}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#30D158] hover:bg-[#28B84C] text-black text-sm font-semibold"
            id="support-upi-pay"
          >
            Pay with UPI app
          </a>
        </div>
      )}
      {(s.links?.length ? s.links : s.link ? [{ label: s.linkLabel, url: s.link }] : []).length > 0 && (
        <div className="mt-5" id="support-links">
          {(s.qrUrl || s.upiId) && <p className="text-[11px] text-[#86868B]">Outside India? Pay by card:</p>}
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            {(s.links?.length ? s.links : [{ label: s.linkLabel, url: s.link }]).map((l) => (
              <a
                key={l.url}
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FF375F] hover:bg-[#E0304F] text-white text-sm font-medium"
              >
                {l.label} <ExternalLink className="w-3.5 h-3.5" />
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function SupportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Support the developer"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md bg-[#1C1C1E] border border-white/[0.08] rounded-2xl p-7 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-3 right-3 p-2 rounded-lg text-[#86868B] hover:text-[#F5F5F7] hover:bg-white/5 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
        <SupportCard />
        <p className="mt-6 text-[11px] text-[#636366] text-center">Thank you, it really helps. ❤</p>
      </div>
    </div>
  );
}
