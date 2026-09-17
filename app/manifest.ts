import type { MetadataRoute } from 'next';

/**
 * Installable so it can run as its own window/app. On Android that is also the
 * most reliable way to keep audio alive with the screen off.
 *
 * NONE OF THIS IS THE WEBSITE. A browser tab never reads the manifest: every
 * field here is what the OS shows once Mehfil has been INSTALLED — the name
 * under the icon, the window it opens in, what happens when it is launched
 * twice.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    /**
     * ONE WORD, because this is a filename, not a headline.
     *
     * This is what the OS writes under the icon — in the Dock, in Applications,
     * on the Start menu, in the window switcher — and every one of those places
     * gives it about a dozen characters before it turns into an ellipsis. The
     * tagline belonged in `description`, where the install dialog reads it;
     * as the name it made the desktop app look like a bookmark to a web page,
     * which is exactly what it is not meant to look like.
     */
    name: 'Mehfil',
    short_name: 'Mehfil',
    description: 'Play any playlist in a quiet, distraction-free room.',
    /**
     * The app's identity, held apart from the address it opens at. Without it
     * the id IS `start_url`, so the day that changes the OS treats it as a
     * different app and installs a second copy beside the first.
     */
    id: '/',
    start_url: '/',
    /** Every page of Mehfil belongs to the app; nothing opens a browser. */
    scope: '/',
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
    /**
     * ONE WINDOW, the way a music player has one window.
     *
     * Launching an installed app again — from the Dock, from a link, from the
     * Start menu — brings the window you already have to the front instead of
     * opening a second one playing nothing over the first one playing
     * something. Ignored by browsers that do not know it.
     */
    launch_handler: { client_mode: 'focus-existing' },
    /** A link to Mehfil opens IN Mehfil, not in a browser tab beside it. */
    handle_links: 'preferred',
  } as MetadataRoute.Manifest;
}
