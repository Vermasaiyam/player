import assert from 'node:assert/strict';
import test from 'node:test';
import { containsLink } from './noLinks.ts';

/**
 * The feedback box blocks links. This is a tripwire that must catch obfuscated
 * links (the "dot" word, a space before each dot, a spaced scheme) while leaving
 * ordinary prose — sentence boundaries, decimals, abbreviations — alone.
 */

test('blocks links, including obfuscated ones', () => {
  for (const s of [
    'check https://spam.com now',
    'visit www.spam.net',
    'mehfilmusic .vercel .app', // space-before-dot evasion
    'search mehfilmusic dot vercel dot app', // the "dot" word
    'http : / / spam.io', // spaced scheme
    'go to bit.ly/x',
    'server 192.168.1.10',
    'mail me foo@bar.com',
    't.me/channel',
  ]) {
    assert.equal(containsLink(s), true, `should block: ${s}`);
  }
});

test('leaves ordinary prose alone', () => {
  for (const s of [
    'Great app. It works well.', // sentence boundary, not a domain
    'Loving version 2.0 so far',
    'See Dr.Reddy, e.g. the blue one',
    'Rated 4.5 stars, U.S. user',
    'Fixed on 12.31.2024',
    '',
  ]) {
    assert.equal(containsLink(s), false, `should allow: ${s}`);
  }
});
