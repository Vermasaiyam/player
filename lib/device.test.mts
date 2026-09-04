import assert from 'node:assert/strict';
import test from 'node:test';
import { modestDevice } from './device.ts';

/**
 * Getting this wrong is invisible: nothing errors, the app simply loses every
 * colour it has. It did exactly that in Safari, Firefox and Brave for months.
 */

test('a browser that will not say is never called a small device', () => {
  // Safari and Firefox have never shipped `deviceMemory`; Brave removes it as a
  // fingerprinting surface. All three arrive here as 0.
  assert.equal(modestDevice(8, 0), false, 'no memory reading, plenty of cores');
  assert.equal(modestDevice(0, 0), false, 'neither reading available');
  assert.equal(modestDevice(0, 8), false, 'no core count, plenty of memory');
  assert.equal(modestDevice(4, 0), false, 'few cores, but memory unknown — not enough to act on');
});

test('a device that really is small is still recognised', () => {
  assert.equal(modestDevice(4, 2), true);
  assert.equal(modestDevice(2, 1), true);
  assert.equal(modestDevice(4, 4), true);
});

test('a capable device is left alone', () => {
  assert.equal(modestDevice(8, 8), false);
  assert.equal(modestDevice(12, 8), false);
  // `deviceMemory` is capped at 8 and rounded down, so a 6GB phone says 4 —
  // which is why one low reading on its own must not decide this.
  assert.equal(modestDevice(8, 4), false);
});

test('a cheap phone with many weak cores is recognised by its memory alone', () => {
  // The gap this closes: budget Android chips ship eight small cores and report
  // 8, so the both-signals rule called a 2GB phone capable and handed it the
  // full 3D backdrop.
  assert.equal(modestDevice(8, 2), true, '8 cores but 2GB — an entry-level phone');
  assert.equal(modestDevice(8, 1), true);
  assert.equal(modestDevice(6, 0.5), true);
  // Still not evidence when the browser declined to say.
  assert.equal(modestDevice(8, 0), false);
});
