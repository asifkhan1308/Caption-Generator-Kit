/**
 * Builds the timeline audio of a Premiere Pro sequence in the panel: decodes
 * each audio clip's source file (WAV, MP3, AAC/MP4, MOV, M4A, FLAC, OGG…)
 * at 16 kHz and mixes the used parts at their timeline positions.
 */

export interface PremiereAudioClip {
  path: string;
  /** timeline start/end, seconds */
  start: number;
  end: number;
  /** position in the source file where the clip begins, seconds */
  inPoint: number;
  speed: number;
}

export const RATE = 16000;

type Decode = (bytes: ArrayBuffer) => Promise<Float32Array>;

/** Decodes any format the panel's browser can play, straight to 16 kHz mono. */
export const browserDecode: Decode = async (bytes) => {
  const Ctx = (window as any).OfflineAudioContext || (window as any).webkitOfflineAudioContext;
  const ctx = new Ctx(1, 1, RATE);
  const buf: AudioBuffer = await new Promise((resolve, reject) =>
    ctx.decodeAudioData(bytes, resolve, (e: any) => reject(e || new Error("decode failed")))
  );
  if (buf.numberOfChannels === 1) return buf.getChannelData(0);
  const out = new Float32Array(buf.length);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < d.length; i++) out[i] += d[i] / buf.numberOfChannels;
  }
  return out;
};

/**
 * Mixes the clips into one 16 kHz track `duration` seconds long. Files that
 * can't be read are listed in `failed` instead of stopping the whole job.
 */
export async function mixTimeline(
  clips: PremiereAudioClip[],
  duration: number,
  readFile: (path: string) => ArrayBuffer,
  decode: Decode = browserDecode,
  onProgress?: (done: number, total: number) => void
): Promise<{ audio: Float32Array; failed: string[] }> {
  const end = Math.min(duration, Math.max(0, ...clips.map((c) => c.end)));
  const out = new Float32Array(Math.max(1, Math.ceil(end * RATE)));
  const sources = new Map<string, Float32Array | null>();
  const failed: string[] = [];
  const paths = [...new Set(clips.map((c) => c.path))];

  for (let i = 0; i < paths.length; i++) {
    onProgress?.(i, paths.length);
    try {
      sources.set(paths[i], await decode(readFile(paths[i])));
    } catch {
      sources.set(paths[i], null);
      failed.push(paths[i]);
    }
  }
  onProgress?.(paths.length, paths.length);

  // Several overlapping clips are averaged so the mix doesn't clip.
  const weight = new Uint8Array(out.length);
  for (const clip of clips) {
    const src = sources.get(clip.path);
    if (!src) continue;
    const speed = clip.speed > 0 ? clip.speed : 1;
    const from = Math.max(0, Math.floor(clip.start * RATE));
    const to = Math.min(out.length, Math.floor(clip.end * RATE));
    for (let i = from; i < to; i++) {
      const s = Math.floor((clip.inPoint + ((i - from) / RATE) * speed) * RATE);
      if (s < 0 || s >= src.length) continue;
      out[i] += src[s];
      weight[i]++;
    }
  }
  for (let i = 0; i < out.length; i++) if (weight[i] > 1) out[i] /= weight[i];
  return { audio: out, failed };
}
