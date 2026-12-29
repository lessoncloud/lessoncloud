import assert from 'node:assert/strict';
import test from 'node:test';
import { guessLanguage, speakable, VOICE_PIECE, VOICE_SAMPLES, voiceFor, voicePieces, VOICES } from './voice-text';
import { halveWav } from '../server/api/lib/wav';

test('text is read without marks, links or emoji', () => {
  assert.equal(speakable('## The **cell** 🔬\nSee [this page](https://a.b/c).'), 'The cell. See this page.');
  assert.equal(speakable('- one\n- two'), 'one. two');
});
test('a chosen voice is used only for a language it speaks, and every language has a sample', () => {
  assert.equal(voiceFor('en-IN', 'Kabir'), 'Kabir');
  assert.equal(voiceFor('hi', 'Kabir'), 'Divya');
  assert.equal(voiceFor('en'), 'Mary');
  assert.equal(voiceFor('ms', 'Mary'), undefined);
  assert.deepEqual(Object.keys(VOICE_SAMPLES).sort(), Object.keys(VOICES).sort());
  // One piece each, unchanged by the player, so the server knows it as a free sample.
  for (const text of Object.values(VOICE_SAMPLES)) assert.deepEqual(voicePieces(text), [text]);
});
test('the language is read from the script', () => {
  assert.equal(guessLanguage('कोशिका जीवन की इकाई है (cell).'), 'hi');
  assert.equal(guessLanguage('The word नमस्ते means hello in Hindi.'), 'en');
  assert.equal(guessLanguage(''), 'en');
});
test('pieces keep every word, end at sentences and stay short', () => {
  const text = `${'The nucleus holds DNA. It is large, round and dark. '.repeat(12)}${'word '.repeat(90)}`.trim();
  const pieces = voicePieces(text);
  assert.equal(pieces.join(' '), text);
  assert.ok(pieces.every((p) => p.length > 0 && p.length <= VOICE_PIECE + 1));
  assert.ok(pieces[0]!.length <= 111 && pieces[0]!.endsWith('.'));
  assert.deepEqual(voicePieces('  '), []);
  assert.ok(voicePieces('नमस्ते बच्चों। '.repeat(30))[0]!.endsWith('।'));
  assert.equal(voicePieces('x'.repeat(500)).join(''), 'x'.repeat(500));
});
test('a recording is halved without changing its length in time', () => {
  const wav = Buffer.alloc(44 + 8);
  wav.write('RIFF', 0); wav.writeUInt32LE(44, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(44100, 24); wav.writeUInt32LE(88200, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(8, 40);
  [100, 300, -200, -400].forEach((v, i) => wav.writeInt16LE(v, 44 + i * 2));
  const half = halveWav(wav);
  assert.equal(half.readUInt32LE(24), 22050);
  assert.equal(half.readUInt32LE(40), 4);
  assert.deepEqual([half.readInt16LE(44), half.readInt16LE(46)], [200, -300]);
  const other = Buffer.from('not a wav');
  assert.equal(halveWav(other), other);
});
