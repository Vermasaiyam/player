import assert from 'node:assert/strict';
import test from 'node:test';
import { noAudioHere, streamQuery } from './streamQuery.ts';

test('an imported track sends its artist — that is a real credit', () => {
  const url = streamQuery({ videoId: 'abc', title: 'Kesariya', artist: 'Arijit Singh', imported: true });
  assert.match(url, /[?&]a=Arijit%20Singh/);
});

test('a YouTube track sends no artist — that is the uploader, not the singer', () => {
  // The regression this exists to stop: "T-Series" matches no credit on
  // JioSaavn, the artist-mismatch penalty then rejected every candidate, and
  // the whole playlist skipped through itself playing nothing.
  const url = streamQuery({ videoId: 'abc', title: 'Kesariya', artist: 'T-Series', imported: false });
  assert.ok(!url.includes('a='), url);
  assert.match(url, /q=Kesariya/);
});

test('the stored query stands in when a title was never resolved', () => {
  const url = streamQuery({ videoId: 'abc', query: 'kesariya arijit', imported: true });
  assert.match(url, /q=kesariya%20arijit/);
});

test('with nothing to search for, the video id is all there is', () => {
  assert.equal(streamQuery({ videoId: 'abc', imported: true }), '/api/stream?v=abc');
});

test('an imported track with no artist simply omits it', () => {
  const url = streamQuery({ videoId: 'abc', title: 'Kesariya', imported: true });
  assert.ok(!url.includes('a='), url);
});

test('a real artist parsed from the title is sent even for a YouTube track', () => {
  // "Chehre | MC SQUARE | Hustle 2.0": the middle segment is the singer, not the
  // uploader, so the matcher gets it and scores down a wrong same-title cover.
  const url = streamQuery({
    videoId: 'abc',
    title: 'Chehre | MC SQUARE | Hustle 2.0',
    artist: 'T-Series',
    imported: false,
    realArtist: 'MC SQUARE',
  });
  assert.match(url, /[?&]a=MC%20SQUARE/);
});

test('a YouTube-sourced track asks the matcher to verify the exact video (strict)', () => {
  const url = streamQuery({ videoId: 'abc', title: 'Kesariya', imported: false });
  assert.match(url, /[?&]strict=1/);
});

test('an imported track keeps JioSaavn-first (no strict)', () => {
  const url = streamQuery({ videoId: 'abc', title: 'Kesariya', imported: true });
  assert.ok(!url.includes('strict='), url);
});

test('only a settled answer sends a song to the embed for good', () => {
  // What the prewarm acts on: the song is not there to be played.
  assert.equal(noAudioHere(404), true); // not in the catalogue
  assert.equal(noAudioHere(501), true); // nothing configured to extract it
  // A bad moment is not the song's fault — remembering these would cost a
  // perfectly playable song its background playback for the whole session.
  for (const status of [0, 200, 302, 429, 500, 502, 503, 504]) {
    assert.equal(noAudioHere(status), false, `status ${status}`);
  }
});
