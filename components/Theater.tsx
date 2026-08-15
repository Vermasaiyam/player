'use client';

import { useEffect, useState, type RefObject } from 'react';
import { usePlayer } from '@/store/player';
import { clearList } from '@/lib/actions';
import { canFullscreen, enterLandscape, exitLandscape, fullscreenElement } from '@/lib/fullscreen';
import { Close, Expand, Headphones, List, Lyrics as LyricsIcon, Swap } from '@/components/icons';
import Settings from '@/components/Settings';
import {
  BufferingBadge,
  ProgressRow,
  TransportRow,
  VolumeControl,
} from '@/components/Transport';
import { labelled } from '@/lib/labelled';

/**
 * Theater chrome. These are rendered as the first and last rows of
 * <PlayerHost/>'s grid, with the video as the middle row — so the controls and
 * the video occupy their own tracks and cannot overlap at any viewport size.
 * (They used to be a separate fixed layer on top, which is exactly how they
 * ended up sitting over each other.)
 */

export function TheaterHeader({ stage }: { stage?: RefObject<HTMLDivElement> }) {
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
        <p className="truncate font-display text-[1.125rem] leading-tight text-cream-50 sm:text-[1.375rem]">
          {track?.title ?? 'Loading…'}
        </p>
        <p className="mt-1 truncate text-[0.65625rem] uppercase tracking-[0.18em] text-cream-400">
          {track?.artist || listTitle || 'Now playing'}
          {tracks.length > 1 && ` · ${index + 1}/${tracks.length}`}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {stage && <FullScreenButton stage={stage} />}
        <button
          type="button"
          className="pill !py-1.5 !text-[0.71875rem]"
          onClick={() => set({ lyricsOpen: !usePlayer.getState().lyricsOpen })}
        >
          <LyricsIcon className="text-[0.875rem] text-gold-400" />
          <span className="hidden sm:inline">Lyrics</span>
        </button>
        {/* Queue only where the page header is not there to carry it: it sits
            directly above this one everywhere else, with a count on it, and a
            second copy two rows apart was clutter. On a sideways phone that
            header is hidden to give the picture its height back, so this is the
            only way back to the queue. */}
        <button
          type="button"
          className="pill hidden !py-1.5 !text-[0.71875rem] landscape:max-lg:inline-flex"
          onClick={() => set({ queueOpen: !usePlayer.getState().queueOpen })}
          {...labelled('Queue')}
        >
          <List className="text-[0.875rem] text-gold-400" />
        </button>
        <button
          type="button"
          className="pill !py-1.5 !text-[0.71875rem]"
          onClick={toggleVideoMode}
          aria-label="Leave theater mode"
        >
          <Headphones className="text-[0.875rem] text-gold-400" />
          <span className="hidden sm:inline">Just listen</span>
          <Close className="text-[0.8125rem] sm:hidden" />
        </button>
      </div>
    </header>
  );
}

/**
 * Fills the screen with the video and, on a phone, turns it sideways.
 *
 * Hidden where a fullscreen request cannot succeed at all (iPhone Safari does
 * not implement it on ordinary elements) rather than offered and then doing
 * nothing — theater mode there is already sized to fill a rotated screen, which
 * is the same picture reached by turning the phone.
 */
function FullScreenButton({ stage }: { stage: RefObject<HTMLDivElement> }) {
  const [offered, setOffered] = useState(false);
  const [on, setOn] = useState(false);

  // After mount: `document.fullscreenEnabled` does not exist on the server, and
  // neither does the element being asked about.
  useEffect(() => {
    setOffered(canFullscreen(stage.current));
    const sync = () => setOn(Boolean(fullscreenElement()));
    sync();
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
    };
  }, [stage]);

  if (!offered) return null;

  return (
    <button
      type="button"
      className="pill !py-1.5 !text-[0.71875rem]"
      aria-pressed={on}
      onClick={() => {
        const element = stage.current;
        if (!element) return;
        void (on ? exitLandscape() : enterLandscape(element));
      }}
      {...labelled(on ? 'Leave full screen' : 'Full screen, sideways on a phone')}
    >
      {on ? <Close className="text-[0.8125rem] text-gold-400" /> : <Expand className="text-[0.875rem] text-gold-400" />}
      <span className="hidden sm:inline">{on ? 'Exit full screen' : 'Full screen'}</span>
    </button>
  );
}

export function TheaterControls() {
  return (
    <div className="mx-auto w-full max-w-3xl">
      {/* Tighter on a sideways phone, where every row of padding is a row the
          picture does not get. */}
      <div className="glass-strong rounded-2xl px-4 py-3.5 shadow-lift sm:px-6 landscape:max-lg:py-2">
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
            className="pill !py-1.5 !text-[0.71875rem]"
            aria-label="Change playlist"
          >
            <Swap className="text-[0.875rem] text-gold-400" />
            Change playlist
          </button>
          <BufferingBadge />
        </div>
      </div>
    </div>
  );
}
