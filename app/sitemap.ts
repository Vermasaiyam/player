import type { MetadataRoute } from 'next';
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
 * `lastModified` is read from the build, so it moves when the site actually
 * changes rather than every time a crawler asks.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: absolute('/'),
      lastModified: new Date(process.env.BUILD_TIME ?? Date.now()),
      changeFrequency: 'monthly',
      priority: 1,
    },
  ];
}
