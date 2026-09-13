import assert from 'node:assert/strict';
import test from 'node:test';
import { dailyMixId, dailyMixOrder, dailyMixTitle, isDailyMix } from './dailyMix.ts';

test('a mix id is stable, readable, and never collides on an empty slug', () => {
  assert.equal(dailyMixId('Arijit Singh'), 'mehfil:mix:arijit-singh');
  assert.equal(dailyMixId('  arijit  SINGH '), 'mehfil:mix:arijit-singh');
  assert.equal(dailyMixId('A.R. Rahman'), 'mehfil:mix:a-r-rahman');
  const a = dailyMixId('अरिजीत सिंह');
  const b = dailyMixId('श्रेया घोषाल');
  assert.ok(a.startsWith('mehfil:mix:') && a.length > 'mehfil:mix:'.length);
  assert.notEqual(a, b);
  assert.ok(isDailyMix(a));
  assert.ok(!isDailyMix('mehfil:mixes'));
  assert.equal(dailyMixTitle(' Arijit Singh '), 'Daily Mix · Arijit Singh');
});

test('the order holds for a day, changes the next, and keeps every song', () => {
  const songs = Array.from({ length: 12 }, (_, i) => `s${i}`);
  const today = dailyMixOrder(songs, 'Arijit Singh', 20_000);
  assert.deepEqual(today, dailyMixOrder(songs, 'Arijit Singh', 20_000));
  assert.deepEqual([...today].sort(), [...songs].sort());
  assert.notDeepEqual(today, dailyMixOrder(songs, 'Arijit Singh', 20_001));
  // Two artists on the same day do not share an order either.
  assert.notDeepEqual(today, dailyMixOrder(songs, 'Diljit Dosanjh', 20_000));
});
