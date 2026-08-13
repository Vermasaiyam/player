import type { Metadata, Viewport } from 'next';
import { Inter, Instrument_Serif, Tiro_Devanagari_Hindi } from 'next/font/google';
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

const title = 'Mehfil — playlists, uninterrupted';
const description =
  'Paste any public YouTube playlist and listen to it end to end in a quiet, distraction-free player. Works on a slow connection, keeps playing in the background.';

export const metadata: Metadata = {
  title,
  description,
  applicationName: 'Mehfil',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Mehfil', statusBarStyle: 'black-translucent' },
  openGraph: { title, description, type: 'website' },
  icons: { icon: '/icon.svg', apple: '/icon.svg' },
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
      </head>
      <body>{children}</body>
    </html>
  );
}
