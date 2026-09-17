'use client';

import { useEffect } from 'react';
import { usePlayer } from '@/store/player';
import { useDesktop } from '@/lib/useDesktop';
import { labelled } from '@/lib/labelled';
import Artwork from '@/components/Artwork';
import { ProgressRow, TransportRow, VolumeControl } from '@/components/Transport';
import { Heart, List, Lyrics as LyricsIcon, Screen } from '@/components/icons';
import { isLikedSong } from '@/lib/ownLists';

/**
 * The player bar along the bottom of the desktop layout — Spotify's: the
 * song and a heart on the left, transport and the seek bar in the middle,
 * lyrics / queue / video / volume on the right. Wide screens only; a phone has
 * <MiniPlayer/>. Always there once a song exists, so the page's other columns
 * never need their own transport.
 */
export default function DesktopBar() {
  const desktop = useDesktop();
  const track = usePlayer((s) => s.tracks[s.index]);
  const listArt = usePlayer((s) => s.listArt);
  const liked = usePlayer((s) => isLikedSong(s.songs, track));
  const toggleLikeSong = usePlayer((s) => s.toggleLikeSong);
  const lyricsOpen = usePlayer((s) => s.lyricsOpen);
  const queueOpen = usePlayer((s) => s.queueOpen);
  const videoMode = usePlayer((s) => s.videoMode);
  const toggleVideoMode = usePlayer((s) => s.toggleVideoMode);
  const set = usePlayer((s) => s.set);

  const shown = desktop && Boolean(track);

  // Room at the end of the page and under the sheets, the way MiniPlayer does
  // it (`--mini-bar` is what a sheet's last row clears).
  useEffect(() => {
    if (!shown) return;
    document.documentElement.style.setProperty('--mini-bar', '5.75rem');
    const footer = document.querySelector('footer') as HTMLElement | null;
    if (footer) footer.style.paddingBottom = '5.75rem';
    return () => {
      document.documentElement.style.setProperty('--mini-bar', '0px');
      if (footer) footer.style.paddingBottom = '';
    };
  }, [shown]);

  if (!shown || !track) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-ink-900/95 backdrop-blur-xl">
      <div className="grid h-[5.75rem] grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)] items-center gap-4 px-4">
        {/* ── the song ─────────────────────────────────────────────── */}
        <div className="flex min-w-0 items-center gap-3">
          <Artwork
            track={track}
            listArt={listArt}
            width={56}
            height={56}
            className="h-14 w-14 shrink-0 rounded-lg object-cover ring-1 ring-white/10"
            fallback={<span className="h-14 w-14 shrink-0 rounded-lg bg-white/[0.06] ring-1 ring-white/10" />}
          />
          <div className="min-w-0">
            <p className="truncate text-[0.8125rem] font-medium text-cream-50">{track.title ?? 'Loading…'}</p>
            {track.artist && <p className="truncate text-[0.71875rem] text-cream-400">{track.artist}</p>}
          </div>
          <button
            type="button"
            onClick={() => toggleLikeSong(track)}
            disabled={!track.id}
            aria-pressed={liked}
            {...labelled(liked ? 'Unlike' : 'Like')}
            className={`icon-btn h-9 w-9 shrink-0 text-[1rem] ${liked ? 'text-gold-400' : ''}`}
          >
            <Heart className={liked ? 'fill-current' : ''} />
          </button>
        </div>

        {/* ── transport + seek ─────────────────────────────────────── */}
        <div className="flex min-w-0 flex-col items-stretch justify-center gap-1">
          <TransportRow size="sm" />
          <ProgressRow compact />
        </div>

        {/* ── panels + volume ──────────────────────────────────────── */}
        <div className="flex min-w-0 items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => set({ lyricsOpen: !lyricsOpen })}
            aria-pressed={lyricsOpen}
            {...labelled('Lyrics')}
            className={`icon-btn h-9 w-9 text-[1rem] ${lyricsOpen ? 'text-gold-400' : ''}`}
          >
            <LyricsIcon />
          </button>
          <button
            type="button"
            onClick={() => set({ queueOpen: !queueOpen })}
            aria-pressed={queueOpen}
            {...labelled('Queue')}
            className={`icon-btn h-9 w-9 text-[1rem] ${queueOpen ? 'text-gold-400' : ''}`}
          >
            <List />
          </button>
          <button
            type="button"
            onClick={toggleVideoMode}
            aria-pressed={videoMode}
            {...labelled(videoMode ? 'Just listen' : 'Watch the video')}
            className={`icon-btn h-9 w-9 text-[1rem] ${videoMode ? 'text-gold-400' : ''}`}
          >
            <Screen />
          </button>
          <div className="ml-2">
            <VolumeControl />
          </div>
        </div>
      </div>
    </div>
  );
}
