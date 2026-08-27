import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONTENT_PAGES, findPage, pageMeta } from './pages.ts';
import { SITE_NAME } from './site.ts';

/**
 * THE ONE FAILURE THESE PAGES CAN HAVE SILENTLY.
 *
 * A content page whose metadata does not override the layout's
 * `canonical: '/'` still renders, still looks finished, and is still indexed —
 * as the homepage. It would rank for nothing, and nothing in the build, the
 * types or the browser would say so. That is what the canonical assertions
 * below are for.
 */

test('every page is registered completely and plausibly', () => {
  assert.ok(CONTENT_PAGES.length > 0);
  for (const page of CONTENT_PAGES) {
    assert.match(page.slug, /^\/[a-z0-9-]+$/, `${page.slug} slug`);
    assert.ok(page.nav.length > 0 && page.nav.length <= 24, `${page.slug} nav`);
    // Titles over ~60 characters are truncated in a search result, and the
    // layout appends " · Mehfil" on top of this.
    assert.ok(page.title.length >= 10 && page.title.length <= 70, `${page.slug} title`);
    // Descriptions under ~70 characters waste the snippet; Google stops showing
    // them around 160-200 and these are written to fill it.
    assert.ok(
      page.description.length >= 70 && page.description.length <= 220,
      `${page.slug} description is ${page.description.length}`,
    );
  }
});

test('slugs and titles are unique', () => {
  assert.equal(new Set(CONTENT_PAGES.map((p) => p.slug)).size, CONTENT_PAGES.length);
  assert.equal(new Set(CONTENT_PAGES.map((p) => p.title)).size, CONTENT_PAGES.length);
  assert.equal(new Set(CONTENT_PAGES.map((p) => p.nav)).size, CONTENT_PAGES.length);
});

test('each page canonicalises to ITSELF, never to the homepage', () => {
  for (const page of CONTENT_PAGES) {
    const meta = pageMeta(page.slug);
    assert.equal(meta.alternates?.canonical, page.slug, `${page.slug} canonical`);
    // openGraph is replaced wholesale by Next rather than merged, so an omitted
    // url here would inherit the layout's '/'.
    assert.equal(
      (meta.openGraph as { url?: string } | undefined)?.url,
      page.slug,
      `${page.slug} og:url`,
    );
    assert.notEqual(meta.alternates?.canonical, '/');
  }
});

test('the brand pages.ts copies still matches the real one', () => {
  // pages.ts cannot import site.ts and stay runnable under `node --test`, so
  // this is what keeps its BRAND literal honest.
  const og = pageMeta(CONTENT_PAGES[0].slug).openGraph as { siteName?: string };
  assert.equal(og.siteName, SITE_NAME);
});

test('the title and description reach the metadata unchanged', () => {
  const page = CONTENT_PAGES[0];
  const meta = pageMeta(page.slug);
  assert.equal(meta.title, page.title);
  assert.equal(meta.description, page.description);
});

test('an unregistered slug throws rather than rendering a page with no metadata', () => {
  assert.equal(findPage('/nope'), undefined);
  assert.throws(() => pageMeta('/nope'), /No content page registered/);
});
