import type { Metadata, Viewport } from 'next';
import { Inter, Instrument_Serif, Tiro_Devanagari_Hindi } from 'next/font/google';
import { FAQS } from '@/lib/faq';
import { SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE, SITE_URL, absolute } from '@/lib/site';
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

const devanagari = Tiro_Devanagari_Hindi({
  subsets: ['devanagari'],
  weight: '400',
  display: 'swap',
  variable: '--font-devanagari',
});

const title = `${SITE_NAME} — ${SITE_TAGLINE}`;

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
    template: `%s · ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,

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
    'youtube playlist player',
    'distraction free music player',
    'spotify playlist to youtube',
    'youtube music playlist player',
    'play playlist without the feed',
    'continuous playlist player',
    'synced lyrics player',
    'background youtube playback',
  ],

  authors: [{ name: 'Saiyam Verma', url: 'https://github.com/Vermasaiyam' }],
  creator: 'Saiyam Verma',
  publisher: 'Saiyam Verma',

  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: 'black-translucent' },

  openGraph: {
    type: 'website',
    siteName: SITE_NAME,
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
   * Two marks on purpose. The ornate arch is the brand and carries every size a
   * launcher or a share card shows; below ~48px its outline and waveform turn
   * to mush, so the tab favicon is the flat geometric M instead — same gold on
   * the same ink, legible at 16px, which is the only thing that matters there.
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
      name: SITE_NAME,
      alternateName: 'महफ़िल',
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
        'Play any public YouTube or YouTube Music playlist',
        'Bring across a playlist, album or song from Spotify, Apple Music, JioSaavn, Gaana or Deezer',
        'Lyrics that follow along with the music',
        'Watch the video, and change the speed or picture quality',
        'Keeps playing on your lock screen and in the background',
        'Works on a weak connection and on older phones',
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
      name: SITE_NAME,
      description: SITE_DESCRIPTION,
      inLanguage: 'en',
      publisher: { '@id': absolute('/#app') },
    },
    {
      /**
       * Built from the SAME array the visible FAQ section renders, so the
       * markup can never describe an answer that is not on the page — which is
       * a guidelines violation, and gets the whole block ignored.
       */
      '@type': 'FAQPage',
      '@id': absolute('/#faq'),
      mainEntity: FAQS.map(({ q, a }) => ({
        '@type': 'Question',
        name: q,
        acceptedAnswer: { '@type': 'Answer', text: a },
      })),
    },
  ],
};

export const viewport: Viewport = {
  themeColor: '#07070A',
  width: 'device-width',
  initialScale: 1,
  // The player is a single fixed screen; zoom is still allowed for a11y.
  maximumScale: 5,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable} ${devanagari.variable}`}>
      <head>
        {/* Playback and artwork both come from Google hosts — warm them early. */}
        <link rel="preconnect" href="https://www.youtube-nocookie.com" />
        <link rel="preconnect" href="https://i.ytimg.com" />
        <link rel="dns-prefetch" href="https://www.youtube.com" />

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
      <body>{children}</body>
    </html>
  );
}
