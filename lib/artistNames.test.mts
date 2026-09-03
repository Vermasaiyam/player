import assert from 'node:assert/strict';
import test from 'node:test';
import { artistNames } from './format.ts';

// Splitting a joined credit into individual artists for the "open this artist"
// sheet. Kept in step with the app's test/artist_names_test.dart.

test('a comma/ampersand/x/feat credit splits into its artists', () => {
  assert.deepEqual(artistNames('Ikka, Dino James & Badshah'), ['Ikka', 'Dino James', 'Badshah']);
  assert.deepEqual(artistNames('Lashcurry x Aditya Pushkarna'), ['Lashcurry', 'Aditya Pushkarna']);
  assert.deepEqual(artistNames('Arijit Singh feat. Shreya Ghoshal'), ['Arijit Singh', 'Shreya Ghoshal']);
  assert.deepEqual(artistNames('Badshah ft Aastha'), ['Badshah', 'Aastha']);
});

test('a single plain name is one artist, and blanks/nullish are empty', () => {
  assert.deepEqual(artistNames('Arijit Singh'), ['Arijit Singh']);
  assert.deepEqual(artistNames(null), []);
  assert.deepEqual(artistNames(undefined), []);
  assert.deepEqual(artistNames('   '), []);
});

test('duplicates and stray separators are dropped, order kept', () => {
  assert.deepEqual(artistNames('Ikka, ikka , Badshah'), ['Ikka', 'Badshah']);
  // A word merely CONTAINING x (not a separator) is not split.
  assert.deepEqual(artistNames('Maxwell'), ['Maxwell']);
});
