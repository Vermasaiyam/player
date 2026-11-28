import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localLanguages, languageTitle } from '@/lib/region';

test('Punjab leads with Punjabi, then Hindi and English, never the main shelf language', () => {
  assert.deepEqual(localLanguages({ country: 'IN', region: 'PB' }, 'in', 'hindi'), ['punjabi', 'english']);
  assert.deepEqual(localLanguages({ country: 'IN', region: 'PB' }, 'in', 'punjabi'), ['hindi', 'english']);
});
test('unknown region still fills the home; abroad gets English', () => {
  assert.deepEqual(localLanguages(null, 'in', 'hindi'), ['english']);
  assert.deepEqual(localLanguages({ country: 'US', region: 'OH' }, 'global', 'english'), []);
  assert.deepEqual(localLanguages({ country: 'US', region: 'OH' }, 'global', null), ['english']);
  assert.equal(languageTitle('tamil'), 'Top Tamil songs');
});
