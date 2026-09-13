'use client';

import { useEffect, useState } from 'react';

/**
 * The desktop layout switch: a window at least 1024px wide (Tailwind's `lg`).
 * From there the page becomes Spotify's three columns — library on the left,
 * content in the middle, the playing song on the right, a player bar along the
 * bottom — and the panels that are sheets on a phone render in place instead.
 *
 * False on the server and on the first client render, so hydration always
 * agrees; the real answer arrives one frame later, before anything is seen.
 */
export const DESKTOP_QUERY = '(min-width: 1024px)';
/** Room for the third column too (Tailwind's `xl`). Between 1024 and 1279 the
 *  right panel folds away and the bottom bar carries the song, as Spotify's
 *  window does when narrowed. */
export const WIDE_QUERY = '(min-width: 1280px)';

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
