import assert from 'node:assert/strict';
import test from 'node:test';
import { dedupeArtists } from './artistCircles.ts';

test('keeps first of each name; a played cover beats a later art-less seed', () => {
  const out = dedupeArtists(
    [
      { name: 'Arijit Singh', art: 'cover.jpg' }, // played, has art
      { name: 'Diljit Dosanjh' },
      { name: 'arijit singh' }, // same artist, art-less seed → dropped
    ],
    12,
  );
  assert.deepEqual(out.map((a) => a.name), ['Arijit Singh', 'Diljit Dosanjh']);
  assert.equal(out[0].art, 'cover.jpg'); // the cover survived, not the null seed
});

test('drops empty names and caps at the limit in priority order', () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ name: `A${i}` }));
  const out = dedupeArtists([{ name: '  ' }, ...many], 12);
  assert.equal(out.length, 12);
  assert.equal(out[0].name, 'A0');
  assert.equal(out[11].name, 'A11');
});
