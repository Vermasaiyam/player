import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reachedEnd } from './trackEnd.ts';
import { startOnReady } from './startOnReady.ts';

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

// ── What a finished load is allowed to do ────────────────────────────────────

test('a source that is ready for the track we are on, and wanted, plays', () => {
  assert.equal(startOnReady({ wantId: 'a', readyId: 'a', wantPlaying: true }), true);
});

test('a pause pressed DURING the load is not undone when it finishes', () => {
  // The transport is live across a switch, so this press is real and must
  // stick: the old code replayed the autoplay the load started with.
  assert.equal(startOnReady({ wantId: 'a', readyId: 'a', wantPlaying: false }), false);
});

test('an abandoned track that resolves late never starts over the new one', () => {
  assert.equal(startOnReady({ wantId: 'b', readyId: 'a', wantPlaying: true }), false);
});
