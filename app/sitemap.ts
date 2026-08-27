import type { MetadataRoute } from 'next';
import { CONTENT_PAGES } from '@/lib/pages';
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
 * The four static content pages ARE separate documents, though, and each one
 * exists to answer a different query — so they are listed, from the one
 * registry the footer reads as well. Anything added there appears here without
 * a second edit.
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
  ];
}
