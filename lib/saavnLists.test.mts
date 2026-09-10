import assert from 'node:assert/strict';
import test from 'node:test';
import { listQueries, mergeSaavnLists, parseSaavnLists } from './saavnLists.ts';

/**
 * The shape seen live for "dhurandhar": albums first, covers bumped to 500×500,
 * entities decoded, anything without a public URL dropped (nothing to open).
 */
const body = {
  albums: {
    data: [
      {
        title: 'Dhurandhar',
        image: 'https://c.saavncdn.com/475/Dhurandhar-50x50.jpg',
        music: 'Shashwat Sachdev',
        url: 'https://www.jiosaavn.com/album/dhurandhar/ft4MGKjYem0_',
        type: 'album',
      },
      { title: 'No link', image: '', url: '' },
    ],
  },
  playlists: {
    data: [
      {
        title: 'Dhurandhar Gym Mode On &amp; More',
        image: 'https://c.saavncdn.com/editorial/Gym_150x150.jpg',
        description: 'Saavn Editor',
        url: 'https://www.jiosaavn.com/featured/dhurandhar-gym-mode-on/Fo3t__',
      },
    ],
  },
  songs: { data: [] },
};

test('albums then playlists, decoded, hi-res, linkless dropped', () => {
  const lists = parseSaavnLists(body);
  assert.equal(lists.length, 2);
  assert.equal(lists[0].kind, 'album');
  assert.equal(lists[0].subtitle, 'Shashwat Sachdev');
  assert.equal(lists[0].image, 'https://c.saavncdn.com/475/Dhurandhar-500x500.jpg');
  assert.equal(lists[1].kind, 'playlist');
  assert.equal(lists[1].title, 'Dhurandhar Gym Mode On & More');
  assert.ok(lists[1].image?.includes('500x500'));
});

test('garbage in, nothing out', () => {
  assert.deepEqual(parseSaavnLists(null), []);
  assert.deepEqual(parseSaavnLists({ albums: 'nope' }), []);
});

test('fuzzy: filler words are stripped into a second query', () => {
  assert.deepEqual(listQueries('dhurandar songs'), ['dhurandar songs', 'dhurandar']);
  assert.deepEqual(listQueries('Animal movie all songs'), ['Animal movie all songs', 'Animal']);
  assert.deepEqual(listQueries('dhurandhar'), ['dhurandhar']);
  assert.deepEqual(listQueries('songs'), ['songs']); // nothing left → only as typed
  assert.deepEqual(listQueries('  '), []);
});

test('merge: one entry per URL, albums before playlists, ranks kept', () => {
  const l = (kind: 'album' | 'playlist', url: string) => ({ title: url, url, kind });
  const merged = mergeSaavnLists([
    [l('playlist', 'p1'), l('album', 'a1')],
    [l('album', 'a1'), l('album', 'a2'), l('playlist', 'p2')],
  ]);
  assert.deepEqual(merged.map((e) => e.url), ['a1', 'a2', 'p1', 'p2']);
});
