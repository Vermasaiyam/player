import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeArtStore, encodeArtStore } from './artStore.ts';

test('artist covers read back exactly as they were written', () => {
  const m = { 'arijit singh': 'https://art/a.jpg', divine: 'https://art/d.jpg' };
  assert.deepEqual(decodeArtStore(encodeArtStore(m)), m);
});

test('blank, missing and broken values never become covers', () => {
  assert.deepEqual(decodeArtStore(null), {});
  assert.deepEqual(decodeArtStore(''), {});
  assert.deepEqual(decodeArtStore('not json'), {});
  assert.deepEqual(decodeArtStore('[1,2,3]'), {});
  assert.deepEqual(decodeArtStore(JSON.stringify({ a: '', b: 7, c: 'https://art/c.jpg' })), {
    c: 'https://art/c.jpg',
  });
});

test('the store stops growing: only the most recent artists are kept', () => {
  const many: Record<string, string> = {};
  for (let i = 0; i < 400; i++) many['artist' + i] = 'https://art/' + i + '.jpg';
  const kept = decodeArtStore(encodeArtStore(many));
  assert.equal(Object.keys(kept).length, 300);
  assert.ok(kept['artist399']);
  assert.ok(!kept['artist0']);
});
