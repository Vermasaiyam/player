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
 *   3. The public production host — NOT localhost. Every use of SITE_URL is a
 *      link meant to be OPENED ELSEWHERE (a shared jam/artist link, a QR another
 *      phone scans, the SEO canonical) — a localhost URL is useless for all of
 *      them: a scanned jam QR gave "http://localhost:3000/?jam=…", unreachable
 *      on the scanner's phone. So a local dev build still emits real, scannable
 *      links (in-page navigation uses window.location.origin, not this).
 */
const PUBLIC_ORIGIN = 'https://mehfilmusic.vercel.app';

function resolve(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, '');

  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel.replace(/\/+$/, '')}`;

  return PUBLIC_ORIGIN;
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
 *
 * BOTH OF THESE ARE LENGTH-CONSTRAINED, and the constraint is not cosmetic.
 *
 * The title renders as `Mehfil Music — <tagline>`, and a search result shows
 * about 60 characters of it. The previous tagline made an 82-character title:
 * Bing Webmaster Tools flagged it, and Google was cutting it off mid-phrase.
 * Keep the whole title at or under 60 — so the tagline stays under ~45.
 *
 * The description had grown to 280 characters, which is past the point where
 * either engine will use it. Google was already ignoring it and scraping a
 * snippet out of the page body instead — that is what a too-long description
 * actually costs you: not a penalty, but losing control of the one line you
 * get to write about yourself. Keep it at or under 160.
 *
 * `lib/pages.test.mts` asserts both, so neither can drift back.
 */
export const SITE_TAGLINE = 'Play any YouTube or Spotify playlist, free';

export const SITE_DESCRIPTION =
  'Paste a playlist link from YouTube, Spotify or Apple Music and it plays from the first song to the last on one quiet screen — no suggestions, no feed.';
