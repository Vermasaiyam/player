import assert from 'node:assert/strict';
import test from 'node:test';
import { windowStart } from './nowPlayingWindow.ts';

/**
 * The window shown on home starts at the song playing — forty minutes into a
 * list, the top of the playlist is the least useful thing to be shown — and
 * pulls back at the end so the box never renders half empty. Kept in step with
 * the app's test/now_playing_shelf_test.dart.
 */
const start = (index: number, length: number) => windowStart(index, length, 6);

test('starts at the song playing', () => {
  assert.equal(start(0, 25), 0);
  assert.equal(start(7, 25), 7);
});

test('pulls back at the end so six rows still fit', () => {
  assert.equal(start(24, 25), 19);
  assert.equal(start(20, 25), 19);
});

test('a list shorter than the window always starts at the top', () => {
  assert.equal(start(0, 3), 0);
  assert.equal(start(2, 3), 0);
  assert.equal(start(5, 6), 0);
});

test('a single track', () => {
  assert.equal(start(0, 1), 0);
});
