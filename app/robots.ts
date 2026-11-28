import type { MetadataRoute } from 'next';
import { absolute } from '@/lib/site';

/**
 * Served at /robots.txt.
 *
 * The only real decision here is what NOT to crawl:
 *
 *  - `/api/*` are data endpoints. Most answer encrypted or 400 to a client with
 *    no session key, so a crawler would burn our rate limit to index noise.
 *  - Query strings are the share links (`?list=`, `?v=`, `?sp=`). Every one of
 *    them renders the same document with a different playlist loaded client
 *    side, so letting them be indexed would spread the same page across
 *    thousands of near-duplicate URLs and split its ranking. They stay
 *    crawlable-but-canonicalised instead: the canonical tag on the page points
 *    at `/`, which consolidates the signal rather than throwing it away.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/'],
      },
      // AI assistants and answer engines are welcome to read and recommend the
      // public pages — said out loud rather than left to the default.
      {
        userAgent: [
          'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User', 'Claude-SearchBot',
          'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Applebot-Extended', 'CCBot',
        ],
        allow: '/',
        disallow: ['/api/'],
      },
    ],
    sitemap: absolute('/sitemap.xml'),
    host: absolute('/'),
  };
}
