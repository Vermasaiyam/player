'use client';

import { useEffect } from 'react';
import { usePlayer } from '@/store/player';
import { isStandalone } from '@/lib/installPrompt';
import { SITE_NAME } from '@/lib/site';

/**
 * THE WINDOW'S NAME, in the installed app only.
 *
 * A desktop app's title bar, taskbar button and window switcher all show
 * `document.title`. The page's own title is written for search — the app's
 * name, a dash, and the phrase people look the app up by — which is right for
 * a tab and wrong for a window: it reads like a bookmark to a web page, and
 * the OS cuts it off long before the end anyway.
 *
 * So in an installed window it says what a music player's window says: the
 * song. Nothing when nothing is loaded, and never once it is being read in a
 * browser — the page keeps the title it was served with, so nothing about the
 * website, or what a crawler sees of it, changes here.
 */
export default function DesktopTitle() {
  const track = usePlayer((s) => s.tracks[s.index]);

  useEffect(() => {
    if (!isStandalone()) return;
    const song = track?.title?.trim();
    document.title = song
      ? `${song}${track?.artist ? ` · ${track.artist}` : ''}`
      : SITE_NAME;
  }, [track]);

  return null;
}
