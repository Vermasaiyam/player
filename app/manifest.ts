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
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
    ],
  };
}
