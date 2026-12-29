/**
 * Halves the sample rate of a 16-bit mono WAV of 44.1 kHz or more: speech sounds the same and the
 * file is half the size. Any other file is returned as it is.
 */
export function halveWav(wav: Buffer): Buffer {
  if (wav.length < 44 || wav.toString('latin1', 0, 4) !== 'RIFF' || wav.toString('latin1', 8, 12) !== 'WAVE') return wav;
  let rate = 0;
  let plain = false;
  for (let at = 12; at + 8 <= wav.length; ) {
    const name = wav.toString('latin1', at, at + 4);
    const size = wav.readUInt32LE(at + 4);
    const start = at + 8;
    if (name === 'fmt ' && start + 16 <= wav.length) {
      rate = wav.readUInt32LE(start + 4);
      plain = wav.readUInt16LE(start) === 1 && wav.readUInt16LE(start + 2) === 1 && wav.readUInt16LE(start + 14) === 16;
    } else if (name === 'data') {
      if (!plain || rate < 44_100) return wav;
      // A streamed file may not know its own length.
      const samples = Math.floor(Math.min(size, wav.length - start) / 4);
      const out = Buffer.alloc(44 + samples * 2);
      out.write('RIFF', 0, 'latin1');
      out.writeUInt32LE(36 + samples * 2, 4);
      out.write('WAVEfmt ', 8, 'latin1');
      out.writeUInt32LE(16, 16);
      out.writeUInt16LE(1, 20);
      out.writeUInt16LE(1, 22);
      out.writeUInt32LE(rate / 2, 24);
      out.writeUInt32LE(rate, 28);
      out.writeUInt16LE(2, 32);
      out.writeUInt16LE(16, 34);
      out.write('data', 36, 'latin1');
      out.writeUInt32LE(samples * 2, 40);
      for (let i = 0; i < samples; i++)
        out.writeInt16LE(Math.round((wav.readInt16LE(start + i * 4) + wav.readInt16LE(start + i * 4 + 2)) / 2), 44 + i * 2);
      return out;
    }
    at = start + size + (size % 2);
  }
  return wav;
}
