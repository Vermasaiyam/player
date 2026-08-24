/**
 * The one canonical origin for this deployment.
 *
 * Every absolute URL in the SEO surface — canonical tags, `og:url`, the
 * sitemap, the JSON-LD graph — has to agree, and it has to be the address people
 * actually visit. A canonical pointing at the wrong host is worse than none at
 * all: it tells Google the real page is somewhere else.
 *
 * Resolution order:
 *   1. NEXT_PUBLIC_SITE_URL — set this once you have a custom domain. It wins,
 *      because only you know which host is the real one.
 *   2. VERCEL_PROJECT_PRODUCTION_URL — Vercel's stable production host. NOT
 *      VERCEL_URL, which is a different per-deployment hostname every push and
 *      would make every deploy claim a new canonical.
 *   3. localhost, for development.
 */

function resolve(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, '');

  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel.replace(/\/+$/, '')}`;

  return 'http://localhost:3000';
}

export const SITE_URL = resolve();

/** Absolute URL for a path, for metadata that cannot use a relative one. */
export function absolute(path = '/'): string {
  return new URL(path, `${SITE_URL}/`).toString();
}

export const SITE_NAME = 'Mehfil';

/**
 * The brand as people TYPE it, which is not the brand as we write it.
 *
 * The product is "Mehfil". What someone actually searches is "mehfil music" —
 * so that is the phrase the page title and the structured data have to carry,
 * or the query never matches. SEO only: the UI still says SITE_NAME.
 */
export const SITE_SEARCH_NAME = 'Mehfil Music';

/**
 * Written for a person deciding whether to click, not for a keyword crawler —
 * which is also what ranks. It leads with what the thing does, in the words
 * someone would actually type.
 */
export const SITE_TAGLINE = 'Play any YouTube, Spotify or Apple Music playlist, distraction-free';

export const SITE_DESCRIPTION =
  'Paste a playlist link from YouTube, Spotify, Apple Music, JioSaavn, Gaana or Deezer and it plays from the first song to the last on one quiet screen — no suggestions, no thumbnails, nothing pulling you away. Lyrics that follow along, and it keeps playing when you lock your phone.';
