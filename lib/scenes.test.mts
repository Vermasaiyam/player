import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SCENES,
  soothingOrder,
  SCENE_HOLD_MS,
  SCENE_FADE_MS,
  nextSceneIndex,
  sceneOpacity,
  sceneSolid,
} from './scenes.ts';

test('every room is complete, and its measurements are plausible', () => {
  assert.ok(SCENES.length > 0);
  for (const s of SCENES) {
    assert.match(s.src, /^\/cover_image\d+\.webp$/, `${s.id} src`);
    assert.ok(s.label.length > 0, `${s.id} label`);
    // 0-255 luminance. A 0 mean would be a black rectangle; anything near 255
    // would be a white one. Either means the measurement was not run.
    assert.ok(s.mean > 1 && s.mean < 200, `${s.id} mean ${s.mean}`);
    assert.ok(s.edge >= 0 && s.edge < 200, `${s.id} edge ${s.edge}`);
  }
});

test('ids and sources are unique', () => {
  assert.equal(new Set(SCENES.map((s) => s.id)).size, SCENES.length);
  assert.equal(new Set(SCENES.map((s) => s.src)).size, SCENES.length);
});

test('a brighter painting always ends up fainter', () => {
  // Compared by MEASUREMENT, not by position: the table is ordered to alternate
  // night and day, so it is deliberately not sorted by brightness.
  const byMean = [...SCENES].sort((a, b) => a.mean - b.mean);
  for (let i = 1; i < byMean.length; i++) {
    assert.ok(
      sceneOpacity(byMean[i].mean) <= sceneOpacity(byMean[i - 1].mean),
      `${byMean[i].id} is brighter than ${byMean[i - 1].id} but not fainter`,
    );
  }
});

test('a brighter edge always fades sooner', () => {
  const byEdge = [...SCENES].sort((a, b) => a.edge - b.edge);
  for (let i = 1; i < byEdge.length; i++) {
    assert.ok(sceneSolid(byEdge[i].edge) <= sceneSolid(byEdge[i - 1].edge));
  }
});

test('the reference room still resolves to what it was tuned to', () => {
  // 0.58 at mean 21.3 is the one judgement call every other room is scaled
  // against. If this drifts, all six change at once.
  assert.equal(sceneOpacity(21.3), 0.58);
});

test('opacity stays inside its bounds, however extreme the painting', () => {
  assert.equal(sceneOpacity(1e6), 0.15); // a white page
  assert.equal(sceneOpacity(0.001), 0.58); // pitch black, capped at reference
  assert.equal(sceneOpacity(0), 0.15); // unmeasured
  assert.equal(sceneOpacity(-5), 0.15); // nonsense
  assert.ok(!Number.isNaN(sceneOpacity(NaN)));
});

test('fade depth stays inside its bounds', () => {
  assert.equal(sceneSolid(0), 60); // edges already black: no fade needed
  assert.equal(sceneSolid(8), 60);
  assert.equal(sceneSolid(1e6), 28); // a lit window at the frame
  for (const s of SCENES) {
    const v = sceneSolid(s.edge);
    assert.ok(v >= 28 && v <= 60, `${s.id} solid ${v}`);
  }
});

test('the fade fits comfortably inside the hold', () => {
  assert.ok(SCENE_FADE_MS * 4 < SCENE_HOLD_MS);
});

test('rotation wraps, and visits every room before repeating', () => {
  const seen = new Set<number>();
  let i = 0;
  for (let n = 0; n < SCENES.length; n++) {
    seen.add(i);
    i = nextSceneIndex(i);
  }
  assert.equal(seen.size, SCENES.length);
  assert.equal(i, 0, 'a full cycle returns to the first room');
  assert.equal(nextSceneIndex(0, 0), 0); // empty table must not divide by zero
});

// ── The rotation order ──────────────────────────────────────────────────────
// Rotation is a loop, so the wrap from last back to first is a step like any
// other, and the thing that tires eyes is a big jump in brightness.

/** Every brightness step around the cycle, including the wrap. */
function jumps(rooms: { mean: number }[]): number[] {
  return rooms.map((r, i) => Math.abs(rooms[(i + 1) % rooms.length].mean - r.mean));
}

function worstJump(rooms: { mean: number }[]): number {
  return Math.max(...jumps(rooms));
}

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  const out: T[][] = [];
  items.forEach((item, i) => {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const tail of permutations(rest)) out.push([item, ...tail]);
  });
  return out;
}

test('the shown order is exactly the rooms, once each', () => {
  assert.equal(SCENES.length, new Set(SCENES.map((s) => s.id)).size);
  assert.deepEqual(
    [...SCENES].map((s) => s.id).sort(),
    [...soothingOrder(SCENES)].map((s) => s.id).sort(),
  );
});

test('it opens on the dimmest room', () => {
  const dimmest = [...SCENES].sort((a, b) => a.mean - b.mean)[0];
  assert.equal(SCENES[0].id, dimmest.id);
});

test('no order of these rooms is gentler than the one shown', () => {
  // Brute force. The claim is that soothingOrder minimises the LARGEST jump, so
  // prove it against every alternative rather than trusting the reasoning.
  if (SCENES.length > 8) return; // 9! and up is not worth the seconds
  const best = Math.min(...permutations(SCENES).map(worstJump));
  assert.equal(
    worstJump(SCENES),
    best,
    `shown order jumps ${worstJump(SCENES).toFixed(1)}, best possible is ${best.toFixed(1)}`,
  );
});

test('it beats the two orders that look reasonable and are not', () => {
  const sortedWithWrap = [...SCENES].sort((a, b) => a.mean - b.mean);
  // Alternating dark/bright — what this used to do, to make consecutive rooms
  // feel distinct. That is the flicker, not the cure.
  const alternating = (() => {
    const asc = [...SCENES].sort((a, b) => a.mean - b.mean);
    const dark = asc.slice(0, Math.ceil(asc.length / 2));
    const light = asc.slice(Math.ceil(asc.length / 2));
    return dark.flatMap((d, i) => (light[i] ? [d, light[i]] : [d]));
  })();
  assert.ok(worstJump(SCENES) < worstJump(sortedWithWrap));
  assert.ok(worstJump(SCENES) <= worstJump(alternating));
});

test('soothingOrder survives degenerate tables', () => {
  assert.deepEqual(soothingOrder([]), []);
  const one = [{ id: 'a', src: '/a.webp', label: 'A', mean: 10, edge: 1 }];
  assert.deepEqual(soothingOrder(one), one);
  // All equally bright: any order is fine, but it must still be a permutation.
  const flat = [10, 10, 10].map((mean, i) => ({
    id: `r${i}`,
    src: `/r${i}.webp`,
    label: `R${i}`,
    mean,
    edge: 1,
  }));
  assert.equal(soothingOrder(flat).length, 3);
  assert.equal(worstJump(soothingOrder(flat)), 0);
});

test('soothingOrder does not mutate what it is given', () => {
  const before = SCENES.map((s) => s.id);
  soothingOrder(SCENES);
  assert.deepEqual(SCENES.map((s) => s.id), before);
});
