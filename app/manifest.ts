import type { MetadataRoute } from 'next';

/**
 * Installable so it can run as its own window/app. On Android that is also the
 * most reliable way to keep audio alive with the screen off.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Mehfil — playlists, uninterrupted',
    short_name: 'Mehfil',
    description: 'Play any public YouTube playlist in a quiet, distraction-free room.',
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#07070A',
    theme_color: '#07070A',
    categories: ['music', 'entertainment'],
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      // Its own file, with the mark shrunk inside the 80% circle Android and
      // friends crop a maskable icon to. Pointing `maskable` at the full-bleed
      // tile is the classic way to get the top of the arch sliced off.
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
