/**
 * Generates an Adobe After Effects ExtendScript (.jsx) that rebuilds the
 * captions as native, fully editable text layers — timed, styled and animated.
 *
 * Usage in AE:  File > Scripts > Run Script File...  (select the .jsx)
 *  - If a composition is open/selected, captions are added to it.
 *  - Otherwise a new composition is created with the exported dimensions.
 *
 * NOTE: ExtendScript is ES3. The runtime portion below deliberately avoids
 * let/const, arrow functions, template literals, Array.prototype.map, etc.
 */
import type { CaptionItem, PresetStyle } from "../src/types";
import { SFX_TYPES, encodeWav, synthesizeSfx, toBase64, type SfxType } from "./sfx";
import { wordTimes } from "./karaoke";
import { captionEmoji, hasTriggerWord, keywordIndexes } from "./keywords";

/** SFX are embedded at 22.05 kHz: plenty for short effects, half the size. */
const SFX_RATE = 22050;

export interface AEExportInput {
  captions: CaptionItem[];
  style: PresetStyle;
  width: number;
  height: number;
  fps: number;
  duration: number;
  projectName?: string;
  /**
   * Plugin mode: no alert dialogs; the script's completion value is
   * "ok:<count>" or "error:<message>" for the panel to display.
   */
  silent?: boolean;
}

type RGB = [number, number, number];

export function parseColor(input: string | undefined): { rgb: RGB; alpha: number } | null {
  if (!input) return null;
  const c = input.trim().toLowerCase();
  if (c === "transparent" || c === "none") return null;
  let m = c.match(/^#([0-9a-f]{3})$/);
  if (m) {
    const [r, g, b] = m[1].split("").map((h) => parseInt(h + h, 16) / 255);
    return { rgb: [r, g, b], alpha: 1 };
  }
  m = c.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/);
  if (m) {
    const r = parseInt(m[1].slice(0, 2), 16) / 255;
    const g = parseInt(m[1].slice(2, 4), 16) / 255;
    const b = parseInt(m[1].slice(4, 6), 16) / 255;
    const a = m[2] ? parseInt(m[2], 16) / 255 : 1;
    return { rgb: [r, g, b], alpha: a };
  }
  m = c.match(/^rgba?\(([^)]+)\)$/);
  if (m) {
    const p = m[1].split(",").map((s) => parseFloat(s));
    if (p.length >= 3 && p.slice(0, 3).every(Number.isFinite)) {
      return {
        rgb: [p[0] / 255, p[1] / 255, p[2] / 255],
        alpha: Number.isFinite(p[3]) ? p[3] : 1,
      };
    }
  }
  return null;
}

/** Map CSS font stacks to the PostScript names After Effects expects. */
const FONT_MAP: Record<string, { regular: string; bold: string; italic?: string; boldItalic?: string }> = {
  impact: { regular: "Impact", bold: "Impact" },
  "arial black": { regular: "Arial-Black", bold: "Arial-Black" },
  arial: { regular: "ArialMT", bold: "Arial-BoldMT", italic: "Arial-ItalicMT", boldItalic: "Arial-BoldItalicMT" },
  montserrat: { regular: "Montserrat-Regular", bold: "Montserrat-Bold", italic: "Montserrat-Italic", boldItalic: "Montserrat-BoldItalic" },
  "plus jakarta sans": { regular: "PlusJakartaSans-Regular", bold: "PlusJakartaSans-Bold", italic: "PlusJakartaSans-Italic", boldItalic: "PlusJakartaSans-BoldItalic" },
  "trebuchet ms": { regular: "TrebuchetMS", bold: "TrebuchetMS-Bold", italic: "TrebuchetMS-Italic", boldItalic: "Trebuchet-BoldItalic" },
  georgia: { regular: "Georgia", bold: "Georgia-Bold", italic: "Georgia-Italic", boldItalic: "Georgia-BoldItalic" },
  "times new roman": { regular: "TimesNewRomanPSMT", bold: "TimesNewRomanPS-BoldMT", italic: "TimesNewRomanPS-ItalicMT", boldItalic: "TimesNewRomanPS-BoldItalicMT" },
  verdana: { regular: "Verdana", bold: "Verdana-Bold", italic: "Verdana-Italic", boldItalic: "Verdana-BoldItalic" },
  "jetbrains mono": { regular: "JetBrainsMono-Regular", bold: "JetBrainsMono-Bold", italic: "JetBrainsMono-Italic", boldItalic: "JetBrainsMono-BoldItalic" },
  "courier new": { regular: "CourierNewPSMT", bold: "CourierNewPS-BoldMT", italic: "CourierNewPS-ItalicMT", boldItalic: "CourierNewPS-BoldItalicMT" },
};

