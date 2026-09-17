'use client';

import { useEffect, useState, type RefObject } from 'react';
import { usePlayer } from '@/store/player';
import { canFullscreen, enterLandscape, exitLandscape, fullscreenElement } from '@/lib/fullscreen';
import { fmtTime } from '@/lib/format';
import {
  Close,
  Expand,
  Headphones,
  Heart,
  List,
  Lyrics as LyricsIcon,
  Next,
  Pause,
  Play,
  Prev,
  Share,
  Swap,
} from '@/components/icons';
import Settings from '@/components/Settings';
import {
  BufferingBadge,
  ProgressRow,
  TransportRow,
  VolumeControl,
} from '@/components/Transport';
import { labelled } from '@/lib/labelled';
import { isLikedSong } from '@/lib/ownLists';

/**
 * Theater chrome. These are rendered as the first and last rows of
 * <PlayerHost/>'s grid, with the video as the middle row — so the controls and
 * the video occupy their own tracks and cannot overlap at any viewport size.
 * (They used to be a separate fixed layer on top, which is exactly how they
 * ended up sitting over each other.)
 */

export function TheaterHeader({
  stage,
  onExit,
}: {
  stage?: RefObject<HTMLDivElement>;
  /**
   * Only passed when the panel has filled a sideways phone. Nothing in the app
   * can un-rotate a handset, so that state needs a door — without one, turning
   * the phone would be a one-way trip into a screen with no page behind it.
   */
  onExit?: () => void;
}) {
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const listTitle = usePlayer((s) => s.listTitle);
  const toggleVideoMode = usePlayer((s) => s.toggleVideoMode);
  const toggleLikeSong = usePlayer((s) => s.toggleLikeSong);
  const set = usePlayer((s) => s.set);
  const track = tracks[index];
  const liked = usePlayer((s) => isLikedSong(s.songs, track));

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
        {/*
          Instead of the fullscreen button, never alongside it. Sideways the
          screen is already full, so offering to fill it again is a control that
          cannot do anything — and two buttons that both look like "fullscreen"
          is worse than one that plainly says how to get out.

          `exitLandscape` as well as the state change, in case this got here
          through the real Fullscreen API on a device that has it: leaving our
          layout while the browser stayed fullscreen would look like the button
          had failed.
        */}
        {onExit ? (
          <button
            type="button"
            className="pill !py-1.5 !text-[0.71875rem]"
            onClick={() => {
              void exitLandscape();
              onExit();
            }}
            {...labelled('Exit full screen')}
          >
            <Close className="text-[0.875rem] text-gold-400" />
            <span className="hidden sm:inline">Exit full screen</span>
          </button>
        ) : (
          stage && <FullScreenButton stage={stage} />
        )}
        <button
          type="button"
          className={`pill !py-1.5 !text-[0.71875rem] ${liked ? 'text-gold-400' : ''}`}
          onClick={() => track && toggleLikeSong(track)}
          disabled={!track?.id}
          aria-pressed={liked}
          {...labelled(liked ? 'Unlike' : 'Like')}
        >
          <Heart className={liked ? 'fill-current text-gold-400' : 'text-gold-400'} />
          <span className="hidden sm:inline">{liked ? 'Liked' : 'Like'}</span>
        </button>
        <button
          type="button"
          className="pill !py-1.5 !text-[0.71875rem]"
          onClick={() => set({ lyricsOpen: !usePlayer.getState().lyricsOpen })}
        >
          <LyricsIcon className="text-[0.875rem] text-gold-400" />
          <span className="hidden sm:inline">Lyrics</span>
        </button>
        {/* The same share card the player offers — beside Like, where the
            eye goes for "about this song" controls, in the window and in the
            floating band a sideways phone shows. */}
        <button
          type="button"
          className="pill !py-1.5 !text-[0.71875rem]"
          onClick={() => set({ shareOpen: 'song' })}
          {...labelled('Share')}
        >
          <Share className="text-[0.875rem] text-gold-400" />
          <span className="hidden sm:inline">Share</span>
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

/**
 * What theater shows once it has been scrolled past: the picture, small, still
 * playing, with enough control not to have to scroll back up.
 *
 * Only the words and buttons live here — the video is the panel's own middle
 * row, pinned beside this by <PlayerHost/>. Nothing about the embed moves, so
 * nothing about it restarts.
 */
export function TheaterMiniChrome() {
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const playing = usePlayer((s) => s.playing);
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const seek = usePlayer((s) => s.seek);
  const toggle = usePlayer((s) => s.toggle);
  const next = usePlayer((s) => s.next);
  const prev = usePlayer((s) => s.prev);
  const track = tracks[index];
  const progress = duration > 0 ? Math.min(100, (position / duration) * 100) : 0;

  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[0.8125rem] leading-tight text-cream-50">
          {track?.title ?? 'Loading…'}
        </p>
        <p className="mt-0.5 truncate text-[0.6875rem] text-cream-600">
          {track?.artist || `${index + 1} of ${tracks.length}`}
        </p>
        {/*
          Drawn 2px tall and grabbed through a 16px invisible range laid over
          it — a 2px target cannot be hit with a finger, and a line that fills
          but refuses to be dragged reads as broken rather than as decoration.
        */}
        <div className="relative mt-1.5 h-[2px] w-full bg-white/[0.08]">
          <div className="h-full bg-gold-400/70 transition-[width] duration-500 ease-linear" style={{ width: `${progress}%` }} />
          <input
            type="range"
            min={0}
            max={Math.max(duration, 1)}
            step={1}
            value={Math.min(position, duration || 0)}
            onChange={(e) => seek(Number(e.target.value))}
            disabled={!(duration > 0)}
            aria-valuetext={duration > 0 ? `${fmtTime(position)} of ${fmtTime(duration)}` : 'Loading track length'}
            {...labelled('Seek')}
            className="absolute inset-x-0 -top-[7px] h-4 w-full cursor-pointer appearance-none bg-transparent opacity-0 disabled:cursor-default"
          />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        <button type="button" onClick={prev} {...labelled('Previous track')} className="icon-btn h-9 w-9 text-[0.9375rem]">
          <Prev />
        </button>
        <button
          type="button"
          onClick={toggle}
          {...labelled(playing ? 'Pause' : 'Play')}
          className="grid h-10 w-10 place-items-center rounded-full bg-cream-50 text-[0.875rem] text-ink-900 transition hover:bg-white active:scale-95"
        >
          {playing ? <Pause /> : <Play />}
        </button>
        <button type="button" onClick={next} {...labelled('Next track')} className="icon-btn h-9 w-9 text-[0.9375rem]">
          <Next />
        </button>
      </div>
    </div>
  );
}

export function TheaterControls() {
  return (
    <div className="mx-auto w-full max-w-3xl">
      {/* Tighter on a sideways phone, where every row of padding is a row the
          picture does not get.

          `relative z-20` is for the settings popover, which opens UPWARDS from
          this card and so reaches over the video above it. `backdrop-filter`
          makes this card its own stacking context, which trapped the popover's
          own z-50 inside it — the panel came out behind the picture and was
          cut off along the video's bottom edge, taking the whole Speed section
          with it. Lifting the card lifts everything it contains. */}
      <div className="glass-strong relative z-20 rounded-2xl px-4 py-3.5 shadow-lift sm:px-6 landscape:max-lg:py-2">
        <ProgressRow compact />
        <div className="mt-2.5">
          <TransportRow size="sm" />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-2">
          <VolumeControl />
          <Settings />
          <button
            type="button"
            // Open the library right here — pick another saved playlist or add
            // one — instead of clearing back to an empty screen.
            onClick={() => usePlayer.getState().set({ libraryOpen: true })}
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
