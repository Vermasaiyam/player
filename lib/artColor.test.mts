import assert from 'node:assert/strict';
import test from 'node:test';
import { toneFromRgb } from './artColor.ts';

test('artwork tone keeps the hue, clamps saturation, fixes lightness for white text', () => {
  assert.equal(toneFromRgb(200, 40, 40), 'hsl(0 67% 30%)'); // a red cover stays red, not neon
  assert.equal(toneFromRgb(40, 40, 200), 'hsl(240 67% 30%)');
  assert.equal(toneFromRgb(128, 128, 128), 'hsl(0 28% 30%)'); // grey gets a little warmth, never mud
  assert.equal(toneFromRgb(250, 250, 250), 'hsl(0 28% 30%)'); // white never gives white-on-white
});
