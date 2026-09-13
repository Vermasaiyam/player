import assert from 'node:assert/strict';
import test from 'node:test';
import { artistCandidates, dedupeArtists } from './artistCircles.ts';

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

test('candidates: habits first, then taste, then genre leads — never empty', () => {
  const out = artistCandidates(
    {
      recent: [{ name: 'Divine' }],
      played: [{ name: 'Arijit Singh', art: 'a.jpg' }],
      tasteArtists: ['Arijit Singh', 'Shreya Ghoshal'],
      tasteGenreArtists: ['Diljit Dosanjh'],
      genreLeads: ['Taylor Swift', 'Kumar Sanu'],
    },
    4,
  );
  assert.deepEqual(out, [
    { name: 'Divine' },
    { name: 'Arijit Singh', art: 'a.jpg' },
    { name: 'Shreya Ghoshal' },
    { name: 'Diljit Dosanjh' },
  ]);
  // A brand-new listener: nothing but the genre leads, and still a full set.
  const fresh = artistCandidates(
    { recent: [], played: [], tasteArtists: [], tasteGenreArtists: [], genreLeads: ['A', 'B', 'C'] },
    6,
  );
  assert.deepEqual(fresh.map((a) => a.name), ['A', 'B', 'C']);
});
