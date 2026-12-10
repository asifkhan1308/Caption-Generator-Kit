/**
 * Reads the duration of a PCM WAV from its header.
 * @param head   the first ~150 bytes of the file
 * @param totalBytes total decoded size of the file
 */
export function wavDurationSeconds(head: Buffer, totalBytes: number): number | null {
  if (head.length < 44) return null;
  if (head.toString("ascii", 0, 4) !== "RIFF" || head.toString("ascii", 8, 12) !== "WAVE") return null;

  let offset = 12;
  let byteRate = 0;
  while (offset + 8 <= head.length) {
    const id = head.toString("ascii", offset, offset + 4);
    const size = head.readUInt32LE(offset + 4);
    if (id === "fmt ") {
      if (offset + 16 > head.length) return null;
      byteRate = head.readUInt32LE(offset + 16);
    } else if (id === "data") {
      if (!byteRate) return null;
      // Meter the audio actually uploaded, not the header's claim: a header
      // can't under-report to dodge limits, and streaming writers (ffmpeg to a
      // pipe, some recorders) put a 0xFFFFFFFF placeholder that would
      // otherwise read as hours.
      const dataBytes = Math.max(0, totalBytes - (offset + 8));
      return dataBytes / byteRate;
    }
    offset += 8 + size + (size % 2);
  }
  return null;
}
