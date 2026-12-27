/**
 * Draws one caption at time `time` onto a 2D canvas, with the style's font,
 * colours, entry animation and exit transition. Shared by the website preview
 * and export, and by the Premiere Pro panel's overlay renderer, so captions
 * look the same everywhere.
 */
import type { PresetStyle } from "../src/types";
import { activeWordIndex, captionTokens } from "./karaoke";
import { captionEmoji, keywordIndexes } from "./keywords";

export interface DrawableCaption {
  text: string;
  start: number;
  end: number;
  words?: { start: number; end: number }[];
}

/** Canvas preview height the style's pixel values (shadows, spacing) were tuned at. */
export const REFERENCE_HEIGHT = 640;

/**
 * @param px scale for style values given in pixels: canvas height divided by
 *           the preview height they were designed at.
 */
export function drawCaption(
  ctx: CanvasRenderingContext2D,
  caption: DrawableCaption,
  time: number,
  style: PresetStyle,
  cw: number,
  ch: number,
  px: number
): void {
  const text = caption.text;

  // Custom responsive styling calculation
  let fontSizeInPx = (ch * style.fontSize) / 100;

  // Build dynamic font style string
  const fontFor = (size: number) =>
    [style.isItalic ? "italic" : "", style.isBold ? "bold" : "", `${size}px`, style.fontFamily]
      .filter(Boolean)
      .join(" ");
  ctx.font = fontFor(fontSizeInPx);
  
  const alignment = style.textAlignment || "center";
  ctx.textAlign = alignment;
  ctx.textBaseline = "middle";

  if ("letterSpacing" in ctx && style.letterSpacing !== undefined) {
    try {
      (ctx as any).letterSpacing = `${style.letterSpacing * px}px`;
    } catch {
      // ignore if unsupported
    }
  }

  let centerX = cw / 2;
  if (alignment === "left") {
    centerX = cw * 0.1; // 10% safety margin from left
  } else if (alignment === "right") {
    centerX = cw * 0.9; // 10% safety margin from right
  }
  // Apply horizontal xOffset percentage (-40% to +40%)
  centerX += (cw * (style.xOffset ?? 0)) / 100;
  
  const centerY = (ch * style.yOffset) / 100;

  // Convert casing
  let fullText = text;
  if (style.textCase === "uppercase") {
    fullText = text.toUpperCase();
  } else if (style.textCase === "lowercase") {
    fullText = text.toLowerCase();
  } else if (style.textCase === "capitalize") {
    fullText = text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
  }

  // Shrink long captions so they never run off the edge of the frame.
  // Font size and letter spacing scale together; re-measure because
  // glyph widths don't scale perfectly linearly.
  const maxTextWidth = cw * (alignment === "center" ? 0.9 : 0.8);
  const baseSpacing = (style.letterSpacing ?? 0) * px;
  let fit = 1;
  for (let i = 0; i < 4; i++) {
    const measured = ctx.measureText(fullText).width;
    if (measured <= maxTextWidth) break;
    fit *= (maxTextWidth / measured) * 0.98;
    ctx.font = fontFor(fontSizeInPx * fit);
    if ("letterSpacing" in ctx) (ctx as any).letterSpacing = `${baseSpacing * fit}px`;
  }
  fontSizeInPx *= fit;

  // --- ANIMATION / TRANSITION TIMING MATH ---
  const animType = style.animationType || "pop";
  const animDuration = Math.max(0.05, style.animationDuration ?? 0.22);
  const elapsed = Math.max(0, time - caption.start);
  const remaining = Math.max(0, caption.end - time);

  // Entrance normalized progression (0 to 1)
  const tIn = Math.min(1, elapsed / animDuration);

  // Exit normalized factor (1 -> 0 over the caption's last moments)
  let exitFactor = 1.0;
  const exitDur = Math.max(0.05, Math.min(0.18, (caption.end - caption.start) / 4));
  if (style.exitTransition && remaining < exitDur) {
    exitFactor = Math.max(0, remaining / exitDur);
  }

  let textToRender = fullText;
  let scaleX = 1.0;
  let scaleY = 1.0;
  let animOffsetX = 0;
  let animOffsetY = 0;
  let animRotationDeg = 0;
  let animBlurPx = 0;
  let animAlpha = 1.0;
  let dynamicShadowBlur = style.shadowBlur;
  let rgbSplitPx = 0; // chromatic offset used by the glitch animation
  const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
  const easeOutBack = (x: number) => {
    const c1 = 1.70158;
    return 1 + (c1 + 1) * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  };

  switch (animType) {
    case "pop": {
      if (tIn < 1) {
        const c4 = 1.70158;
        const overshoot = 1 + (c4 + 1) * Math.pow(tIn - 1, 3) + c4 * Math.pow(tIn - 1, 2);
        scaleX = scaleY = 0.35 + 0.65 * overshoot;
        animAlpha = Math.min(1, tIn * 3);
      }
      break;
    }
    case "bounce": {
      if (tIn < 1) {
        const bounceEaseOut = (x: number) => {
          const n1 = 7.5625;
          const d1 = 2.75;
          if (x < 1 / d1) return n1 * x * x;
          if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
          if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
          return n1 * (x -= 2.625 / d1) * x + 0.984375;
        };
        const b = bounceEaseOut(tIn);
        scaleX = scaleY = 0.5 + 0.5 * b;
        animOffsetY = (1 - b) * -(fontSizeInPx * 0.45);
        animAlpha = Math.min(1, tIn * 2.5);
      }
      break;
    }
    case "slide-up": {
      const easeOutCubic = 1 - Math.pow(1 - tIn, 3);
      animOffsetY = (1 - easeOutCubic) * (fontSizeInPx * 0.65);
      animAlpha = easeOutCubic;
      scaleX = scaleY = 0.92 + 0.08 * easeOutCubic;
      break;
    }
    case "slide-down": {
      const easeOutCubic = 1 - Math.pow(1 - tIn, 3);
      animOffsetY = -(1 - easeOutCubic) * (fontSizeInPx * 0.65);
      animAlpha = easeOutCubic;
      scaleX = scaleY = 0.92 + 0.08 * easeOutCubic;
      break;
    }
    case "fade-scale": {
      const easeOutQuad = 1 - (1 - tIn) * (1 - tIn);
      scaleX = scaleY = 0.78 + 0.22 * easeOutQuad;
      animAlpha = easeOutQuad;
      break;
    }
    case "pulse-glow": {
      const ease = 1 - Math.pow(1 - tIn, 2);
      const cycle = Math.sin(elapsed * 12);
      scaleX = scaleY = (0.85 + 0.15 * ease) + (tIn >= 1 ? cycle * 0.03 : 0);
      dynamicShadowBlur = style.shadowBlur + (1 - ease) * 22 + Math.abs(cycle) * 10;
      animAlpha = ease;
      break;
    }
    case "kinetic-zoom": {
      if (tIn < 1) {
        const punch = 1 - Math.pow(tIn, 2);
        scaleX = scaleY = 1.0 + 0.45 * punch;
        animAlpha = Math.min(1, tIn * 3.5);
      }
      break;
    }
    case "typewriter": {
      const charCount = Math.max(1, Math.ceil(tIn * fullText.length));
      textToRender = fullText.slice(0, charCount);
      animAlpha = 1.0;
      break;
    }
    case "blur-reveal": {
      const easeOut = 1 - Math.pow(1 - tIn, 3);
      animBlurPx = (1 - easeOut) * 10;
      scaleX = scaleY = 1.08 - 0.08 * easeOut;
      animAlpha = easeOut;
      break;
    }
    case "whip-pan": {
      const easeOutExpo = tIn === 1 ? 1 : 1 - Math.pow(2, -10 * tIn);
      animOffsetX = -(1 - easeOutExpo) * (cw * 0.22);
      scaleX = 1.18 - 0.18 * easeOutExpo;
      animAlpha = Math.min(1, tIn * 2.5);
      break;
    }
    case "swing": {
      if (tIn < 1) {
        const decay = 1 - tIn;
        animRotationDeg = Math.sin(tIn * Math.PI * 3) * 12 * decay;
        scaleX = scaleY = 0.7 + 0.3 * (1 - Math.pow(1 - tIn, 2));
        animAlpha = Math.min(1, tIn * 3);
      }
      break;
    }
    case "slam": {
      // Drops in from huge, hits, squashes, settles.
      if (tIn < 1) {
        const fall = Math.min(1, tIn / 0.65);
        if (tIn < 0.65) {
          scaleX = scaleY = 2.4 - 1.4 * fall * fall;
        } else {
          const squash = Math.sin((Math.PI * (tIn - 0.65)) / 0.35);
          scaleX = 1 + 0.1 * squash;
          scaleY = 1 - 0.14 * squash;
          animOffsetY = Math.sin(elapsed * 95) * fontSizeInPx * 0.04 * (1 - tIn);
        }
        animAlpha = Math.min(1, tIn * 4);
      }
      break;
    }
    case "shake": {
      const shakeFor = animDuration * 2;
      animAlpha = Math.min(1, tIn * 4);
      if (elapsed < shakeFor) {
        const decay = 1 - elapsed / shakeFor;
        const amp = fontSizeInPx * 0.09 * decay;
        animOffsetX = Math.sin(elapsed * 92) * amp;
        animOffsetY = Math.cos(elapsed * 71) * amp * 0.6;
        animRotationDeg = Math.sin(elapsed * 63) * 3.5 * decay;
      }
      break;
    }
    case "flip": {
      if (tIn < 1) {
        scaleY = Math.max(0.02, easeOutBack(tIn));
        animAlpha = Math.min(1, tIn * 2.5);
      }
      break;
    }
    case "spin-in": {
      const e = easeOutCubic(tIn);
      animRotationDeg = -(1 - e) * 180;
      scaleX = scaleY = 0.3 + 0.7 * e;
      animAlpha = e;
      break;
    }
    case "slide-left":
    case "slide-right": {
      const e = easeOutCubic(tIn);
      const dir = animType === "slide-left" ? 1 : -1;
      animOffsetX = dir * (1 - e) * (cw * 0.12);
      animAlpha = e;
      break;
    }
    case "glitch": {
      if (tIn < 1) {
        const step = Math.floor(elapsed * 40);
        const r = Math.abs(Math.sin(step * 12.9898 + 78.233) * 43758.5453) % 1;
        const k = 1 - tIn;
        animOffsetX = (r - 0.5) * fontSizeInPx * 0.6 * k;
        animOffsetY = (((r * 7) % 1) - 0.5) * fontSizeInPx * 0.12 * k;
        rgbSplitPx = fontSizeInPx * 0.09 * k;
        animAlpha = r > 0.18 ? 1 : 0.35;
      }
      break;
    }
    case "elastic": {
      if (tIn < 1) {
        const c4 = (2 * Math.PI) / 3;
        const el = tIn === 0 ? 0 : Math.pow(2, -10 * tIn) * Math.sin((tIn * 10 - 0.75) * c4) + 1;
        scaleX = scaleY = 0.2 + 0.8 * el;
        animAlpha = Math.min(1, tIn * 3);
      }
      break;
    }
    case "none":
    default:
      scaleX = scaleY = 1.0;
      animAlpha = 1.0;
      break;
  }

  // Apply exit transition
  if (exitFactor < 1.0) {
    const k = 1 - exitFactor;
    animAlpha *= exitFactor;
    switch (style.exitType || "shrink") {
      case "fade":
        break;
      case "slide-down":
        animOffsetY += k * fontSizeInPx * 0.6;
        break;
      case "blur":
        animBlurPx += k * 10;
        scaleX *= 1 + 0.06 * k;
        scaleY *= 1 + 0.06 * k;
        break;
      case "pop-out":
        scaleX *= 1 + 0.35 * k;
        scaleY *= 1 + 0.35 * k;
        break;
      case "shrink":
      default:
        scaleX *= 0.85 + 0.15 * exitFactor;
        scaleY *= 0.85 + 0.15 * exitFactor;
        animOffsetY -= k * (fontSizeInPx * 0.15);
        break;
    }
  }

  const totalRotationRad = (((style.rotation ?? 0) + animRotationDeg) * Math.PI) / 180;
  const masterOpacity = style.textOpacity ?? 1.0;

  // Save canvas state and apply global subtitle transform around center
  ctx.save();
  ctx.translate(centerX + animOffsetX, centerY + animOffsetY);
  if (totalRotationRad !== 0) {
    ctx.rotate(totalRotationRad);
  }
  ctx.scale(Math.max(0.01, scaleX), Math.max(0.01, scaleY));
  ctx.translate(-centerX, -centerY);
  ctx.globalAlpha = Math.max(0, Math.min(1, animAlpha * masterOpacity));

  if (animBlurPx > 0.2) {
    try {
      ctx.filter = `blur(${(animBlurPx * px).toFixed(1)}px)`;
    } catch {
      // ignore if unsupported
    }
  }

  // Draw background plate
  if (style.backgroundOpacity > 0) {
    const metrics = ctx.measureText(textToRender);
    const textWidth = metrics.width;
    const paddingX = fontSizeInPx * (style.backgroundPaddingX ?? 0.45);
    const paddingY = fontSizeInPx * (style.backgroundPaddingY ?? 0.25);
    const pillWidth = textWidth + paddingX * 2;
    const pillHeight = fontSizeInPx + paddingY * 2;

    ctx.save();
    ctx.fillStyle = style.backgroundColor;
    ctx.globalAlpha = Math.max(0, Math.min(1, style.backgroundOpacity * animAlpha * masterOpacity));

    let rx = centerX - pillWidth / 2;
    if (alignment === "left") {
      rx = centerX - paddingX;
    } else if (alignment === "right") {
      rx = centerX - pillWidth + paddingX;
    }
    const ry = centerY - pillHeight / 2;
    const radiusFactor = style.backgroundCornerRadius ?? 0.35;
    const r = Math.min(pillHeight / 2, fontSizeInPx * radiusFactor);

    ctx.beginPath();
    ctx.moveTo(rx + r, ry);
    ctx.lineTo(rx + pillWidth - r, ry);
    ctx.quadraticCurveTo(rx + pillWidth, ry, rx + pillWidth, ry + r);
    ctx.lineTo(rx + pillWidth, ry + pillHeight - r);
    ctx.quadraticCurveTo(rx + pillWidth, ry + pillHeight, rx + pillWidth - r, ry + pillHeight);
    ctx.lineTo(rx + r, ry + pillHeight);
    ctx.quadraticCurveTo(rx, ry + pillHeight, rx, ry + pillHeight - r);
    ctx.lineTo(rx, ry + r);
    ctx.quadraticCurveTo(rx, ry, rx + r, ry);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Karaoke: the word being spoken right now, and where it sits.
  const karaoke = activeWordBox(ctx, caption, time, style, fullText, textToRender, centerX, alignment);
  const activeColor = style.activeWordColor || style.highlightColor || "#FFE600";
  if (karaoke && style.activeWordMode === "box") {
    const padX = fontSizeInPx * 0.14;
    const boxH = fontSizeInPx * 1.18;
    ctx.save();
    ctx.fillStyle = activeColor;
    roundRect(ctx, karaoke.x - padX, centerY - boxH / 2, karaoke.width + padX * 2, boxH, fontSizeInPx * 0.2);
    ctx.fill();
    ctx.restore();
  }

  // Apply Drop Shadow (Glow effect for Neon presets)
  ctx.save();
  if (dynamicShadowBlur > 0 || style.shadowOffsetX !== 0 || style.shadowOffsetY !== 0) {
    ctx.shadowColor = style.shadowColor;
    ctx.shadowBlur = dynamicShadowBlur * px;
    ctx.shadowOffsetX = (style.shadowOffsetX ?? 0) * px;
    ctx.shadowOffsetY = style.shadowOffsetY !== undefined ? style.shadowOffsetY * px : ch * 0.005;
  }

  // Draw Stroke (Outline text)
  if (style.outlineWidth > 0 && style.outlineColor !== "transparent") {
    ctx.strokeStyle = style.outlineColor;
    ctx.lineWidth = fontSizeInPx * style.outlineWidth;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeText(textToRender, centerX, centerY);
  }

  // Draw Fill: the line in the text colour; keywords are repainted on top.
  ctx.fillStyle = style.textColor;
  const keywords = [...keywordIndexes(fullText, style)]
    .map((i) => wordBoxAt(ctx, captionTokens(fullText), i, textToRender, centerX, alignment))
    .filter((b): b is WordBox => !!b);

  // Glitch: offset red / cyan copies behind the main fill
  if (rgbSplitPx > 0.5) {
    ctx.save();
    ctx.shadowColor = "transparent";
    ctx.globalAlpha *= 0.85;
    ctx.fillStyle = "#FF2A55";
    ctx.fillText(textToRender, centerX - rgbSplitPx, centerY);
    ctx.fillStyle = "#00E5FF";
    ctx.fillText(textToRender, centerX + rgbSplitPx, centerY);
    ctx.restore();
  }

  ctx.fillText(textToRender, centerX, centerY);
  const repaint = (b: WordBox, color: string) => {
    ctx.save();
    ctx.shadowColor = "transparent";
    ctx.textAlign = "left";
    ctx.fillStyle = color;
    ctx.fillText(b.word, b.x, centerY);
    ctx.restore();
  };
  for (const k of keywords) repaint(k, style.highlightColor);
  // the spoken word wins over a keyword colour
  if (karaoke && style.activeWordMode === "color") repaint(karaoke, activeColor);
  ctx.restore(); // Drop shadow save

  if (style.autoEmoji) drawEmoji(ctx, fullText, elapsed, fontSizeInPx, centerX, centerY, alignment, textToRender);
  ctx.restore(); // Subtitle transform save
}

interface WordBox {
  word: string;
  x: number;
  width: number;
}

/** Where word `idx` of the line sits as drawn; null if the typewriter hasn't shown it yet. */
function wordBoxAt(
  ctx: CanvasRenderingContext2D,
  tokens: { word: string; index: number }[],
  idx: number,
  shown: string,
  centerX: number,
  alignment: CanvasTextAlign
): WordBox | null {
  const tok = tokens[idx];
  if (!tok || tok.index + tok.word.length > shown.length) return null;
  const lineWidth = ctx.measureText(shown).width;
  const left = alignment === "left" ? centerX : alignment === "right" ? centerX - lineWidth : centerX - lineWidth / 2;
  return {
    word: tok.word,
    x: left + ctx.measureText(shown.slice(0, tok.index)).width,
    width: ctx.measureText(tok.word).width,
  };
}

const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

/** A matching emoji above the line, popping in with a little overshoot. */
function drawEmoji(
  ctx: CanvasRenderingContext2D,
  text: string,
  elapsed: number,
  fontSize: number,
  centerX: number,
  centerY: number,
  alignment: CanvasTextAlign,
  shown: string
) {
  const emoji = captionEmoji(text);
  if (!emoji) return;
  const t = Math.min(1, elapsed / 0.28);
  // easeOutBack: 0 → 1.12 → 1
  const c1 = 1.9;
  const pop = t >= 1 ? 1 : 1 + (c1 + 1) * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  if (pop <= 0.01) return;
  const size = fontSize * 1.25;
  const lineWidth = ctx.measureText(shown).width;
  const x = alignment === "left" ? centerX + lineWidth / 2 : alignment === "right" ? centerX - lineWidth / 2 : centerX;
  const y = centerY - fontSize * 1.35;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(pop, pop);
  ctx.shadowColor = "transparent";
  ctx.font = `${size}px ${EMOJI_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  try {
    (ctx as any).letterSpacing = "0px";
  } catch {
    // ignore
  }
  ctx.fillStyle = "#FFFFFF";
  ctx.fillText(emoji, 0, 0);
  ctx.restore();
}

/**
 * Position of the word being spoken, on the line as drawn (after any
 * typewriter cut). Null when highlighting is off or the word isn't shown yet.
 */
function activeWordBox(
  ctx: CanvasRenderingContext2D,
  caption: DrawableCaption,
  time: number,
  style: PresetStyle,
  fullText: string,
  shown: string,
  centerX: number,
  alignment: CanvasTextAlign
): WordBox | null {
  if (!style.activeWordMode || style.activeWordMode === "off") return null;
  // tokens of the cased text line up with the caption's words
  const tokens = captionTokens(fullText);
  if (!tokens.length) return null;
  const idx = activeWordIndex({ ...caption, text: fullText }, time);
  return wordBoxAt(ctx, tokens, idx, shown, centerX, alignment);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, h / 2, w / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/** The caption showing at `time`, if any. */
export function activeCaptionAt<T extends DrawableCaption>(captions: T[], time: number): T | undefined {
  return captions.find((c) => time >= c.start && time <= c.end);
}
