import assert from 'node:assert/strict';
import test from 'node:test';
import { bundleSourceUrl } from './bundleSource.ts';

/** Every kind of saved list survives "share all": as a URL, or as songs. */
test('imports and Spotify URIs travel as they are', () => {
  assert.equal(bundleSourceUrl({ list: 'https://www.jiosaavn.com/album/x/abc', source: 'import' }),
    'https://www.jiosaavn.com/album/x/abc');
  assert.equal(bundleSourceUrl({ list: 'spotify:playlist:37i9dQZF1DXcBWIGoYBM5M', source: 'spotify' }),
    'spotify:playlist:37i9dQZF1DXcBWIGoYBM5M');
});

test('a YouTube playlist id and a mix become links that reopen them', () => {
  assert.equal(bundleSourceUrl({ list: 'PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf', source: 'youtube' }),
    'https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf');
  assert.equal(bundleSourceUrl({ list: 'PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf' }),
    'https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf');
  assert.equal(bundleSourceUrl({ list: 'RDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs', source: 'mix', seed: 'dQw4w9WgXcQ' }),
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs');
  assert.equal(bundleSourceUrl({ list: 'RDdQw4w9WgXcQ', source: 'mix' }),
    'https://www.youtube.com/watch?list=RDdQw4w9WgXcQ');
});

test('a list the listener built travels as its songs, not a URL', () => {
  assert.equal(bundleSourceUrl({ list: 'mehfil:mixes', source: 'own' }), null);
  assert.equal(bundleSourceUrl({ list: 'own:12345678901234', source: 'own' }), null);
  assert.equal(bundleSourceUrl({ list: '' }), null);
});
