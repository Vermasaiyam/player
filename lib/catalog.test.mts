import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG_ARTISTS, CATALOG_SONGS, artistMeta, findArtist, findSong, songMeta } from './catalog.ts';
import { SITE_NAME } from './site.ts';

/**
 * Mirrors lib/pages.test.mts: the one failure this pilot can have silently is
 * a page whose metadata does not override the layout's `canonical: '/'` — it
 * would still render and still look finished, just rank for nothing.
 */

test('every song is registered completely and plausibly', () => {
  assert.ok(CATALOG_SONGS.length > 0);
  for (const song of CATALOG_SONGS) {
    assert.match(song.slug, /^[a-z0-9-]+$/, `${song.slug} slug`);
    assert.ok(song.title.length > 0, `${song.slug} title`);
    assert.ok(song.artist.length > 0, `${song.slug} artist`);
  }
});

test('every artist is registered completely and plausibly', () => {
  assert.ok(CATALOG_ARTISTS.length > 0);
  for (const artist of CATALOG_ARTISTS) {
    assert.match(artist.slug, /^[a-z0-9-]+$/, `${artist.slug} slug`);
    assert.ok(artist.name.length > 0, `${artist.slug} name`);
    assert.ok(artist.songs.length > 0, `${artist.slug} songs`);
  }
});

test('song and artist slugs are unique', () => {
  assert.equal(new Set(CATALOG_SONGS.map((s) => s.slug)).size, CATALOG_SONGS.length);
  assert.equal(new Set(CATALOG_ARTISTS.map((a) => a.slug)).size, CATALOG_ARTISTS.length);
});

test('song metadata title/description stay inside what a result shows and canonicalise to themselves', () => {
  for (const song of CATALOG_SONGS) {
    const meta = songMeta(song.slug);
    const title = meta.title as string;
    const description = meta.description as string;
    const rendered = `${title} · ${SITE_NAME}`.length;
    assert.ok(rendered <= 60, `${song.slug} renders a ${rendered}-char title`);
    assert.ok(
      description.length >= 70 && description.length <= 160,
      `${song.slug} description is ${description.length}`,
    );
    assert.equal(meta.alternates?.canonical, `/song/${song.slug}`);
    assert.equal((meta.openGraph as { url?: string } | undefined)?.url, `/song/${song.slug}`);
  }
});

test('artist metadata title/description stay inside what a result shows and canonicalise to themselves', () => {
  for (const artist of CATALOG_ARTISTS) {
    const meta = artistMeta(artist.slug);
    const title = meta.title as string;
    const description = meta.description as string;
    const rendered = `${title} · ${SITE_NAME}`.length;
    assert.ok(rendered <= 60, `${artist.slug} renders a ${rendered}-char title`);
    assert.ok(
      description.length >= 70 && description.length <= 160,
      `${artist.slug} description is ${description.length}`,
    );
    assert.equal(meta.alternates?.canonical, `/artist/${artist.slug}`);
    assert.equal((meta.openGraph as { url?: string } | undefined)?.url, `/artist/${artist.slug}`);
  }
});

test('an unregistered slug is not found, and its meta function throws', () => {
  assert.equal(findSong('nope'), undefined);
  assert.equal(findArtist('nope'), undefined);
  assert.throws(() => songMeta('nope'), /No catalogue song/);
  assert.throws(() => artistMeta('nope'), /No catalogue artist/);
});
