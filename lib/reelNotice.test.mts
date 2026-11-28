import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newReels, reelNotice } from '@/lib/reelNotice';

const R = (url: string, extra = {}) => ({ kind: 'video', url, ...extra });

test('only a file the feed never had counts as a new reel', () => {
  const prev = { reels: { enabled: true, items: [R('a'), R('b', { active: false })] } };
  const next = { reels: { enabled: true, items: [R('c'), R('a'), R('b'), R('d', { active: false }), { kind: 'builtin', url: '' }] } };
  assert.deepEqual(newReels(prev, next).map((i) => i.url), ['c']);
});

test('nothing is announced while the feed is off, or when nothing was added', () => {
  const items = [R('a')];
  assert.deepEqual(newReels({ reels: { items } }, { reels: { enabled: false, items: [R('z')] } }), []);
  assert.deepEqual(newReels({ reels: { items } }, { reels: { enabled: true, items } }), []);
  assert.deepEqual(newReels(null, { reels: { enabled: true, items: [R('q')] } }).length, 1);
});

test('the notice names one reel, counts several, and opens Spotlight', () => {
  const one = reelNotice([R('a', { title: 'Diwali offer', subtitle: 'Ends Sunday' })], 'Spotlight', 'https://x.test/');
  assert.equal(one.title, 'Diwali offer');
  assert.equal(one.body, 'Ends Sunday');
  assert.equal(one.link, 'https://x.test/spotlight');
  assert.equal(reelNotice([R('a'), R('b')], 'Spotlight', 'https://x.test').title, '2 new reels in Spotlight');
  assert.equal(reelNotice([R('a')], '', 'https://x.test').title, 'New in Spotlight');
});
