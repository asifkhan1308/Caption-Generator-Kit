import React, { useEffect, useRef, useState } from "react";
import { drawCaption, REFERENCE_HEIGHT } from "../../shared/renderCaption";
import { DEFAULT_PRESETS } from "../constants/presets";

/** A short spoken line, timed like a real transcript. */
const LINE = [
  { text: "Stop scrolling", start: 0, end: 0.9 },
  { text: "this changes", start: 0.9, end: 1.7 },
  { text: "how you edit", start: 1.7, end: 2.6 },
  { text: "captions forever", start: 2.6, end: 3.8 },
];
const LOOP = 4.4;
const SHOWN = [
  "impact-studio",
  "bold-yellow",
  "hype-shake",
  "neon-night",
  "podcast-pill",
  "red-alert",
  "white-box",
  "fire-hype",
  "karaoke-blue",
  "calm-quote",
];

/** Live preview of caption presets, drawn by the same renderer as the editor and the plugin. */
export default function StyleShowcase() {
  const presets = SHOWN.map((id) => DEFAULT_PRESETS.find((p) => p.id === id)).filter(Boolean) as typeof DEFAULT_PRESETS;
  const [active, setActive] = useState(presets[0]?.id);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const style = presets.find((p) => p.id === active) || presets[0];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !style) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const t0 = performance.now();
    const frame = (now: number) => {
      const t = reduce ? 1.2 : ((now - t0) / 1000) % LOOP;
      const w = canvas.width;
      const h = canvas.height;
      // stand-in footage: a slow colour drift
      const g = ctx.createLinearGradient(0, 0, w, h);
      const hue = reduce ? 250 : 230 + 40 * Math.sin((now - t0) / 2500);
      g.addColorStop(0, `hsl(${hue}, 45%, 22%)`);
      g.addColorStop(1, `hsl(${hue + 60}, 50%, 12%)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      const cap = LINE.find((c) => t >= c.start && t < c.end);
      if (cap) drawCaption(ctx, cap, t, style, w, h, h / REFERENCE_HEIGHT);
      if (!reduce) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [style]);

  if (!style) return null;
  return (
    <div className="flex flex-col md:flex-row items-center gap-8" id="style-showcase">
      <canvas
        ref={canvasRef}
        width={360}
        height={640}
        className="w-[220px] h-[391px] rounded-2xl border border-white/[0.08] shadow-2xl shrink-0"
        aria-label={`Animated caption preview in the ${style.name} style`}
      />
      <div className="flex-1">
        <p className="text-sm text-[#86868B] mb-3">Tap a style. This is the real renderer the editor and the plugin use.</p>
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setActive(p.id)}
              aria-pressed={p.id === active}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                p.id === active
                  ? "bg-[#0A84FF] border-[#0A84FF] text-white"
                  : "bg-[#1C1C1E] border-white/[0.08] text-[#D1D1D6] hover:bg-[#2C2C2E]"
              }`}
            >
              {p.name}
            </button>
          ))}
        </div>
        <p className="mt-4 text-xs text-[#86868B]">
          {DEFAULT_PRESETS.length} presets · 20 entrance animations · 5 exits · sound effects · fully editable
        </p>
      </div>
    </div>
  );
}
