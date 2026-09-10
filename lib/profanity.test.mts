import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { containsProfanity, SEVERE_SUBSTRINGS } from './profanity.ts';

/**
 * The feedback box refuses abusive, vulgar and sexual language — including the
 * usual dodges — while leaving ordinary, even blunt, reviews alone. The same
 * cases live in the app's test/profanity_test.dart.
 */

test('blocks abuse, slurs and sexual language, English and Hinglish', () => {
  for (const s of [
    'this app is shit',
    'Fuck this player',
    'what a bitch of an app',
    'you are a chutiya developer',
    'madarchod app crashes',
    'bhenchod kuch chalta nahi',
    'send nudes',
    'porn site hai kya',
    'ये app चूतिया है',
    'kys',
  ]) {
    assert.equal(containsProfanity(s), true, s);
  }
});

test('sees through leetspeak, spaced letters, stretched spelling and endings', () => {
  for (const s of [
    'f0ck this',
    'sh!t app',
    'f u c k',
    'b.h.e.n.c.h.o.d',
    'fuuuuuuck',
    'FUCKING useless',
    'bitches',
    'ch*tiya' /* the star splits, the run joins */,
    'a$$hole',
  ]) {
    assert.equal(containsProfanity(s), true, s);
  }
});

test('leaves ordinary reviews alone, including words that contain bad words', () => {
  for (const s of [
    'Great app. Love it.',
    'The bass is class, and the assistant is helpful',
    'Scunthorpe United fans will enjoy this',
    'Grapes and drapes, a grandiose title',
    'This sexy beat is damn good, hell yes',
    'The Dickens audiobook plays fine',
    'Peacock feathers on the cover art',
    'Dr. Reddy said hello at 10.30',
    'Made in 2024, version 1.4.3',
    '',
  ]) {
    assert.equal(containsProfanity(s), false, s);
  }
});

test('the severe list is exactly what firestore.rules refuses', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const m = rules.match(/message\.lower\(\)\.matches\('\(\?s\)\.\*\(([^)]*)\)\.\*'\)/);
  assert.ok(m, 'firestore.rules has no profanity regex on message');
  assert.deepEqual(m![1].split('|').sort(), [...SEVERE_SUBSTRINGS].sort());
});
