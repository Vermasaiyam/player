import assert from 'node:assert/strict';
import test from 'node:test';
import { addRecentSearch, MAX_RECENT_SEARCHES, removeRecentSearch } from './searchHistory.ts';

test('newest first, one per term regardless of case, blank ignored', () => {
  let l = addRecentSearch([], 'dhurandar');
  l = addRecentSearch(l, 'arijit');
  l = addRecentSearch(l, ' Dhurandar ');
  assert.deepEqual(l, ['Dhurandar', 'arijit']);
  assert.deepEqual(addRecentSearch(l, '   '), l);
});

test('capped at twelve, oldest dropped', () => {
  let l: string[] = [];
  for (let i = 0; i < MAX_RECENT_SEARCHES + 3; i++) l = addRecentSearch(l, `q${i}`);
  assert.equal(l.length, MAX_RECENT_SEARCHES);
  assert.equal(l[0], `q${MAX_RECENT_SEARCHES + 2}`);
  assert.ok(!l.includes('q0'));
});

test('remove takes one term out', () => {
  assert.deepEqual(removeRecentSearch(['a', 'b'], 'a'), ['b']);
});
