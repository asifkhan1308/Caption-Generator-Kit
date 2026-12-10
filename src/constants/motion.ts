import type { AnimationType, ExitType } from "../types";

/** Entrance animations and exit transitions, shared by the web app and the AE panel. */
export const ANIMATION_OPTIONS: {
  value: AnimationType;
  label: string;
  desc: string;
}[] = [
  { value: "pop", label: "Spring Pop", desc: "Elastic spring overshoot" },
  { value: "bounce", label: "Bounce Drop", desc: "Multi-stage rebound" },
  { value: "slide-up", label: "Smooth Rise", desc: "Upward cubic ease-out" },
  { value: "slide-down", label: "Slide Down", desc: "Top-down smooth drop" },
  { value: "fade-scale", label: "Dissolve Scale", desc: "Cinematic zoom & fade" },
  { value: "blur-reveal", label: "Blur Reveal", desc: "Soft focus pull" },
  { value: "pulse-glow", label: "Luminous Pulse", desc: "Oscillating aura wave" },
  { value: "kinetic-zoom", label: "Kinetic Snap", desc: "1.45× beat impact" },
  { value: "typewriter", label: "Typewriter", desc: "Progressive character reveal" },
  { value: "whip-pan", label: "Whip Pan", desc: "High-velocity horizontal slide" },
  { value: "swing", label: "Pendulum Swing", desc: "Damped rotation settle" },
  { value: "slam", label: "Impact Slam", desc: "Drops in huge, squashes on hit" },
  { value: "shake", label: "Hype Shake", desc: "Decaying camera-shake jitter" },
  { value: "flip", label: "Flip Up", desc: "Vertical card flip with overshoot" },
  { value: "spin-in", label: "Spin In", desc: "Half-turn spin while growing" },
  { value: "slide-left", label: "Slide Left", desc: "Glides in from the right" },
  { value: "slide-right", label: "Slide Right", desc: "Glides in from the left" },
  { value: "glitch", label: "Glitch", desc: "RGB split digital jitter" },
  { value: "elastic", label: "Rubber Band", desc: "Elastic wobble settle" },
  { value: "none", label: "Direct Cut", desc: "Instant frame switch" },
];

export const EXIT_OPTIONS: { value: ExitType; label: string }[] = [
  { value: "shrink", label: "Shrink" },
  { value: "fade", label: "Fade" },
  { value: "slide-down", label: "Drop" },
  { value: "blur", label: "Blur" },
  { value: "pop-out", label: "Pop Out" },
];
