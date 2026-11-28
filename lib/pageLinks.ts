/**
 * One link per screen, the same path on the website and in the app, so a
 * notification can carry it. `where`: both, `app` (the website has no such
 * page; the link opens the home page) or `web` (the app opens it in a browser).
 * Mirrors mehfil_app/lib/page_links.dart.
 */
export type PageLink = { path: string; label: string; where: 'both' | 'app' | 'web' };

export const PAGE_LINKS: PageLink[] = [
  { path: '/', label: 'Home', where: 'both' },
  { path: '/search', label: 'Search', where: 'both' },
  { path: '/library', label: 'Library', where: 'both' },
  { path: '/spotlight', label: 'Spotlight', where: 'both' },
  { path: '/recap', label: 'Recap', where: 'both' },
  { path: '/insights', label: 'Insights', where: 'both' },
  { path: '/about', label: 'About', where: 'both' },
  { path: '/privacy', label: 'Privacy', where: 'both' },
  { path: '/terms', label: 'Terms', where: 'both' },
  { path: '/settings', label: 'Settings', where: 'app' },
  { path: '/notifications', label: 'Notifications', where: 'app' },
  { path: '/widgets', label: 'Home-screen widgets', where: 'app' },
  { path: '/faq', label: 'FAQ', where: 'web' },
  { path: '/how-it-works', label: 'How it works', where: 'web' },
  { path: '/download', label: 'Download the app', where: 'web' },
  { path: '/spotify-playlist', label: 'Play a Spotify playlist', where: 'web' },
];

/** Panels the home page opens from `?open=`. Anything else just shows home. */
export const OPENABLE = ['recap', 'insights', 'library'] as const;
