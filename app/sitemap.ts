import type { MetadataRoute } from 'next';
import { CONTENT_PAGES } from '@/lib/pages';
import { CATALOG_ARTISTS, CATALOG_SONGS } from '@/lib/catalog';
import { absolute } from '@/lib/site';

/**
 * Served at /sitemap.xml.
 *
 * Mehfil is genuinely one page — every playlist is the same document with
 * different state loaded client side — so this sitemap has one entry, and that
 * is the honest answer. Padding it with `?list=` permutations would be
 * submitting thousands of URLs that all canonicalise back to `/`, which is a
 * quality signal working against us, not a bigger footprint.
 *
 * The static content pages ARE separate documents, though, and each one
 * exists to answer a different query — so they are listed, from the one
 * registry the footer reads as well. Anything added there appears here without
 * a second edit.
 *
 * The `/song/*` and `/artist/*` pages are the same kind of exception: a small,
 * curated SEO pilot (lib/catalog.ts) of genuinely separate documents with real
 * per-page metadata — not `?list=` padding. `priority` sits below the content
 * pages and `changeFrequency` is 'monthly' because the trending/top-songs data
 * behind them (tools/catalog/build.ts) can go stale; a future refresh job
 * re-running that script on a schedule is out of scope for this pilot.
 *
 * `lastModified` is read from the build, so it moves when the site actually
 * changes rather than every time a crawler asks.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date(process.env.BUILD_TIME ?? Date.now());

  return [
    {
      url: absolute('/'),
      lastModified,
      changeFrequency: 'monthly',
      priority: 1,
    },
    ...CONTENT_PAGES.map((page) => ({
      url: absolute(page.slug),
      lastModified,
      // Static prose. It changes when a feature does, not on a schedule.
      changeFrequency: 'yearly' as const,
      // Below the player, above nothing — these support the homepage rather
      // than compete with it.
      priority: 0.7,
    })),
    ...CATALOG_SONGS.map((song) => ({
      url: absolute(`/song/${song.slug}`),
      lastModified,
      changeFrequency: 'monthly' as const,
      priority: 0.5,
    })),
    ...CATALOG_ARTISTS.map((artist) => ({
      url: absolute(`/artist/${artist.slug}`),
      lastModified,
      changeFrequency: 'monthly' as const,
      priority: 0.5,
    })),
  ];
}
