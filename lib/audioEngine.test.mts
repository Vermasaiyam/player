import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reachedEnd } from './trackEnd.ts';

test('the finite element duration is used when present', () => {
  assert.equal(reachedEnd(180, 200, 179.8), true); // within 0.35 of 180
  assert.equal(reachedEnd(180, 200, 178), false); // still 2s of real audio left
});

test('the queue length stands in when the stream reports no duration', () => {
  assert.equal(reachedEnd(Infinity, 200, 199.9), true);
  assert.equal(reachedEnd(NaN, 200, 199.9), true);
  assert.equal(reachedEnd(Infinity, 200, 150), false);
});

test('never fires without any known end', () => {
  assert.equal(reachedEnd(Infinity, undefined, 999), false);
  assert.equal(reachedEnd(0, 0, 999), false);
});

test('a resume-seek to duration-1 does NOT count as the end', () => {
  // createAudioPlayer clamps an engine-swap resume to duration-1; that must sit
  // below the 0.35s threshold or the swap would advance instead of resume.
  assert.equal(reachedEnd(180, undefined, 179), false);
});
