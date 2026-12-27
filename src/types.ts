export interface CaptionItem {
  id: string;
  text: string;
  start: number; // in seconds
  end: number;   // in seconds
  /** when each word is spoken, from transcription (for word highlighting) */
  words?: { start: number; end: number }[];
}

export type TextCaseType = "uppercase" | "lowercase" | "capitalize" | "normal";

export type AnimationType =
  | "pop"
  | "bounce"
  | "slide-up"
  | "slide-down"
  | "fade-scale"
  | "pulse-glow"
  | "kinetic-zoom"
  | "typewriter"
  | "blur-reveal"
  | "whip-pan"
  | "swing"
  | "slam"
  | "shake"
  | "flip"
  | "spin-in"
  | "slide-left"
  | "slide-right"
  | "glitch"
  | "elastic"
  | "none";

export type ActiveWordMode = "off" | "color" | "box";

/** How a caption leaves the screen when exitTransition is on. */
export type ExitType = "shrink" | "fade" | "slide-down" | "blur" | "pop-out";

export type { SfxType } from "../shared/sfx";
import type { SfxType } from "../shared/sfx";

export interface PresetStyle {
  id: string;
  name: string;
  fontFamily: string;
  fontSize: number; // Percentage of canvas height (e.g., 6 for 6%)
  textColor: string;
  outlineColor: string;
  outlineWidth: number; // Factor of font size (e.g., 0.15 for 15%)
  highlightColor: string;
  backgroundColor: string;
  backgroundOpacity: number; // 0 to 1
  textCase: TextCaseType;
  yOffset: number; // 0 to 100 percentage from the top (e.g., 75)
  xOffset: number; // -40 to 40 percentage horizontal shift from center/anchor
  rotation: number; // -20 to 20 degrees tilt
  textOpacity: number; // 0.1 to 1.0 master caption opacity
  backgroundCornerRadius: number; // 0 to 1.0 factor of fontSize
  shadowColor: string;
  shadowBlur: number;
  letterSpacing: number; // extra pixels
  shadowOffsetX: number; // in pixels
  shadowOffsetY: number; // in pixels
  isBold: boolean;
  isItalic: boolean;
  highlightTriggerWords: string; // comma-separated trigger list
  /**
   * Karaoke: light up the word being spoken. "color" recolours it,
   * "box" puts a rounded box behind it. Default "off".
   */
  activeWordMode?: ActiveWordMode;
  activeWordColor?: string; // default: highlightColor
  /** colour the punchiest word of each caption (numbers, strong words) */
  autoKeywords?: boolean;
  /** show a matching emoji above captions that have one (💰 for money…) */
  autoEmoji?: boolean;
  backgroundPaddingX: number; // horizontal padding as factor of font size
  backgroundPaddingY: number; // vertical padding as factor of font size
  textAlignment: "left" | "center" | "right";
  // Transition and text animations
  animationType: AnimationType;
  animationDuration: number; // in seconds (e.g., 0.18s to 0.40s)
  exitTransition: boolean; // whether to smoothly shrink/fade before end
  exitType?: ExitType; // default "shrink"
  // Sound effects (played in preview, mixed into video exports, added as
  // audio layers in After Effects)
  sfxType?: SfxType; // default "none"
  sfxVolume?: number; // 0 to 1, default 0.6
  sfxMode?: "every" | "keywords"; // every caption, or only highlighted ones
}

export interface VideoMetadata {
  name: string;
  size: number;
  duration: number;
  width: number;
  height: number;
}
