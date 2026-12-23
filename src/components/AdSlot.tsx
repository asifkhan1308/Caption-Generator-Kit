import { useEffect, useRef, useState } from "react";
import { Heart } from "lucide-react";
import { hasSupport, useAppConfig } from "../lib/account";

type Placement = "banner" | "sidebar" | "export";

let adsenseLoaded = false;
function loadAdsense(client: string) {
  if (adsenseLoaded) return;
  adsenseLoaded = true;
  // The server already puts the script in <head> for AdSense verification.
  if (document.querySelector('script[src*="pagead2.googlesyndication.com"]')) return;
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
  s.crossOrigin = "anonymous";
  document.head.appendChild(s);
}

/**
 * One ad placement. Shows, in order of preference:
 *  1. a Google AdSense unit (ADSENSE_CLIENT [+ ADSENSE_SLOT_*])
 *  2. a direct sponsor banner (SPONSOR_IMAGE_URL + SPONSOR_LINK_URL)
 *  3. a small "support the developer" card (when support is configured)
 * and nothing at all when none of those are set up.
 */
export default function AdSlot({
  placement,
  onSupport,
  className = "",
}: {
  placement: Placement;
  onSupport?: () => void;
  className?: string;
}) {
  const config = useAppConfig();
  const insRef = useRef<HTMLModElement | null>(null);
  const ads = config?.ads;
  const client = ads?.adsenseClient || "";
  // Blocked, not yet approved or no ad to show: fall back instead of an empty box.
  const [unfilled, setUnfilled] = useState(false);

  useEffect(() => {
    if (!client || !insRef.current || insRef.current.dataset.adsbygoogleStatus) return;
    loadAdsense(client);
    try {
      ((window as any).adsbygoogle = (window as any).adsbygoogle || []).push({});
    } catch {
      // ad blockers: handled by the check below
    }
    const ins = insRef.current;
    const timer = window.setTimeout(() => {
      const filled = ins.dataset.adStatus === "filled" || !!ins.querySelector("iframe");
      if (!filled) setUnfilled(true);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [client]);

  if (!config) return null;

  const frame = `w-full self-stretch rounded-xl border border-white/[0.06] bg-[#1C1C1E]/60 overflow-hidden ${className}`;
  const label = (
    <span className="block px-3 pt-2 text-[10px] uppercase tracking-wider text-[#636366]">Advertisement</span>
  );

  if (client && !unfilled) {
    const slot = ads!.slots[placement];
    return (
      <div className={frame} data-ad-placement={placement}>
        {label}
        <ins
          ref={insRef}
          className="adsbygoogle block"
          style={{ display: "block", minHeight: placement === "sidebar" ? 250 : 90 }}
          data-ad-client={client}
          {...(slot ? { "data-ad-slot": slot } : {})}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      </div>
    );
  }

  if (ads?.sponsor) {
    return (
      <div className={frame} data-ad-placement={placement}>
        {label}
        <a href={ads.sponsor.link} target="_blank" rel="sponsored noopener noreferrer" className="block p-2">
          <img src={ads.sponsor.image} alt={ads.sponsor.label} className="w-full h-auto rounded-lg" loading="lazy" />
        </a>
      </div>
    );
  }

  if (hasSupport(config.support) && onSupport) {
    return (
      <button
        type="button"
        onClick={onSupport}
        data-ad-placement={placement}
        className={`${frame} flex items-center gap-3 p-3 text-left hover:bg-[#2C2C2E] transition cursor-pointer`}
      >
        <Heart className="w-5 h-5 text-[#FF375F] shrink-0" fill="currentColor" />
        <span className="text-xs text-[#86868B] leading-relaxed">
          <span className="text-[#F5F5F7] font-medium">This tool is free.</span> If it helped you, support the developer to
          keep it that way.
        </span>
      </button>
    );
  }
  return null;
}
