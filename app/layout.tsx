import type { Metadata, Viewport } from 'next';
import { Inter, Instrument_Serif, Tiro_Devanagari_Hindi } from 'next/font/google';
import GetAppPrompt from '@/components/GetAppPrompt';
import PushPrompt from '@/components/PushPrompt';
import { AdAnnounce, AdBanner, AdCorner, AdPopup, AdsProvider } from '@/components/Ads';
import {
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_SEARCH_NAME,
  SITE_TAGLINE,
  SITE_URL,
  absolute,
} from '@/lib/site';
import './globals.css';

const sans = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-sans',
});

const display = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  display: 'swap',
  variable: '--font-display',
});

/**
 * NOT PRELOADED — 62KB for the six glyphs of महफ़िल.
 *
 * A Devanagari subset is a whole writing system, and this one is the single
 * heaviest thing the page preloads: more than Inter and Instrument Serif put
 * together, for one word in the wordmark. On a 3G connection that is about a
 * second of the critical path spent before anything can play, which is the
 * opposite of what this app claims to be.
 *
 * `preload: false` does not stop it loading — the browser still fetches it on
 * discovering the rule, just at normal priority, behind the JavaScript that
 * makes the page work. `display: swap` was already here, so the wordmark
 * renders immediately either way; until this arrives it renders in whatever
 * Devanagari face the device has (Noto on Android, Nirmala UI on Windows,
 * Devanagari Sangam on Apple), then swaps. Every platform that can show Hindi
 * at all has one, so this is a swap between two faces and never tofu.
 */
const devanagari = Tiro_Devanagari_Hindi({
  subsets: ['devanagari'],
  weight: '400',
  display: 'swap',
  preload: false,
  variable: '--font-devanagari',
});

// SEARCH name, not SITE_NAME: the title is the strongest signal for the phrase
// someone types, and nobody types "Mehfil" on its own — see SITE_SEARCH_NAME.
const title = `${SITE_SEARCH_NAME} — ${SITE_TAGLINE}`;