export function resolveFonts(fontFamily: string, bold: boolean, italic: boolean): string[] {
  const families = fontFamily
    .split(",")
    .map((f) => f.trim().replace(/^["']|["']$/g, "").toLowerCase())
    .filter(Boolean);
  const out: string[] = [];
  for (const fam of families) {
    const f = FONT_MAP[fam];
    if (!f) continue;
    const pick =
      bold && italic ? f.boldItalic || f.bold : bold ? f.bold : italic ? f.italic || f.regular : f.regular;
    if (!out.includes(pick)) out.push(pick);
  }
  out.push("ArialMT"); // universal fallback
  return out;
}

export function applyTextCase(text: string, textCase: PresetStyle["textCase"]) {
  if (textCase === "uppercase") return text.toUpperCase();
  if (textCase === "lowercase") return text.toLowerCase();
  if (textCase === "capitalize") return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
  return text;
}

/** True when the caption has a word from the trigger list (used for keyword-only sound effects). */
export function isHighlighted(text: string, triggerWords: string) {
  return hasTriggerWord(text, triggerWords);
}

/** JSON is a valid ES3 literal except for U+2028/2029 line separators. */
function toES3Literal(value: unknown) {
  return JSON.stringify(value).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

export function generateAfterEffectsScript(input: AEExportInput): string {
  // The style arrives from the client: fill gaps so a partial object can't crash generation.
  const style: PresetStyle = {
    ...input.style,
    name: String(input.style?.name ?? "Custom"),
    fontFamily: String(input.style?.fontFamily || "Arial"),
    fontSize: Number(input.style?.fontSize) || 7,
    yOffset: Number.isFinite(Number(input.style?.yOffset)) ? Number(input.style.yOffset) : 75,
    highlightTriggerWords: String(input.style?.highlightTriggerWords || ""),
  };
  const fill = parseColor(style.textColor) || { rgb: [1, 1, 1] as RGB, alpha: 1 };
  const highlight = parseColor(style.highlightColor) || fill;
  const stroke = parseColor(style.outlineColor);
  const bg = parseColor(style.backgroundColor);
  const shadow = parseColor(style.shadowColor);

  const karaoke = style.activeWordMode === "color" || style.activeWordMode === "box";
  const activeColor = parseColor(style.activeWordColor || "") || highlight;
  const captions = input.captions
    .filter((c) => c.text.trim() && c.end > c.start)
    .map((c) => ({
      // AE uses \r for line breaks inside text layers
      t: applyTextCase(c.text.trim(), style.textCase).replace(/\r\n|[\n\u2028\u2029]/g, "\r"),
      // Layer label: single line, no characters that need escaping inside
      // the expression strings that reference the layer by name.
      n: applyTextCase(c.text.trim(), style.textCase)
        .replace(/[\r\n\u2028\u2029"\\]+/g, " ")
        .replace(/\s+/g, " ")
        .slice(0, 24),
      s: Math.max(0, Math.round(c.start * 1000) / 1000),
      e: Math.round(c.end * 1000) / 1000,
      h: isHighlighted(c.text, style.highlightTriggerWords) ? 1 : 0,
      // keyword words to colour, and the emoji shown above the caption
      k: [...keywordIndexes(c.text, style)].sort((a, b) => a - b),
      ...(style.autoEmoji && captionEmoji(c.text) ? { em: captionEmoji(c.text) } : {}),
      // karaoke: when each word starts, for the word highlight
      ...(karaoke ? { w: wordTimes(c).map((w) => Math.round(w.start * 1000) / 1000) } : {}),
    }));

  // Style comes from the client: only known effect names reach file paths.
  const sfx = SFX_TYPES.includes(style.sfxType as SfxType) ? (style.sfxType as SfxType) : null;
  const cfg = {
    compName: (input.projectName || "Captions").slice(0, 60),
    width: Math.max(16, Math.round(input.width)),
    height: Math.max(16, Math.round(input.height)),
    fps: input.fps > 0 ? input.fps : 30,
    duration: Math.max(1, input.duration, ...captions.map((c) => c.e)),
    fonts: resolveFonts(style.fontFamily, style.isBold, style.isItalic),
    fontSizePct: style.fontSize,
    fill: fill.rgb,
    highlight: highlight.rgb,
    karaoke: karaoke ? style.activeWordMode : "",
    activeColor: activeColor.rgb,
    stroke: stroke && style.outlineWidth > 0 ? stroke.rgb : null,
    strokeFactor: style.outlineWidth,
    bg: bg && style.backgroundOpacity > 0 ? bg.rgb : null,
    bgOpacity: Math.round(style.backgroundOpacity * (bg?.alpha ?? 1) * 100),
    bgPadX: style.backgroundPaddingX,
    bgPadY: style.backgroundPaddingY,
    bgRadius: style.backgroundCornerRadius,
    shadow: shadow && (style.shadowBlur > 0 || style.shadowOffsetX || style.shadowOffsetY) ? shadow.rgb : null,
    shadowOpacity: Math.round((shadow?.alpha ?? 1) * 100),
    shadowBlur: style.shadowBlur,
    shadowX: style.shadowOffsetX,
    shadowY: style.shadowOffsetY,
    tracking: Math.round((style.letterSpacing || 0) * 20),
    align: style.textAlignment || "center",
    xOffsetPct: style.xOffset || 0,
    yPct: style.yOffset,
    rotation: style.rotation || 0,
    opacity: Math.round((style.textOpacity ?? 1) * 100),
    anim: style.animationType || "none",
    animDur: Math.max(0.05, style.animationDuration || 0.2),
    exit: !!style.exitTransition,
    exitType: style.exitType || "shrink",
    sfx,
    sfxFile: `caption-studio-${sfx}.wav`,
    sfxDb: Math.round(20 * Math.log10(Math.max(0.004, Math.min(1, Number(style.sfxVolume ?? 0.6) || 0.6))) * 10) / 10,
    sfxKeywordsOnly: style.sfxMode === "keywords",
    silent: !!input.silent,
  };
  const sfxWav = cfg.sfx ? toBase64(encodeWav(synthesizeSfx(cfg.sfx, SFX_RATE), SFX_RATE)) : "";

  return `/*
 * Caption Studio Pro — After Effects caption import
 * Generated ${new Date().toISOString()}
 * ${captions.length} caption layers · style: ${style.name.replace(/\*\/|[\r\n\u2028\u2029]/g, " ")}
 *
 * HOW TO USE
 *   1. Open your project in After Effects (CC 2018 or newer).
 *   2. (Optional) Open the composition that contains your video.
 *   3. File > Scripts > Run Script File... and choose this file.
 *
 * Every caption becomes a native text layer you can restyle, retime and
 * animate. Missing fonts fall back to Arial.
 */
(function () {
  var CFG = ${toES3Literal(cfg)};
  var CAPS = ${toES3Literal(captions)};
  var SFX_WAV = "${sfxWav}";

  if (typeof app === "undefined" || !app.project) {
    if (!CFG.silent) alert("Please run this script from Adobe After Effects (File > Scripts > Run Script File).");
    return "error:Not running inside After Effects.";
  }

  app.beginUndoGroup("Caption Studio Pro — Import Captions");
  try {
    var comp = app.project.activeItem;
    if (!(comp && comp instanceof CompItem)) {
      comp = app.project.items.addComp(CFG.compName, CFG.width, CFG.height, 1, CFG.duration, CFG.fps);
      comp.openInViewer();
    } else if (comp.duration < CFG.duration) {
      comp.duration = CFG.duration;
    }

    var W = comp.width, H = comp.height;
    var px = H / 640; // preview-pixel -> comp-pixel scale for shadows/offsets
    var fontPx = Math.max(8, H * CFG.fontSizePct / 100);
    var baseX = CFG.align === "left" ? W * 0.1 : (CFG.align === "right" ? W * 0.9 : W / 2);
    baseX += W * CFG.xOffsetPct / 100;
    var baseY = H * CFG.yPct / 100;
    var justify = CFG.align === "left" ? ParagraphJustification.LEFT_JUSTIFY
      : (CFG.align === "right" ? ParagraphJustification.RIGHT_JUSTIFY : ParagraphJustification.CENTER_JUSTIFY);

    function hold(prop) {
      try {
        for (var k = 1; k <= prop.numKeys; k++) prop.setInterpolationTypeAtKey(k, KeyframeInterpolationType.HOLD);
      } catch (e) {}
    }

    function ease(prop) {
      try {
        for (var k = 1; k <= prop.numKeys; k++) {
          var dims = 1;
          if (prop.propertyValueType === PropertyValueType.TwoD) dims = 2;
          if (prop.propertyValueType === PropertyValueType.ThreeD) dims = 3;
          var arr = [];
          for (var d = 0; d < dims; d++) arr.push(new KeyframeEase(0, 66));
          prop.setTemporalEaseAtKey(k, arr, arr);
        }
      } catch (e) {}
    }

    function setFont(doc) {
      for (var i = 0; i < CFG.fonts.length; i++) {
        try { doc.font = CFG.fonts[i]; return; } catch (e) {}
      }
    }

    function pad(n) { n = String(n); while (n.length < 3) n = "0" + n; return n; }

    function b64decode(str) {
      var A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
      var map = {}, i;
      for (i = 0; i < 64; i++) map[A.charAt(i)] = i;
      var parts = [], chunk = [], buf = 0, bits = 0;
      for (i = 0; i < str.length; i++) {
        var v = map[str.charAt(i)];
        if (v === undefined) continue;
        buf = ((buf << 6) | v) & 0xFFFFFF;
        bits += 6;
        if (bits >= 8) {
          bits -= 8;
          chunk.push(String.fromCharCode((buf >> bits) & 255));
          if (chunk.length >= 2048) { parts.push(chunk.join("")); chunk = []; }
        }
      }
      parts.push(chunk.join(""));
      return parts.join("");
    }

    // Sound effects: write the embedded WAV next to the project (or in
    // Documents), import it once, then drop it under each caption.
    var note = "";
    function sfxFootage() {
      for (var k = 1; k <= app.project.numItems; k++) {
        var it = app.project.item(k);
        if (it && it.name === CFG.sfxFile && it.hasAudio) return it;
      }
      var base = app.project.file ? app.project.file.parent : Folder.myDocuments;
      var dir = new Folder(base.fsName + "/Caption Studio SFX");
      if (!dir.exists) dir.create();
      var f = new File(dir.fsName + "/" + CFG.sfxFile);
      if (!f.exists) {
        f.encoding = "BINARY";
        if (!f.open("w")) throw new Error("cannot write " + f.fsName);
        f.write(b64decode(SFX_WAV));
        f.close();
      }
      return app.project.importFile(new ImportOptions(f));
    }
    if (CFG.sfx) {
      try {
        var sfxItem = sfxFootage();
        var sfxCount = 0;
        for (var si = CAPS.length - 1; si >= 0; si--) {
          if (CFG.sfxKeywordsOnly && !CAPS[si].h) continue;
          var al = comp.layers.add(sfxItem);
          al.name = "SFX " + pad(si + 1) + " \u00B7 " + CFG.sfx;
          al.startTime = CAPS[si].s;
          try { al.property("ADBE Audio Group").property("ADBE Audio Levels").setValue([CFG.sfxDb, CFG.sfxDb]); } catch (e) {}
          sfxCount++;
        }
        note = sfxCount + " sound effects added";
      } catch (e) {
        note = "sound effects skipped (" + e.toString() + "). Enable Preferences > Scripting & Expressions > Allow Scripts to Write Files and Access Network, then run again";
      }
    }

    for (var i = CAPS.length - 1; i >= 0; i--) {
      var c = CAPS[i];
      var name = "CAP " + pad(i + 1) + " \\u00B7 " + c.n;
      var layer = comp.layers.addText(c.t);
      layer.name = name;

      var srcProp = layer.property("ADBE Text Properties").property("ADBE Text Document");
      var doc = srcProp.value;
      doc.resetCharStyle();
      setFont(doc);
      doc.fontSize = fontPx;
      doc.fillColor = CFG.fill;
      doc.applyFill = true;
      if (CFG.stroke) {
        doc.applyStroke = true;
        doc.strokeColor = CFG.stroke;
        doc.strokeWidth = Math.max(0.5, fontPx * CFG.strokeFactor);
        doc.strokeOverFill = false;
      } else {
        doc.applyStroke = false;
      }
      doc.tracking = CFG.tracking;
      doc.justification = justify;
      srcProp.setValue(doc);

      // Shrink long captions so they stay inside the frame.
      var r = layer.sourceRectAtTime(0, false);
      var maxW = W * (CFG.align === "center" ? 0.9 : 0.8);
      for (var fitPass = 0; fitPass < 3 && r.width > maxW; fitPass++) {
        doc = srcProp.value;
        doc.fontSize = doc.fontSize * (maxW / r.width) * 0.98;
        if (CFG.stroke) doc.strokeWidth = Math.max(0.5, doc.fontSize * CFG.strokeFactor);
        srcProp.setValue(doc);
        r = layer.sourceRectAtTime(0, false);
      }

      // Anchor at the visual center of the text so scale/rotate feel natural.
      layer.property("ADBE Transform Group").property("ADBE Anchor Point").setValue([r.left + r.width / 2, r.top + r.height / 2]);

      layer.inPoint = c.s;
      layer.outPoint = Math.max(c.s + comp.frameDuration, c.e);

      var tr = layer.property("ADBE Transform Group");
      var pos = tr.property("ADBE Position");
      var scl = tr.property("ADBE Scale");
      var rot = tr.property("ADBE Rotate Z");
      var opa = tr.property("ADBE Opacity");
      pos.setValue([baseX, baseY]);
      rot.setValue(CFG.rotation);
      opa.setValue(CFG.opacity);

      var t0 = c.s, d = Math.min(CFG.animDur, (c.e - c.s) * 0.6), t1 = t0 + d;
      switch (CFG.anim) {
        case "pop":
        case "kinetic-zoom":
        case "pulse-glow":
          var peak = CFG.anim === "kinetic-zoom" ? 145 : 115;
          scl.setValueAtTime(t0, [60, 60]);
          scl.setValueAtTime(t0 + d * 0.6, [peak, peak]);
          scl.setValueAtTime(t1, [100, 100]);
          ease(scl);
          break;
        case "bounce":
          pos.setValueAtTime(t0, [baseX, baseY - H * 0.06]);
          pos.setValueAtTime(t0 + d * 0.5, [baseX, baseY + H * 0.01]);
          pos.setValueAtTime(t0 + d * 0.75, [baseX, baseY - H * 0.008]);
          pos.setValueAtTime(t1, [baseX, baseY]);
          break;
        case "slide-up":
        case "slide-down":
          var dy = (CFG.anim === "slide-up" ? 1 : -1) * H * 0.04;
          pos.setValueAtTime(t0, [baseX, baseY + dy]);
          pos.setValueAtTime(t1, [baseX, baseY]);
          opa.setValueAtTime(t0, 0);
          opa.setValueAtTime(t1, CFG.opacity);
          ease(pos);
          break;
        case "fade-scale":
          scl.setValueAtTime(t0, [85, 85]);
          scl.setValueAtTime(t1, [100, 100]);
          opa.setValueAtTime(t0, 0);
          opa.setValueAtTime(t1, CFG.opacity);
          ease(scl);
          break;
        case "blur-reveal":
          var blur = layer.property("ADBE Effect Parade").addProperty("ADBE Gaussian Blur 2");
          var amt = blur.property("ADBE Gaussian Blur 2-0001");
          amt.setValueAtTime(t0, 30);
          amt.setValueAtTime(t1, 0);
          opa.setValueAtTime(t0, 0);
          opa.setValueAtTime(t1, CFG.opacity);
          ease(amt);
          break;
        case "whip-pan":
          pos.setValueAtTime(t0, [baseX - W * 0.22, baseY]);
          pos.setValueAtTime(t1, [baseX, baseY]);
          ease(pos);
          break;
        case "swing":
          rot.setValueAtTime(t0, CFG.rotation - 14);
          rot.setValueAtTime(t0 + d * 0.55, CFG.rotation + 5);
          rot.setValueAtTime(t1, CFG.rotation);
          ease(rot);
          break;
        case "slam":
          scl.setValueAtTime(t0, [240, 240]);
          scl.setValueAtTime(t0 + d * 0.65, [100, 100]);
          scl.setValueAtTime(t0 + d * 0.82, [110, 86]);
          scl.setValueAtTime(t1, [100, 100]);
          opa.setValueAtTime(t0, 0);
          opa.setValueAtTime(t0 + d * 0.25, CFG.opacity);
          break;
        case "shake":
          var shakeEnd = Math.min(t0 + d * 2, t0 + (c.e - c.s) * 0.6);
          var amp = fontPx * 0.09;
          for (var sk = 0; sk <= 8; sk++) {
            var st0 = t0 + (shakeEnd - t0) * sk / 8;
            var dec = 1 - sk / 8;
            pos.setValueAtTime(st0, [baseX + Math.sin(sk * 2.4) * amp * dec, baseY + Math.cos(sk * 1.9) * amp * 0.6 * dec]);
          }
          opa.setValueAtTime(t0, 0);
          opa.setValueAtTime(t0 + d * 0.25, CFG.opacity);
          break;
        case "flip":
          scl.setValueAtTime(t0, [100, 0]);
          scl.setValueAtTime(t0 + d * 0.7, [100, 110]);
          scl.setValueAtTime(t1, [100, 100]);
          ease(scl);
          break;
        case "spin-in":
          rot.setValueAtTime(t0, CFG.rotation - 180);
          rot.setValueAtTime(t1, CFG.rotation);
          scl.setValueAtTime(t0, [30, 30]);
          scl.setValueAtTime(t1, [100, 100]);
          opa.setValueAtTime(t0, 0);
          opa.setValueAtTime(t1, CFG.opacity);
          ease(rot);
          ease(scl);
          break;
        case "slide-left":
        case "slide-right":
          var dx = (CFG.anim === "slide-left" ? 1 : -1) * W * 0.12;
          pos.setValueAtTime(t0, [baseX + dx, baseY]);
          pos.setValueAtTime(t1, [baseX, baseY]);
          opa.setValueAtTime(t0, 0);
          opa.setValueAtTime(t1, CFG.opacity);
          ease(pos);
          break;
        case "glitch":
          var steps = Math.max(2, Math.round(d / comp.frameDuration));
          for (var gk = 0; gk < steps; gk++) {
            var gr = Math.abs(Math.sin(gk * 12.9898 + 78.233) * 43758.5453) % 1;
            var kk = 1 - gk / steps;
            pos.setValueAtTime(t0 + gk * d / steps, [baseX + (gr - 0.5) * fontPx * 0.6 * kk, baseY]);
            opa.setValueAtTime(t0 + gk * d / steps, gr > 0.18 ? CFG.opacity : CFG.opacity * 0.35);
          }
          pos.setValueAtTime(t1, [baseX, baseY]);
          opa.setValueAtTime(t1, CFG.opacity);
          hold(pos);
          hold(opa);
          break;
        case "elastic":
          scl.setValueAtTime(t0, [20, 20]);
          scl.setValueAtTime(t0 + d * 0.4, [125, 125]);
          scl.setValueAtTime(t0 + d * 0.6, [92, 92]);
          scl.setValueAtTime(t0 + d * 0.8, [104, 104]);
          scl.setValueAtTime(t1, [100, 100]);
          ease(scl);
          break;
        case "typewriter":
          var animator = layer.property("ADBE Text Properties").property("ADBE Text Animators").addProperty("ADBE Text Animator");
          animator.property("ADBE Text Animator Properties").addProperty("ADBE Text Opacity").setValue(0);
          var sel = animator.property("ADBE Text Selectors").addProperty("ADBE Text Selector");
          var st = sel.property("ADBE Text Percent Start");
          st.setValueAtTime(t0, 0);
          st.setValueAtTime(Math.min(c.e, t0 + Math.max(d, c.t.length * 0.035)), 100);
          break;
      }

      // Keywords: an animator colours just those words.
      if (c.k && c.k.length) {
        try {
          var kwAnim = layer.property("ADBE Text Properties").property("ADBE Text Animators").addProperty("ADBE Text Animator");
          kwAnim.name = "Keywords";
          kwAnim.property("ADBE Text Animator Properties").addProperty("ADBE Text Fill Color").setValue(CFG.highlight);
          for (var ki = 0; ki < c.k.length; ki++) {
            var kwSel = kwAnim.property("ADBE Text Selectors").addProperty("ADBE Text Selector");
            kwSel.property("ADBE Text Range Advanced").property("ADBE Text Range Units").setValue(2);
            kwSel.property("ADBE Text Range Advanced").property("ADBE Text Range Type2").setValue(3);
            kwSel.property("ADBE Text Index Start").setValue(c.k[ki]);
            kwSel.property("ADBE Text Index End").setValue(c.k[ki] + 1);
          }
        } catch (kwErr) {}
      }

      // Karaoke: an animator lights up one word at a time, stepping on
      // hold keyframes at the moment each word is spoken.
      if (CFG.karaoke && c.w && c.w.length) {
        try {
          var kAnim = layer.property("ADBE Text Properties").property("ADBE Text Animators").addProperty("ADBE Text Animator");
          kAnim.name = "Spoken word";
          var kProps = kAnim.property("ADBE Text Animator Properties");
          kProps.addProperty("ADBE Text Fill Color").setValue(CFG.activeColor);
          if (CFG.karaoke === "box") kProps.addProperty("ADBE Text Scale 3D").setValue([112, 112, 100]);
          var kSel = kAnim.property("ADBE Text Selectors").addProperty("ADBE Text Selector");
          kSel.property("ADBE Text Range Advanced").property("ADBE Text Range Units").setValue(2);
          kSel.property("ADBE Text Range Advanced").property("ADBE Text Range Type2").setValue(3);
          var kStart = kSel.property("ADBE Text Index Start");
          var kEnd = kSel.property("ADBE Text Index End");
          for (var wi = 0; wi < c.w.length; wi++) {
            var wt = wi === 0 ? c.s : Math.max(c.s, Math.min(c.e, c.w[wi]));
            kStart.setValueAtTime(wt, wi);
            kEnd.setValueAtTime(wt, wi + 1);
          }
          for (var wk = 1; wk <= kStart.numKeys; wk++) {
            kStart.setInterpolationTypeAtKey(wk, KeyframeInterpolationType.HOLD);
            kEnd.setInterpolationTypeAtKey(wk, KeyframeInterpolationType.HOLD);
          }
        } catch (kErr) {}
      }

      if (CFG.exit && c.e - c.s > 0.25) {
        var x0 = c.e - Math.min(0.18, (c.e - c.s) / 4);
        opa.setValueAtTime(x0, CFG.opacity);
        opa.setValueAtTime(c.e, 0);
        if (CFG.exitType === "shrink" || CFG.exitType === "pop-out") {
          var endScale = CFG.exitType === "shrink" ? 85 : 135;
          scl.setValueAtTime(x0, [100, 100]);
          scl.setValueAtTime(c.e, [endScale, endScale]);
        } else if (CFG.exitType === "slide-down") {
          pos.setValueAtTime(x0, [baseX, baseY]);
          pos.setValueAtTime(c.e, [baseX, baseY + fontPx * 0.6]);
        } else if (CFG.exitType === "blur") {
          var xb = layer.property("ADBE Effect Parade").addProperty("ADBE Gaussian Blur 2").property("ADBE Gaussian Blur 2-0001");
          xb.setValueAtTime(x0, 0);
          xb.setValueAtTime(c.e, 30);
        }
      }

      if (CFG.shadow) {
        var ds = layer.property("ADBE Effect Parade").addProperty("ADBE Drop Shadow");
        ds.property("ADBE Drop Shadow-0001").setValue(CFG.shadow);
        try { ds.property("ADBE Drop Shadow-0002").setValue(CFG.shadowOpacity * 2.55); } catch (e) {}
        var dist = Math.sqrt(CFG.shadowX * CFG.shadowX + CFG.shadowY * CFG.shadowY) * px;
        var dir = Math.atan2(CFG.shadowX, -CFG.shadowY) * 180 / Math.PI;
        ds.property("ADBE Drop Shadow-0003").setValue(dist > 0 ? dir : 180);
        ds.property("ADBE Drop Shadow-0004").setValue(dist);
        ds.property("ADBE Drop Shadow-0005").setValue(CFG.shadowBlur * px);
      }

      if (CFG.bg) {
        var box = comp.layers.addShape();
        box.name = name + " \\u00B7 bg";
        box.moveAfter(layer);
        box.inPoint = layer.inPoint;
        box.outPoint = layer.outPoint;
        var grp = box.property("ADBE Root Vectors Group").addProperty("ADBE Vector Group");
        var vecs = grp.property("ADBE Vectors Group");
        var rect = vecs.addProperty("ADBE Vector Shape - Rect");
        var ref = 'thisComp.layer("' + name + '")';
        rect.property("ADBE Vector Rect Size").expression =
          "var l=" + ref + ";var r=l.sourceRectAtTime(time,false);var s=l.transform.scale/100;" +
          "[(r.width+" + (fontPx * CFG.bgPadX * 2) + ")*s[0],(r.height+" + (fontPx * CFG.bgPadY * 2) + ")*s[1]]";
        rect.property("ADBE Vector Rect Position").expression =
          "var l=" + ref + ";var r=l.sourceRectAtTime(time,false);l.toComp([r.left+r.width/2,r.top+r.height/2])";
        rect.property("ADBE Vector Rect Roundness").setValue(fontPx * CFG.bgRadius);
        var fillP = vecs.addProperty("ADBE Vector Graphic - Fill");
        fillP.property("ADBE Vector Fill Color").setValue(CFG.bg);
        fillP.property("ADBE Vector Fill Opacity").setValue(CFG.bgOpacity);
        var btr = box.property("ADBE Transform Group");
        btr.property("ADBE Anchor Point").setValue([0, 0]);
        btr.property("ADBE Position").setValue([0, 0]);
        btr.property("ADBE Opacity").expression = ref + ".transform.opacity";
      }

      // Auto emoji: its own text layer above the caption, parented so it
      // follows the caption's animation, popping in.
      if (c.em) {
        var emo = comp.layers.addText(c.em);
        emo.name = name + " \u00B7 emoji";
        var eSrc = emo.property("ADBE Text Properties").property("ADBE Text Document");
        var eDoc = eSrc.value;
        eDoc.resetCharStyle();
        eDoc.fontSize = fontPx * 1.25;
        eDoc.applyStroke = false;
        eDoc.justification = ParagraphJustification.CENTER_JUSTIFY;
        eSrc.setValue(eDoc);
        emo.inPoint = layer.inPoint;
        emo.outPoint = layer.outPoint;
        var er = emo.sourceRectAtTime(0, false);
        var etr = emo.property("ADBE Transform Group");
        etr.property("ADBE Anchor Point").setValue([er.left + er.width / 2, er.top + er.height / 2]);
        emo.parent = layer;
        var lr = layer.sourceRectAtTime(0, false);
        etr.property("ADBE Position").setValue([lr.left + lr.width / 2, lr.top + lr.height / 2 - fontPx * 1.35]);
        var es = etr.property("ADBE Scale");
        es.setValueAtTime(c.s, [0, 0]);
        es.setValueAtTime(c.s + 0.18, [112, 112]);
        es.setValueAtTime(c.s + 0.28, [100, 100]);
        ease(es);
      }
    }

    if (!CFG.silent) alert("Caption Studio Pro: imported " + CAPS.length + " caption layers into \\"" + comp.name + "\\"." + (note ? "\\n" + note + "." : ""));
    return "ok:" + CAPS.length + (note ? "|" + note : "");
  } catch (err) {
    var why = err.toString() + (err.line ? " (line " + err.line + ")" : "");
    if (!CFG.silent) alert("Caption import failed: " + why);
    return "error:" + why;
  } finally {
    app.endUndoGroup();
  }
})();
`;
}
