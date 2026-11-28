import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaLanguages, localLanguages, languageTitle, localThemes } from '@/lib/region';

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

test('every place gets shelves: a pilgrimage town, a hill state, any country in the world', () => {
  const h = localThemes({ country: 'IN', region: 'UK', city: 'Haridwar' });
  assert.equal(h[0].title, 'Devotional in Haridwar');
  assert.equal(localThemes({ country: 'IN', region: 'PB', city: 'Amritsar' })[0].title, 'Gurbani & shabad in Amritsar');
  assert.equal(localThemes({ country: 'JP', region: '13', city: 'Nara' })[0].title, 'Popular in Japan');
  assert.equal(localThemes({ country: 'US', region: 'TN', city: 'Nashville' })[0].title, 'Sounds of Nashville');
  assert.equal(localThemes({ country: 'IN', region: 'MH', city: 'Pune' })[0].title, 'Popular in Maharashtra');
  assert.deepEqual(localThemes({ country: 'IN', region: 'XX', city: 'Nowhere' }), []);
  assert.deepEqual(localThemes(null), []);
  assert.ok(localThemes({ country: 'BR', region: 'RJ', city: 'Niteroi' })[0].seeds.length > 0);
  assert.equal(localThemes({ country: 'OM', region: '', city: '' })[0].title, 'Popular around Oman', 'no list of its own: the neighbourhood');
  for (const city of ['Kedarnath', 'Badrinath', 'Vaishno Devi', 'Sabarimala', 'Puri', 'Tirupati', 'Pandharpur', 'Guruvayur']) {
    assert.match(localThemes({ country: 'IN', region: 'XX', city })[0].title, /^Devotional in /, city);
  }
  assert.equal(localThemes({ country: 'IN', region: 'MH', city: 'Nanded' })[0].title, 'Gurbani & shabad in Nanded');
  assert.equal(localThemes({ country: 'IN', region: 'RJ', city: 'Ajmer' })[0].title, 'Qawwali in Ajmer');
});

test('inside Uttar Pradesh the west is Haryanvi and the east is Bhojpuri', () => {
  assert.deepEqual(areaLanguages({ country: 'IN', region: 'UP', city: 'Meerut' }), ['haryanvi']);
  assert.deepEqual(areaLanguages({ country: 'IN', region: 'UP', city: 'Gorakhpur' }), ['bhojpuri']);
  assert.deepEqual(areaLanguages({ country: 'IN', region: 'UP', city: 'Lucknow' }), [], 'the middle is Hindi');
  assert.deepEqual(areaLanguages({ country: 'IN', region: 'BR', city: 'Darbhanga' }), [], 'the Maithili belt is Hindi');
  assert.deepEqual(areaLanguages({ country: 'IN', region: 'BR', city: 'Arrah' }), ['bhojpuri']);
  assert.deepEqual(localLanguages({ country: 'IN', region: 'UP', city: 'Noida' }, 'in', 'hindi'), ['haryanvi', 'english']);
  assert.equal(localThemes({ country: 'IN', region: 'UP', city: 'Noida' })[0].title, 'Haryanvi hits near Noida');
  assert.equal(localThemes({ country: 'IN', region: 'UP', city: 'Ballia' })[0].title, 'Bhojpuri hits near Ballia');
});
