'use client';

import { usePlayer } from '@/store/player';
import { clearList } from '@/lib/actions';
import { Close, Headphones, List, Lyrics as LyricsIcon, Swap } from '@/components/icons';
import Settings from '@/components/Settings';
import {
  BufferingBadge,
  ProgressRow,
  TransportRow,
  VolumeControl,
} from '@/components/Transport';

/**
 * Theater chrome. These are rendered as the first and last rows of
 * <PlayerHost/>'s grid, with the video as the middle row — so the controls and
 * the video occupy their own tracks and cannot overlap at any viewport size.
 * (They used to be a separate fixed layer on top, which is exactly how they
 * ended up sitting over each other.)
 */

export function TheaterHeader() {
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const listTitle = usePlayer((s) => s.listTitle);
  const toggleVideoMode = usePlayer((s) => s.toggleVideoMode);
  const set = usePlayer((s) => s.set);
  const track = tracks[index];

  return (
    // min-w-0 on the grid item itself, not just the text wrapper below: a
    // grid/flex item defaults to min-width:auto and will not shrink past its
    // min-content, which for nowrap text is the entire string.
    <header className="flex min-w-0 items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="truncate font-display text-[18px] leading-tight text-cream-50 sm:text-[22px]">
          {track?.title ?? 'Loading…'}
        </p>
        <p className="mt-1 truncate text-[10.5px] uppercase tracking-[0.18em] text-cream-400">
          {track?.artist || listTitle || 'Now playing'}
          {tracks.length > 1 && ` · ${index + 1}/${tracks.length}`}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          className="pill !py-1.5 !text-[11.5px]"
          onClick={() => set({ lyricsOpen: !usePlayer.getState().lyricsOpen })}
        >
          <LyricsIcon className="text-[14px] text-gold-400" />
          <span className="hidden sm:inline">Lyrics</span>
        </button>
        <button
          type="button"
          className="pill !py-1.5 !text-[11.5px]"
          onClick={() => set({ queueOpen: true })}
        >
          <List className="text-[14px] text-gold-400" />
          <span className="hidden sm:inline">Queue</span>
        </button>
        <button
          type="button"
          className="pill !py-1.5 !text-[11.5px]"
          onClick={toggleVideoMode}
          aria-label="Leave theater mode"
        >
          <Headphones className="text-[14px] text-gold-400" />
          <span className="hidden sm:inline">Just listen</span>
          <Close className="text-[13px] sm:hidden" />
        </button>
      </div>
    </header>
  );
}

export function TheaterControls() {
  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="glass-strong rounded-2xl px-4 py-3.5 shadow-lift sm:px-6">
        <ProgressRow compact />
        <div className="mt-2.5">
          <TransportRow size="sm" />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-2">
          <VolumeControl />
          <Settings />
          <button
            type="button"
            onClick={clearList}
            className="pill !py-1.5 !text-[11.5px]"
            aria-label="Change playlist"
          >
            <Swap className="text-[14px] text-gold-400" />
            Change playlist
          </button>
          <BufferingBadge />
        </div>
      </div>
    </div>
  );
}
