import assert from 'node:assert/strict';
import test from 'node:test';
import { artistFromVideoTitle } from './insights.ts';

test('reads the artist from Song | Artist | Show titles', () => {
  assert.equal(
    artistFromVideoTitle('Chitthi | QK, UK Rapi Boy | Hustle 2.0', 'T-Series'),
    'QK, UK Rapi Boy',
  );
  assert.equal(artistFromVideoTitle('Chehre | MC SQUARE | Hustle 2.0', 'T-Series'), 'MC SQUARE');
  assert.equal(
    artistFromVideoTitle('Goodbye | Lekhak | MTV Hustle 03 REPRESENT', 'Sony'),
    'Lekhak',
  );
  assert.equal(artistFromVideoTitle('Paardarshi | Lashcurry | MTV Hustle 4', 'Sony'), 'Lashcurry');
});

test('leaves ambiguous two-part and plain titles alone', () => {
  assert.equal(artistFromVideoTitle('Kesariya', 'T-Series'), null);
  assert.equal(artistFromVideoTitle('Song Name | T-Series', 'T-Series'), null);
  assert.equal(artistFromVideoTitle('Song Name (Official Video)', 'T-Series'), null);
});

test('rejects the uploader label sitting in the middle', () => {
  assert.equal(artistFromVideoTitle('Song | T-Series | Album', 'T-Series'), null);
  assert.equal(artistFromVideoTitle('Song | t series | Album', 'T-Series'), null);
});

test('rejects descriptor words in the artist slot', () => {
  assert.equal(artistFromVideoTitle('Song | Official Video | Label', 'X'), null);
  assert.equal(artistFromVideoTitle('Song | Audio | Label', 'X'), null);
  assert.equal(artistFromVideoTitle('Song | Lyrical | Label', 'X'), null);
});
