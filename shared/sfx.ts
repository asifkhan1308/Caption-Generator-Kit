/**
 * Caption sound effects, synthesized in code: no audio files to license,
 * host or ship. The same function feeds the browser preview/export (as an
 * AudioBuffer) and the After Effects script (as an embedded WAV), so both
 * sound identical. Output is deterministic: same type in, same samples out.
 */
export type SfxType = "none" | "pop" | "click" | "whoosh" | "ding" | "boom" | "glitch";

export const SFX_OPTIONS: { value: SfxType; label: string }[] = [
  { value: "none", label: "No sound" },
  { value: "pop", label: "Pop" },
  { value: "click", label: "Click" },
  { value: "whoosh", label: "Whoosh" },
  { value: "ding", label: "Ding" },
  { value: "boom", label: "Boom" },
  { value: "glitch", label: "Glitch" },
];

export const SFX_TYPES: SfxType[] = SFX_OPTIONS.map((o) => o.value).filter((v) => v !== "none");

/** Seeded PRNG (mulberry32) so noise-based sounds never change. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Synthesize a sound effect as mono float samples in [-1, 1]. */
export function synthesizeSfx(type: SfxType, sampleRate = 44100): Float32Array {
  const sr = sampleRate;
  const lengths: Record<SfxType, number> = {
    none: 0, pop: 0.14, click: 0.05, whoosh: 0.42, ding: 0.9, boom: 0.75, glitch: 0.22,
  };
  const n = Math.round((lengths[type] ?? 0) * sr);
  const out = new Float32Array(n);
  if (!n) return out;
  const rand = rng(0xc0ffee + type.length * 7919);
  let phase = 0;

  switch (type) {
    case "pop": {
      // Fast downward pitch sweep with a short noise transient.
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const f = 180 + 900 * Math.exp(-t * 45);
        phase += (2 * Math.PI * f) / sr;
        const body = Math.sin(phase) * Math.exp(-t * 32);
        const tick = (rand() * 2 - 1) * Math.exp(-t * 400) * 0.5;
        out[i] = body + tick;
      }
      break;
    }
    case "click": {
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        phase += (2 * Math.PI * 2400) / sr;
        out[i] = Math.sin(phase) * Math.exp(-t * 160) + (rand() * 2 - 1) * Math.exp(-t * 900) * 0.6;
      }
      break;
    }
    case "whoosh": {
      // Noise through a resonant band-pass whose centre sweeps up then down.
      let low = 0, band = 0;
      for (let i = 0; i < n; i++) {
        const x = i / n;
        const fc = 300 + 2600 * Math.sin(Math.PI * x);
        const f = 2 * Math.sin((Math.PI * fc) / sr);
        const q = 0.35;
        const noise = rand() * 2 - 1;
        const high = noise - low - q * band;
        band += f * high;
        low += f * band;
        const env = Math.pow(Math.sin(Math.PI * Math.min(1, x * 1.15)), 2);
        out[i] = band * env * 1.6;
      }
      break;
    }
    case "ding": {
      const partials: [number, number, number][] = [
        [1318.5, 1, 5.5], [2637, 0.35, 8], [3955.5, 0.12, 11], [1975.5, 0.18, 7],
      ];
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        let v = 0;
        for (const [f, a, d] of partials) v += a * Math.sin(2 * Math.PI * f * t) * Math.exp(-t * d);
        const attack = Math.min(1, t / 0.003);
        out[i] = v * attack;
      }
      break;
    }
    case "boom": {
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const f = 38 + 110 * Math.exp(-t * 18);
        phase += (2 * Math.PI * f) / sr;
        lp += 0.05 * ((rand() * 2 - 1) - lp);
        const sub = Math.sin(phase) * Math.exp(-t * 5.5);
        const thump = lp * Math.exp(-t * 25) * 3;
        out[i] = Math.tanh((sub + thump) * 1.6);
      }
      break;
    }
    case "glitch": {
      // Stepped square-wave bleeps with bit crushing.
      const step = Math.round(sr * 0.018);
      let f = 600;
      for (let i = 0; i < n; i++) {
        if (i % step === 0) f = 200 + rand() * 1800;
        phase += f / sr;
        const sq = phase % 1 < 0.5 ? 1 : -1;
        const gate = rand() > 0.08 ? 1 : 0;
        const env = 1 - i / n;
        out[i] = Math.round(sq * gate * env * 6) / 6 * 0.7;
      }
      break;
    }
  }

  // Normalize to a consistent peak, with 2 ms fades so nothing clicks.
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]));
  const gain = peak > 0 ? 0.89 / peak : 0;
  const fade = Math.max(1, Math.round(sr * 0.002));
  for (let i = 0; i < n; i++) {
    let g = gain;
    if (i < fade && type !== "click" && type !== "pop") g *= i / fade;
    if (i > n - fade) g *= (n - i) / fade;
    out[i] *= g;
  }
  return out;
}

/** Encode mono float samples as a 16-bit PCM WAV file. */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const v = new DataView(bytes.buffer);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, Math.round(s < 0 ? s * 0x8000 : s * 0x7fff), true);
  }
  return bytes;
}

/** Base64 without Buffer/btoa so it works in Node, browsers and workers. */
export function toBase64(bytes: Uint8Array): string {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i], b1 = bytes[i + 1], b2 = bytes[i + 2];
    out += A[b0 >> 2] + A[((b0 & 3) << 4) | ((b1 ?? 0) >> 4)];
    out += i + 1 < bytes.length ? A[((b1 & 15) << 2) | ((b2 ?? 0) >> 6)] : "=";
    out += i + 2 < bytes.length ? A[b2 & 63] : "=";
  }
  return out;
}

/** Should this caption trigger its sound effect? */
export function sfxFires(
  style: { sfxType?: SfxType; sfxMode?: "every" | "keywords" },
  highlighted: boolean
): boolean {
  if (!style.sfxType || style.sfxType === "none") return false;
  return style.sfxMode === "keywords" ? highlighted : true;
}
