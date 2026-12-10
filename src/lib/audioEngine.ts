/**
 * One shared Web Audio graph for the whole app.
 *
 * A media element can be wired into Web Audio only once per lifetime
 * (createMediaElementSource throws the second time), and once wired its sound
 * only plays through that AudioContext. So the context and the element's
 * source node are created once and never closed; each export just records
 * from the same MediaStreamDestination. Caption sound effects go through the
 * same graph, which means they're heard in the preview and mixed into exports.
 *
 *   <video> ──┐
 *             ├──> speakers
 *   SFX bus ──┴──> recording destination ──> MediaRecorder
 */
import { synthesizeSfx, type SfxType } from "../../shared/sfx";

let ctx: AudioContext | null = null;
let recordDest: MediaStreamAudioDestinationNode | null = null;
let sfxBus: GainNode | null = null;
const sources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();
const buffers = new Map<SfxType, AudioBuffer>();

function context(): AudioContext {
  if (!ctx) {
    const Ctor = window.AudioContext || (window as any).webkitAudioContext;
    ctx = new Ctor() as AudioContext;
    recordDest = ctx.createMediaStreamDestination();
    sfxBus = ctx.createGain();
    sfxBus.connect(ctx.destination);
    sfxBus.connect(recordDest);
  }
  return ctx;
}

/** Call from a user gesture (play, export) so the browser lets audio start. */
export async function resumeAudio(): Promise<void> {
  const c = context();
  if (c.state === "suspended") {
    try {
      await c.resume();
    } catch {
      // autoplay policy: will resume on the next gesture
    }
  }
}

/**
 * Route a media element through the shared graph (idempotent) and return the
 * audio stream to record. Returns null if Web Audio is unavailable.
 */
export function attachMedia(el: HTMLMediaElement): MediaStream | null {
  try {
    const c = context();
    if (!sources.has(el)) {
      const src = c.createMediaElementSource(el);
      src.connect(c.destination);
      src.connect(recordDest!);
      sources.set(el, src);
    }
    return recordDest!.stream;
  } catch (err) {
    console.warn("Web Audio unavailable; exporting without sound.", err);
    return null;
  }
}

/** Play a caption sound effect now (heard live and captured by exports). */
export function playSfx(type: SfxType | undefined, volume = 0.6): void {
  if (!type || type === "none" || volume <= 0) return;
  try {
    const c = context();
    if (c.state !== "running") return; // no gesture yet: stay silent
    let buf = buffers.get(type);
    if (!buf) {
      const samples = synthesizeSfx(type, c.sampleRate);
      buf = c.createBuffer(1, samples.length, c.sampleRate);
      buf.getChannelData(0).set(samples);
      buffers.set(type, buf);
    }
    const node = c.createBufferSource();
    node.buffer = buf;
    const gain = c.createGain();
    gain.gain.value = Math.max(0, Math.min(1, volume));
    node.connect(gain);
    gain.connect(sfxBus!);
    node.start();
  } catch (err) {
    console.warn("Could not play sound effect", err);
  }
}
