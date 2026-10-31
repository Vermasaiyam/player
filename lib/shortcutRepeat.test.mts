import assert from 'node:assert/strict';
import test from 'node:test';
import { actsOnRepeat } from './shortcutRepeat.ts';

test('holding a key keeps scrubbing and keeps moving the volume', () => {
  for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'j', 'l', 'L']) {
    assert.equal(actsOnRepeat(k), true, k);
  }
});

test('holding play/pause — or any other shortcut — acts once, not thirty times a second', () => {
  for (const k of [' ', 'k', 'n', 'p', 's', 'r', 'm', 'f', 'v', 'b', 'q', 'Home', 'End', '5']) {
    assert.equal(actsOnRepeat(k), false, k);
  }
});
