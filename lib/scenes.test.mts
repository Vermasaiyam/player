import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENES, SCENE_HOLD_MS, SCENE_FADE_MS, nextSceneIndex } from './scenes.ts';

test('every room is complete and in range', () => {
  assert.ok(SCENES.length > 0);
  for (const s of SCENES) {
    assert.match(s.src, /^\/cover_image\d+\.webp$/, `${s.id} src`);
    assert.ok(s.opacity > 0 && s.opacity <= 1, `${s.id} opacity`);
    assert.ok(s.solid >= 0 && s.solid <= 100, `${s.id} solid`);
    assert.ok(s.label.length > 0, `${s.id} label`);
  }
});

test('ids are unique — they key the React list and any future picker', () => {
  assert.equal(new Set(SCENES.map((s) => s.id)).size, SCENES.length);
});

test('a brighter room is always the fainter one', () => {
  // The opacities encode measured luminance (21.3, 32.5, 46.4). If someone
  // re-tunes one by eye and breaks the ordering, the daylit room starts
  // shouting over the text again.
  const [baithak, chhat, riyaz] = SCENES;
  assert.ok(baithak.opacity > chhat.opacity);
  assert.ok(chhat.opacity > riyaz.opacity);
});

test('a brighter-edged room fades sooner', () => {
  const solids = SCENES.map((s) => s.solid);
  assert.deepEqual(solids, [...solids].sort((a, b) => b - a));
});

test('the fade fits comfortably inside the hold', () => {
  assert.ok(SCENE_FADE_MS * 4 < SCENE_HOLD_MS);
});

test('rotation wraps and never leaves the table', () => {
  assert.equal(nextSceneIndex(0), 1);
  assert.equal(nextSceneIndex(SCENES.length - 1), 0);
  for (let i = 0; i < SCENES.length; i++) {
    const n = nextSceneIndex(i);
    assert.ok(n >= 0 && n < SCENES.length);
  }
  assert.equal(nextSceneIndex(0, 0), 0); // empty table must not divide by zero
});