export const metadata: Metadata = {
  /**
   * Makes every relative URL in this object absolute, which Open Graph and
   * Twitter both require — a relative og:image is simply dropped by most
   * scrapers, and the card renders blank.
   */
  metadataBase: new URL(SITE_URL),

  title: {
    default: title,
    // Any future route gets "<page> · Mehfil" without repeating the brand here.
    template: `%s · ${SITE_SEARCH_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_SEARCH_NAME,

  /**
   * Every share link (`?list=`, `?v=`, `?sp=`) renders this same document with
   * a different playlist loaded client side. Without a canonical, each one
   * looks like a separate near-duplicate page and the ranking is split across
   * thousands of them. This consolidates all of it onto `/`.
   */
  alternates: { canonical: '/' },

  /**
   * Keywords carry no weight with Google and haven't for years. These are here
   * for the engines that still read them (Bing, Yandex, DuckDuckGo's index) and
   * they describe the app honestly — keyword stuffing is a penalty, not a
   * shortcut.
   */
  keywords: [
    'playlist player',
    'distraction free music player',
    'spotify playlist player',
    'music playlist player',
    'play playlist without the feed',
    'continuous playlist player',
    'synced lyrics player',
    'background music playback',
  ],

  authors: [{ name: 'Saiyam Verma', url: 'https://github.com/Vermasaiyam' }],
  creator: 'Saiyam Verma',
  publisher: 'Saiyam Verma',

  /**
   * PROVING THE SITE IS OURS, WHICH IS WHAT UNBLOCKS INDEXING.
   *
   * A *.vercel.app subdomain cannot be verified by DNS — the domain is not
   * ours — so the meta tag is the only method available. Read from the
   * environment rather than committed: the codes belong in Vercel's project
   * settings, and a second property (or a re-verify) then needs no code change.
   *
   * Set GOOGLE_SITE_VERIFICATION and BING_SITE_VERIFICATION there. Both are
   * absent locally, and an absent one simply emits no tag.
   */
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION,
    other: process.env.BING_SITE_VERIFICATION
      ? { 'msvalidate.01': process.env.BING_SITE_VERIFICATION }
      : {},
  },

  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: 'black-translucent' },

  openGraph: {
    type: 'website',
    siteName: SITE_SEARCH_NAME,
    title,
    description: SITE_DESCRIPTION,
    url: '/',
    locale: 'en_IN',
  },

  twitter: {
    // Upgraded from the default 'summary': the large card is roughly four times
    // the visual footprint in a timeline for the same link.
    card: 'summary_large_image',
    title,
    description: SITE_DESCRIPTION,
  },

  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      // Let Google show a full text snippet, a large image and any video
      // preview length. Left unset, it may choose a much smaller snippet.
      'max-snippet': -1,
      'max-image-preview': 'large',
      'max-video-preview': -1,
    },
  },

  category: 'music',
  /**
   * One mark at every size — the arch, from the tab favicon up to the installed
   * app. The small sizes are cropped to the mark and pushed out to fill the
   * tile, because at 16px the artwork's own margin is pixels the arch cannot
   * spare; `.ico` first so browsers that only ask for /favicon.ico still get it.
   */
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '16x16 32x32 48x48' },
      { url: '/icon-32.png', type: 'image/png', sizes: '32x32' },
      { url: '/icon-192.png', type: 'image/png', sizes: '192x192' },
      { url: '/icon-512.png', type: 'image/png', sizes: '512x512' },
    ],
    apple: [{ url: '/apple-touch-icon.png', type: 'image/png', sizes: '180x180' }],
  },
};

/**
 * Structured data (schema.org, JSON-LD).
 *
 * This is what lets Google understand the page as a *thing* — a free web
 * application in the music category — rather than a wall of text, and it is
 * what feeds rich results. Injected as a script tag because that is the format
 * the spec defines; the content is a static object built at module scope, never
 * user input, so there is nothing here to escape.
 */
const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebApplication',
      '@id': absolute('/#app'),
      name: SITE_SEARCH_NAME,
      // Every name this one thing is known by, so any of them can match.
      alternateName: [SITE_NAME, 'महफ़िल'],
      url: absolute('/'),
      description: SITE_DESCRIPTION,
      applicationCategory: 'MultimediaApplication',
      applicationSubCategory: 'Music Player',
      operatingSystem: 'Any — runs in a web browser',
      browserRequirements: 'Requires JavaScript and a modern browser.',
      inLanguage: 'en',
      isAccessibleForFree: true,
      // A price of 0 is what actually marks something free in schema.org; the
      // boolean above alone is routinely ignored.
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
      featureList: [
        'Play any public playlist from its link',
        'Bring across a playlist, album or song from Spotify, Apple Music, Gaana or Deezer',
        'Lyrics that follow along with the music',
        'Watch the video, and change the speed or picture quality',
        'Keeps playing on your lock screen and in the background',
        'Works on a weak connection and on older phones',
        'Save songs to listen offline in the Android app',
        'Listen together with friends in a Jam',
      ],
      author: {
        '@type': 'Person',
        name: 'Saiyam Verma',
        url: 'https://saiyam05.vercel.app/',
        sameAs: [
          'https://github.com/Vermasaiyam',
          'https://www.linkedin.com/in/saiyam05/',
          'https://saiyam05.vercel.app/',
        ],
      },
    },
    {
      '@type': 'WebSite',
      '@id': absolute('/#website'),
      url: absolute('/'),
      name: SITE_SEARCH_NAME,
      alternateName: [SITE_NAME, 'महफ़िल'],
      description: SITE_DESCRIPTION,
      inLanguage: 'en',
      publisher: { '@id': absolute('/#org') },
    },
    {
      // The brand itself — who is behind the name, with a logo, so the name
      // resolves to one entity instead of the many other things called Mehfil.
      '@type': 'Organization',
      '@id': absolute('/#org'),
      name: SITE_SEARCH_NAME,
      alternateName: [SITE_NAME, 'महफ़िल'],
      url: absolute('/'),
      logo: absolute('/icon-512.png'),
      sameAs: [
        'https://github.com/Vermasaiyam',
        'https://www.linkedin.com/in/saiyam05/',
      ],
    },
    {
      // The Android app, as its own thing, so "Mehfil app" can match it.
      '@type': 'MobileApplication',
      '@id': absolute('/#android'),
      name: `${SITE_SEARCH_NAME} — music player`,
      alternateName: [SITE_NAME],
      operatingSystem: 'Android',
      applicationCategory: 'MusicApplication',
      downloadUrl: absolute('/download'),
      url: absolute('/download'),
      description: SITE_DESCRIPTION,
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
      publisher: { '@id': absolute('/#org') },
    },
  ],
};

export const viewport: Viewport = {
  themeColor: '#07070A',
  width: 'device-width',
  initialScale: 1,
  // The player is a single fixed screen; zoom is still allowed for a11y.
  maximumScale: 5,
  // Let the on-screen keyboard RESIZE the layout (not just the visual viewport),
  // so a `fixed` bottom sheet — Jam, sign-in, add-to-playlist — stays above the
  // keyboard and its text field isn't hidden behind it (Chrome Android).
  interactiveWidget: 'resizes-content',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable} ${devanagari.variable}`}>
      <head>
        {/*
          The deploy stamp and the commit it was built from, machine-readable.
          A meta tag rather than visible text because its only reader is
          `npm run tag-deploy`, which needs to know WHICH commit is live before
          it can put a git tag on it. Absent on a local build.
        */}
        {process.env.NEXT_PUBLIC_DEPLOY_TAG && (
          <meta
            name="mehfil-deploy"
            content={`${process.env.NEXT_PUBLIC_DEPLOY_TAG} ${
              process.env.NEXT_PUBLIC_DEPLOY_SHA ?? ''
            }`.trim()}
          />
        )}

        {/* schema.org graph. `type` keeps it out of the CSP's script-src, since
            the browser never executes it — it is data for crawlers. */}
        <script
          type="application/ld+json"
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{
            // The `<` escape stops a nested "</script>" in any future string
            // from closing this tag early. The content is a static object, but
            // this is the one line that keeps that true if it ever is not.
            __html: JSON.stringify(structuredData).replace(/</g, '\\u003c'),
          }}
        />
      </head>
      <body>
        {/*
          The NirmaanAI promos. The provider subscribes once and hands the
          config down; every surface inside renders nothing at all while the
          master switch is off, which is how it ships.
        */}
        <AdsProvider>
          <AdAnnounce />
          <AdBanner where="top" />
          <GetAppPrompt />
          {/*
            Notifications: the offer to turn them on (late, dismissible, never
            a dialog on arrival) and the card for a message that lands while
            the tab is open. Draws nothing at all until a visitor says yes.
          */}
          <PushPrompt />
          {children}
          <AdBanner where="bottom" />
          <AdPopup />
          <AdCorner />
        </AdsProvider>
      </body>
    </html>
  );
}
