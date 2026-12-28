/**
 * Client-side audio decoding: turns a video or audio file into the 16 kHz mono
 * samples that Whisper expects. Nothing is uploaded.
 */

export async function decodeTo16kMono(
  file: Blob | File,
  onProgress?: (stage: string, progress: number) => void
): Promise<{ pcm: Float32Array; duration: number }> {
  onProgress?.("Reading file data...", 10);
  const fileArrayBuffer = await file.arrayBuffer();

  onProgress?.("Decoding audio tracks...", 30);
  const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
  const originalCtx = new AudioContextClass();

  let decodedBuffer: AudioBuffer;
  try {
    decodedBuffer = await originalCtx.decodeAudioData(fileArrayBuffer);
  } catch (err) {
    console.warn("Audio decode failed", err);
    throw new Error("Could not decode audio from the uploaded video. Please verify that the file is not corrupted and contains a valid audio track.");
  } finally {
    await originalCtx.close();
  }

  const duration = decodedBuffer.duration;
  const targetSampleRate = 16000;

  onProgress?.("Resampling audio to 16kHz...", 60);
  // OfflineAudioContext downmixes to mono and resamples in one fast pass.
  const offlineCtx = new OfflineAudioContext(1, Math.max(1, Math.floor(targetSampleRate * duration)), targetSampleRate);
  const bufferSource = offlineCtx.createBufferSource();
  bufferSource.buffer = decodedBuffer;
  bufferSource.connect(offlineCtx.destination);
  bufferSource.start();
  const resampledBuffer = await offlineCtx.startRendering();

  return { pcm: resampledBuffer.getChannelData(0), duration };
}
