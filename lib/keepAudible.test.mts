import assert from 'node:assert/strict';
import test from 'node:test';
import { toneWav } from './keepAudible.ts';

const RATE = 8000;
const text = (b: Uint8Array, at: number, n: number) =>
  String.fromCharCode(...b.subarray(at, at + n));

test('the keep-alive tone is a WAV a browser will actually accept', () => {
  const wav = toneWav();
  const b = new Uint8Array(wav);
  const dv = new DataView(wav);

  assert.equal(text(b, 0, 4), 'RIFF');
  assert.equal(text(b, 8, 4), 'WAVE');
  assert.equal(text(b, 12, 4), 'fmt ');
  assert.equal(text(b, 36, 4), 'data');

  // The two lengths in the header are the ones a decoder trusts; getting
  // either wrong gives a file that loads and plays nothing.
  assert.equal(dv.getUint32(4, true), b.length - 8, 'RIFF size counts everything after itself');
  assert.equal(dv.getUint32(40, true), b.length - 44, 'data size counts the samples');

  assert.equal(dv.getUint16(20, true), 1, 'PCM');
  assert.equal(dv.getUint16(22, true), 1, 'mono');
  assert.equal(dv.getUint32(24, true), RATE);
  assert.equal(dv.getUint32(28, true), RATE * 2, 'bytes per second = rate x block align');
  assert.equal(dv.getUint16(32, true), 2, 'block align');
  assert.equal(dv.getUint16(34, true), 16, 'bits per sample');
});

test('the tone is inaudible to a person but not silence to the browser', () => {
  const wav = toneWav();
  const dv = new DataView(wav);
  const frames = (wav.byteLength - 44) / 2;
  assert.equal(frames, RATE, 'exactly one second');

  let peak = 0;
  for (let i = 0; i < frames; i++) peak = Math.max(peak, Math.abs(dv.getInt16(44 + i * 2, true)));

  // Digital silence loses the anti-freeze exemption; anything audible is a
  // hum in the listener's music. Both failures are silent, so pin both ends.
  assert.ok(peak > 0, 'not digital silence');
  assert.ok(peak < 100, `far below anything hearable, got ${peak}`);

  // A whole number of cycles, or the loop clicks once a second for as long as
  // the music plays. 8000 frames at 60Hz is exactly 60 of them.
  assert.equal((frames * 60) % RATE, 0, 'whole cycles, so the loop point is seamless');
  assert.equal(dv.getInt16(44, true), 0, 'and it starts on the zero crossing');
});
