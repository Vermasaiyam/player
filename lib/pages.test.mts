import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONTENT_PAGES, findPage, pageMeta } from './pages.ts';
import { SITE_DESCRIPTION, SITE_NAME, SITE_SEARCH_NAME, SITE_TAGLINE } from './site.ts';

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
    // The rendered title is `<title> · Mehfil`, and a search result shows
    // about 60 characters of it. Bing errors above 65.
    const rendered = `${page.title} · ${SITE_NAME}`.length;
    assert.ok(page.title.length >= 10, `${page.slug} title`);
    assert.ok(rendered <= 60, `${page.slug} renders a ${rendered}-char title`);
    // Under ~70 wastes the snippet. Over 160 and the engines stop using it
    // altogether and scrape their own from the page instead — Bing errors.
    assert.ok(
      page.description.length >= 70 && page.description.length <= 160,
      `${page.slug} description is ${page.description.length}`,
    );
  }
});

test('the homepage title and description stay inside what a result shows', () => {
  /**
   * The two things Bing Webmaster Tools flagged on the homepage: an 82-char
   * title and a 280-char description. Neither is a ranking penalty, but a
   * truncated title loses its tail and an over-long description gets replaced
   * by whatever the engine scrapes from the page body.
   *
   * The format string is duplicated from app/layout.tsx deliberately — this is
   * the guard, and a layout that changes the format has to change it here too.
   */
  const title = `${SITE_SEARCH_NAME} — ${SITE_TAGLINE}`;
  assert.ok(title.length <= 60, `homepage title is ${title.length} chars: ${title}`);
  assert.ok(
    SITE_DESCRIPTION.length >= 70 && SITE_DESCRIPTION.length <= 160,
    `homepage description is ${SITE_DESCRIPTION.length} chars`,
  );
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
