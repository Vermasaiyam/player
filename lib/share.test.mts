import test from 'node:test';
import assert from 'node:assert/strict';

import { shareBlob, shareText } from './share.ts';
import { QUOTES, shareQuote } from './quotes.ts';

/**
 * A share is the only thing this app writes that gets read somewhere else
 * entirely — in a chat, with no page around it. So the shape is pinned: a line
 * about music first, what this is second, the link last, and nothing that reads
 * like an advert anywhere.
 */

test('a shared playlist leads with the quote and ends with the link', () => {
  const share = shareText({
    kind: 'playlist',
    url: 'https://mehfil.example/?list=PL1',
    listTitle: 'Long drives (Official Video)',
    count: 24,
    quote: '“Where words fail, music speaks.” — Hans Christian Andersen',
  });

  const blob = shareBlob(share);
  assert.ok(blob.startsWith('“Where words fail'), 'the quote opens the message');
  assert.ok(blob.includes('24 songs'));
  assert.ok(blob.includes('🎶'), 'something to catch the eye in a wall of chat');
  // The link is last, and on its own line — chat apps only make the last line
  // tappable when nothing follows it.
  assert.equal(blob.trimEnd().split('\n').pop(), 'https://mehfil.example/?list=PL1');
  // The credit tax on YouTube titles does not belong in a message.
  assert.ok(!blob.includes('(Official Video)'));
});

test('a song and the app get their own message', () => {
  const song = shareText({
    kind: 'song',
    url: 'https://mehfil.example/?v=abc',
    song: 'Kesariya',
    artist: 'Arijit Singh',
    quote: '“The only truth is music.”',
  });
  assert.ok(song.text.includes('Kesariya'));
  assert.ok(song.text.includes('by Arijit Singh'));

  const app = shareText({ kind: 'app', url: 'https://mehfil.example/' });
  // A share is read in public: it says what Mehfil does, never whose catalogue.
  assert.ok(!/youtube|spotify|apple|jiosaavn|saavn|gaana|deezer/i.test(app.text), 'no service is named');
  // No quote passed means no empty gap where one would have been.
  assert.ok(!app.text.startsWith('\n'));
});

test('a share quote is short enough to read next to a link', () => {
  for (let roll = 0; roll < 1; roll += 0.01) {
    const line = shareQuote(roll);
    assert.ok(line.length <= 130, `too long for a chat: ${line}`);
    assert.ok(line.startsWith('“') && line.includes('”'));
  }
  // Both languages are reachable — half of what is worth saying about music
  // here was not said in English, and a share that never shows it is poorer.
  const lines = new Set(Array.from({ length: 100 }, (_, i) => shareQuote(i / 100)));
  assert.ok(lines.size > 5, 'not always the same line');
  assert.ok(
    [...lines].some((l) => /[ऀ-ॿ]/.test(l)),
    'Hindi lines are in the pool',
  );
  // The roll is clamped, so an edge value cannot come back undefined.
  assert.ok(shareQuote(0).length > 0);
  assert.ok(shareQuote(0.999999).length > 0);
  assert.ok(QUOTES.length > 10);
});
