'use client';

import { useEffect, useState } from 'react';

/**
 * The desktop layout switch: Mehfil INSTALLED as the desktop app (the PWA's
 * own window — `display-mode: standalone`) and at least 1024px wide. A wide
 * browser tab is not the desktop app and keeps the ordinary page; the
 * `desk:`/`wide:`/`wide2:` Tailwind screens carry the same rule in CSS.
 * From there the page becomes Spotify's three columns — library on the left,
 * content in the middle, the playing song on the right, a player bar along the
 * bottom — and the panels that are sheets on a phone render in place instead.
 *
 * False on the server and on the first client render, so hydration always
 * agrees; the real answer arrives one frame later, before anything is seen.
 */
export const DESKTOP_QUERY = '(display-mode: standalone) and (min-width: 1024px)';
/** Room for the third column too (Tailwind's `xl`). Between 1024 and 1279 the
 *  right panel folds away and the bottom bar carries the song, as Spotify's
 *  window does when narrowed. */
export const WIDE_QUERY = '(display-mode: standalone) and (min-width: 1280px)';

function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const read = () => setMatches(mq.matches);
    read();
    mq.addEventListener('change', read);
    return () => mq.removeEventListener('change', read);
  }, [query]);
  return matches;
}

export function useDesktop(): boolean {
  return useMedia(DESKTOP_QUERY);
}

export function useWide(): boolean {
  return useMedia(WIDE_QUERY);
}

/** A phone-width window (under Tailwind's `sm`, 640px) — whatever it is running in. */
export function usePhone(): boolean {
  return useMedia('(max-width: 639px)');
}
