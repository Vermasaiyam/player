import type { Metadata } from 'next';

/**
 * The static content pages, in one place.
 *
 * WHY A REGISTRY AND NOT FOUR INDEPENDENT FILES: three separate things have to
 * agree about these pages or they quietly stop working —
 *
 *  1. `app/sitemap.ts`, or Google is never told they exist;
 *  2. the footer, or they are orphans no crawler can reach from the homepage;
 *  3. each page's own canonical tag.
 *
 * (3) is the one that matters most and is the least obvious. The root layout
 * sets `alternates: { canonical: '/' }` for the player, because every `?list=`
 * share URL is the same document. A page that does not override that tells
 * Google "the real version of me is the homepage" — it would be indexed as `/`,
 * and all four pages would rank for nothing at all. `pageMeta` below exists so
 * that override cannot be forgotten, and `pages.test.mts` fails if it is.
 *
 * `nav` is what the footer says; `title` is what the tab and the search result
 * say, so it carries the phrase someone actually types.
 *
 * NO RELATIVE IMPORTS IN THIS FILE. `npm test` runs the type-stripped source
 * directly under `node --test`, which cannot resolve an extensionless sibling
 * the way the bundler does — so importing SITE_NAME here would make the whole
 * module untestable, and the canonical rule above is the one thing here worth
 * testing. Hence the brand literal below, and the assertion in
 * `pages.test.mts` that it still matches `lib/site.ts`.
 */

/** Mirrors SITE_NAME. Kept in step by pages.test.mts, not by an import. */
const BRAND = 'Mehfil';

export type ContentPage = {
  /** Route, leading slash, no trailing one. Also the canonical path. */
  slug: string;
  /** Short label for the footer and cross-links. */
  nav: string;
  /** Page title. The layout appends " · Mehfil". */
  title: string;
  /** The search snippet. Written for a person deciding whether to click. */
  description: string;
};

export const CONTENT_PAGES: ContentPage[] = [
  {
    slug: '/spotify-playlist',
    nav: 'Spotify playlists',
    title: 'Play a Spotify playlist, free',
    description:
      'Paste a Spotify playlist link and it plays in order on one quiet screen — no Spotify account, no Premium, nothing to install. Apple Music too.',
  },
  {
    slug: '/how-it-works',
    nav: 'Features',
    title: 'A music player with no suggestions',
    description:
      'No feed, no recommendations, no wall of thumbnails. Paste a playlist and it plays from the first song to the last on one screen. Free, no account.',
  },
  {
    slug: '/faq',
    nav: 'Questions',
    title: 'Questions and answers',
    description:
      'Straight answers about Mehfil — what it can play, ads between songs, background playback on a locked phone, and why a song is sometimes skipped.',
  },
  {
    slug: '/download',
    nav: 'Get the app',
    title: 'Get Mehfil — Android, Mac, Windows and Linux',
    description:
      'The Android app downloads whole playlists and survives a locked screen; on Mac, Windows and Linux it installs as an app from the browser. All free.',
  },
  {
    slug: '/privacy',
    nav: 'Privacy',
    title: 'What Mehfil knows about you',
    description:
      'No database of what you listen to, nothing sold, no advertising. What stays on your device, what leaves it, who sees it — and what has not been audited.',
  },
  {
    slug: '/terms',
    nav: 'Terms',
    title: 'Terms of use',
    description:
      'What you can expect from Mehfil and what it expects from you: free personal use, no guarantees, and where the music it plays actually comes from.',
  },
  {
    slug: '/alternatives',
    nav: 'Alternatives',
    title: 'A free alternative to Spotify and YouTube Music',
    description:
      'Looking for a free way to listen without Premium, ads between songs or a locked shuffle? Paste any playlist into Mehfil and it just plays, start to finish.',
  },
];

/** The page at `slug`, or undefined. */
export function findPage(slug: string): ContentPage | undefined {
  return CONTENT_PAGES.find((p) => p.slug === slug);
}

/**
 * The `metadata` export for a content page.
 *
 * Both `alternates.canonical` and `openGraph.url` are set to this page's own
 * path. Next merges page metadata over the layout's field by field, and
 * `openGraph` is replaced wholesale rather than deep-merged — so an omitted
 * `url` here would inherit the layout's `/` and undo the point of the page.
 */
export function pageMeta(slug: string): Metadata {
  const page = findPage(slug);
  if (!page) throw new Error(`No content page registered for ${slug}`);

  return {
    title: page.title,
    description: page.description,
    alternates: { canonical: page.slug },
    openGraph: {
      type: 'article',
      siteName: BRAND,
      title: `${page.title} · ${BRAND}`,
      description: page.description,
      url: page.slug,
      locale: 'en_IN',
    },
    twitter: {
      card: 'summary_large_image',
      title: `${page.title} · ${BRAND}`,
      description: page.description,
    },
  };
}
