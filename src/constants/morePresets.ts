import { PresetStyle } from "../types";

/** Shared base: bold, centred, lower third of a vertical video. */
const base: Omit<PresetStyle, "id" | "name"> = {
  fontFamily: '"Montserrat", "Arial Black", sans-serif',
  fontSize: 7.5,
  textColor: "#FFFFFF",
  outlineColor: "#000000",
  outlineWidth: 0.14,
  highlightColor: "#FFD60A",
  backgroundColor: "#000000",
  backgroundOpacity: 0,
  textCase: "uppercase",
  yOffset: 70,
  xOffset: 0,
  rotation: 0,
  textOpacity: 1,
  backgroundCornerRadius: 0.35,
  shadowColor: "rgba(0,0,0,0.85)",
  shadowBlur: 8,
  letterSpacing: 0.5,
  shadowOffsetX: 0,
  shadowOffsetY: 5,
  isBold: true,
  isItalic: false,
  highlightTriggerWords: "",
  backgroundPaddingX: 0.45,
  backgroundPaddingY: 0.25,
  textAlignment: "center",
  animationType: "pop",
  animationDuration: 0.22,
  exitTransition: true,
  exitType: "shrink",
  sfxType: "none",
  sfxVolume: 0.5,
  sfxMode: "every",
};

const p = (id: string, name: string, over: Partial<PresetStyle>): PresetStyle => ({ ...base, ...over, id, name });

/** 18 more looks for reels, shorts, podcasts, vlogs and gaming. */
export const MORE_PRESETS: PresetStyle[] = [
  p("podcast-pill", "Podcast Pill", {
    fontFamily: '"Inter", "Helvetica Neue", Arial, sans-serif', fontSize: 5.6, textCase: "normal",
    backgroundOpacity: 0.85, backgroundColor: "#111111", outlineWidth: 0, shadowBlur: 0, shadowOffsetY: 0,
    backgroundCornerRadius: 0.6, animationType: "fade-scale", exitType: "fade", yOffset: 80,
  }),
  p("green-hook", "Green Hook", {
    highlightColor: "#30D158", fontSize: 8.2, highlightTriggerWords: "money, free, secret, now, best, how",
    animationType: "kinetic-zoom", sfxType: "pop",
  }),
  p("red-alert", "Red Alert", {
    fontFamily: '"Impact", "Arial Black", sans-serif', textColor: "#FFFFFF", backgroundColor: "#E5172F",
    backgroundOpacity: 1, outlineWidth: 0, backgroundCornerRadius: 0.15, animationType: "slam", exitType: "pop-out",
    sfxType: "boom", sfxMode: "keywords", highlightColor: "#FFFFFF", highlightTriggerWords: "breaking, alert, warning, never",
  }),
  p("soft-vlog", "Soft Vlog", {
    fontFamily: '"Poppins", "Avenir Next", sans-serif', textCase: "lowercase", fontSize: 6.4, outlineWidth: 0,
    shadowColor: "rgba(0,0,0,0.55)", shadowBlur: 14, shadowOffsetY: 3, animationType: "slide-up", exitType: "fade",
    textColor: "#FFF7EC",
  }),
  p("karaoke-blue", "Karaoke Blue", {
    highlightColor: "#0A84FF", textColor: "#FFFFFF", outlineWidth: 0.2, animationType: "pop",
    activeWordMode: "box", activeWordColor: "#0A84FF",
  }),
  p("viral-pop", "Viral Pop", {
    textColor: "#FFFFFF", outlineColor: "#000000", outlineWidth: 0.26, animationType: "pop", textCase: "uppercase",
    highlightColor: "#FFE600", highlightTriggerWords: "", autoKeywords: true, autoEmoji: true, yOffset: 70,
  }),
  p("karaoke-yellow", "Karaoke Yellow", {
    textColor: "#FFFFFF", outlineColor: "#000000", outlineWidth: 0.24, animationType: "fade-scale",
    activeWordMode: "color", activeWordColor: "#FFE600", highlightColor: "#FFE600",
  }),
  p("documentary", "Documentary", {
    fontFamily: '"Georgia", "Times New Roman", serif', textCase: "normal", isBold: false, fontSize: 5.4,
    outlineWidth: 0, shadowBlur: 6, shadowOffsetY: 2, yOffset: 86, animationType: "fade-scale", exitType: "fade",
    letterSpacing: 0.2,
  }),
  p("arcade", "Arcade", {
    fontFamily: '"Press Start 2P", "Courier New", monospace', fontSize: 5.2, textColor: "#39FF14",
    outlineColor: "#000000", outlineWidth: 0.25, shadowColor: "#39FF14", shadowBlur: 16, shadowOffsetY: 0,
    animationType: "glitch", exitType: "blur", sfxType: "glitch", sfxMode: "keywords",
    highlightColor: "#FF2BD6", highlightTriggerWords: "win, gg, boss, level, kill",
  }),
  p("sunset-gradient", "Sunset Pop", {
    textColor: "#FFB347", outlineColor: "#3A0CA3", outlineWidth: 0.2, highlightColor: "#FF5E62",
    animationType: "elastic", exitType: "pop-out", sfxType: "pop", fontSize: 8,
  }),
  p("white-box", "White Box", {
    fontFamily: '"Arial Black", "Helvetica Neue", sans-serif', textColor: "#111111", backgroundColor: "#FFFFFF",
    backgroundOpacity: 1, outlineWidth: 0, shadowBlur: 0, shadowOffsetY: 0, backgroundCornerRadius: 0.2,
    highlightColor: "#E5172F", animationType: "flip", fontSize: 6.8,
  }),
  p("mrbeast-style", "Big Bold Hype", {
    fontFamily: '"Komika Axis", "Impact", "Arial Black", sans-serif', fontSize: 9.5, outlineWidth: 0.24,
    rotation: -3, highlightColor: "#FFD60A", animationType: "spin-in", exitType: "shrink", sfxType: "whoosh",
    highlightTriggerWords: "100, million, dollars, win, insane",
  }),
  p("calm-quote", "Calm Quote", {
    fontFamily: '"Playfair Display", Georgia, serif', textCase: "normal", isItalic: true, isBold: false,
    fontSize: 6.2, outlineWidth: 0, shadowBlur: 18, shadowColor: "rgba(0,0,0,0.6)", yOffset: 50,
    animationType: "blur-reveal", exitType: "blur", textColor: "#F5F0E6",
  }),
  p("tech-mono", "Tech Mono", {
    fontFamily: '"JetBrains Mono", "SF Mono", Menlo, monospace', textCase: "lowercase", fontSize: 5.6,
    backgroundOpacity: 0.75, backgroundColor: "#0D1117", textColor: "#7EE787", outlineWidth: 0, shadowBlur: 0,
    backgroundCornerRadius: 0.25, animationType: "typewriter", exitType: "fade", sfxType: "click",
  }),
  p("left-news", "News Left", {
    textAlignment: "left", textCase: "normal", fontSize: 5.8, backgroundOpacity: 0.9, backgroundColor: "#0A3D91",
    outlineWidth: 0, backgroundCornerRadius: 0.05, yOffset: 84, animationType: "slide-right", exitType: "slide-down",
  }),
  p("pink-pop", "Pink Pop", {
    textColor: "#FFFFFF", outlineColor: "#FF2D95", outlineWidth: 0.22, shadowColor: "#FF2D95", shadowBlur: 20,
    shadowOffsetY: 0, animationType: "pulse-glow", highlightColor: "#FFE66D", sfxType: "pop", sfxMode: "keywords",
    highlightTriggerWords: "cute, wow, omg, love",
  }),
  p("minimal-top", "Minimal Top", {
    textCase: "normal", fontSize: 5, outlineWidth: 0, shadowBlur: 10, yOffset: 14, isBold: false,
    fontFamily: '"Inter", -apple-system, sans-serif', animationType: "slide-down", exitType: "fade",
  }),
  p("fire-hype", "Fire Hype", {
    fontFamily: '"Impact", "Arial Black", sans-serif', textColor: "#FFE14D", outlineColor: "#B00000",
    outlineWidth: 0.2, shadowColor: "rgba(255,80,0,0.9)", shadowBlur: 22, shadowOffsetY: 0, fontSize: 9,
    animationType: "shake", exitType: "pop-out", sfxType: "boom", sfxMode: "keywords",
    highlightColor: "#FFFFFF", highlightTriggerWords: "fire, lit, hot, crazy, insane",
  }),
];
