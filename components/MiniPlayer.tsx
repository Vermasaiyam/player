'use client';

import { useEffect, useRef, useState } from 'react';
import { useDesktop } from '@/lib/useDesktop';
import { usePlayer } from '@/store/player';
import { clearList } from '@/lib/actions';
import Artwork from '@/components/Artwork';
import { AdMiniRow } from '@/components/Ads';
import { fmtTime } from '@/lib/format';
import { Heart, Next, Pause, Play } from '@/components/icons';
import { labelled } from '@/lib/labelled';
import { isLikedSong } from '@/lib/ownLists';

/**
 * The bar that arrives when the real transport scrolls away.
 *
 * Anchored to the transport ITSELF with an IntersectionObserver, not to a
 * scroll offset. A pixel threshold is wrong the moment anything above it
 * changes height — a longer title, a wrapped artist line, a phone in landscape
 * — and it has to be recomputed on every scroll event. This asks the browser
 * one question once: is the real one still on screen? If it is, this stays out
 * of the way.
 *
 * Bottom rather than top: it is where every player people already use puts it,
 * and on a phone it is where the thumb already is. The top of the page is where
 * the clock and the panels live, and a second bar there would fight them.
 */
export default function MiniPlayer() {
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const playing = usePlayer((s) => s.playing);
  const adPlaying = usePlayer((s) => s.adPlaying);
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const listArt = usePlayer((s) => s.listArt);
  const videoMode = usePlayer((s) => s.videoMode);
  const homeOpen = usePlayer((s) => s.homeOpen);
  const detailOpen = usePlayer((s) => s.detailKey !== null || s.artistView !== null);
  const seek = usePlayer((s) => s.seek);
  const toggle = usePlayer((s) => s.toggle);
  const next = usePlayer((s) => s.next);
  const toggleLikeSong = usePlayer((s) => s.toggleLikeSong);
  const likeTrack = tracks[index];
  const liked = usePlayer((s) => isLikedSong(s.songs, likeTrack));

  const [away, setAway] = useState(false);
  const track = tracks[index];

  /**
   * Back to the song, full screen.
   *
   * Two things stand between the bar and the player, and both have to go: home
   * may be open in the player's place, and the page may simply be scrolled past
   * it. Leaving home first, then scrolling on the next frame — the player is
   * not in the document until that state has rendered.
   */
  const openSong = () => {
    if (dragged.current) {
      dragged.current = false; // that was a swipe, not a tap
      return;
    }
    // Close every overlay that sits over the player — home, queue, library AND a
    // detail overlay (an artist / playlist page). The bar is shown on top of
    // those too (see `detailOpen`), so without closing them the scroll went to
    // the player UNDERNEATH the still-open overlay and the tap looked dead.
    usePlayer.setState({
      homeOpen: false,
      queueOpen: false,
      libraryOpen: false,
      detailKey: null,
      artistView: null,
    });
    requestAnimationFrame(() => {
      document.getElementById('player')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  /**
   * SWIPE THE BAR AWAY TO STOP AND CLEAR.
   *
   * Dragging it left or right past a threshold clears the queue — the bar goes,
   * and with it the now-playing highlight everywhere else. Started only off the
   * bar itself, never a button or the scrubber, so the controls keep working.
   */
  const [dragX, setDragX] = useState(0);
  const dragFrom = useRef<number | null>(null);
  /**
   * Whether the pointer actually moved. The bar is now tappable to reopen the
   * song, and without this every swipe would ALSO fire that tap on release —
   * dismissing the queue and opening the player in the same gesture.
   */
  const dragged = useRef(false);
  const DISMISS = 110;
  const onPointerDown = (e: React.PointerEvent) => {
    // The transport and the scrubber are excluded so their own gestures work.
    // The title block is NOT: it fills most of the bar, and refusing to start a
    // swipe there would leave almost nowhere to swipe from.
    if ((e.target as HTMLElement).closest('input, a, button:not([data-open])')) return;
    dragged.current = false;
    dragFrom.current = e.clientX;
    // NOT setPointerCapture here. Capturing on a plain click retargets the click
    // to THIS div, so the "Back to the song" button's onClick never fired and
    // tapping the bar did nothing. Capture only once a real drag begins (below).
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (dragFrom.current == null) return;
    const dx = e.clientX - dragFrom.current;
    if (Math.abs(dx) > 6 && !dragged.current) {
      dragged.current = true; // a real swipe now — take the pointer so it tracks
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        /* capture can fail if the pointer already ended */
      }
    }
    setDragX(dx);
  };
  const onPointerUp = () => {
    if (dragFrom.current == null) return;
    const dx = dragX;
    dragFrom.current = null;
    setDragX(0);
    if (Math.abs(dx) > DISMISS) clearList();
  };

  useEffect(() => {
    /**
     * EVERY place that shows the current song, not just the full player: home
     * has its own now-playing card, and the bar must stay away while that one
     * is on screen too.
     */
    const targets = Array.from(document.querySelectorAll('[data-nowplaying]'));
    // Nothing on the page is showing the song, so the bar is the only thing
     // that can. (Home used to be handled by forcing the bar up whenever it was
     // open, which is what put a bar under a card that already said the same.)
    if (!targets.length) {
      setAway(true);
      return;
    }

    /**
     * `rootMargin` trims the bottom of the viewport so the bar appears while a
     * sliver of the real transport is still visible, rather than at the exact
     * moment it vanishes. Handing over a beat early reads as one control moving
     * down the page; handing over exactly on the boundary reads as a flicker,
     * and flickers at a boundary are what make sticky bars feel cheap.
     */
    const visible = new Set<Element>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target);
          else visible.delete(entry.target);
        }
        setAway(visible.size === 0);
      },
      { rootMargin: '0px 0px -96px 0px' },
    );
    for (const target of targets) observer.observe(target);
    return () => observer.disconnect();
    /**
     * Re-observed when the queue appears or is cleared, since the element it
     * watches only exists while something is loaded — AND when home closes.
     *
     * Home renders in the player's place, so while it was open there was no
     * transport to watch and this effect returned having observed nothing.
     * Coming back to the song did not re-run it, so `away` was stuck false and
     * the bar never reappeared on scroll again for the rest of the session.
     */
  }, [tracks.length, homeOpen, videoMode]);

  /**
   * ROOM AT THE END OF THE PAGE, on the body itself.
   *
   * The bar is `fixed`, so nothing in the document knows it is there and it
   * covered the last of the footer — which could not then be scrolled to at
   * all. A spacer element rendered next to the bar did NOT work: this component
   * is mounted outside the scrolling content, so its sibling landed nowhere
   * useful. Padding the body is structure-independent and cannot miss.
   */
  // Theater already shows its own controls under the video, and a second set
  // over the top of a film is noise.
  /**
   * Up whenever the full player is not on screen — and always, for the whole of
   * home.
   *
   * Home has its own now-playing shelf, so for a moment this was left to the
   * observer like everywhere else. Wrong: home is where you go to look for
   * something else, the shelf scrolls away within a screen of it, and the bar
   * is the only transport there is. Asked for explicitly, and it is the right
   * call — the shelf is a list to pick from, not a transport.
   */
  // Also over the playlist detail overlay (z below this bar), so the now-playing
  // transport stays reachable there — the app's detail screen keeps it too.
  // On a wide screen the bottom bar is <DesktopBar/>, always there — this one
  // would sit on top of it.
  const desktop = useDesktop();
  const shown = (away || homeOpen || detailOpen) && !videoMode && Boolean(track) && !desktop;
  const progress = duration > 0 ? Math.min(100, (position / duration) * 100) : 0;

  /**
   * ROOM AT THE END OF THE PAGE, on the body itself.
   *
   * The bar is `fixed`, so nothing in the document knows it is there and it
   * covered the last of the footer — which could not then be scrolled to at
   * all. A spacer element rendered beside the bar did NOT work: this component
   * is mounted outside the scrolling content, so its sibling landed nowhere
   * useful. Padding the body is structure-independent and cannot miss.
   */
  useEffect(() => {
    // The footer is the last thing on the page, so this is the element the bar
    // actually covers. Padding the BODY did nothing — the page scrolls inside
    // its own container, not the body — which is why this targets the thing
    // being hidden rather than the thing doing the scrolling.
    /**
     * Also published as a variable on the root, so anything else that ends at
     * the bottom of the screen can clear the bar too. A bottom sheet's last row
     * sat under it and could not be scrolled to — the same fault as the
     * footer's, in a place padding the footer cannot reach.
     */
    document.documentElement.style.setProperty('--mini-bar', shown ? '5.5rem' : '0px');

    const footer = document.querySelector('footer');
    if (!footer) return;
    const style = (footer as HTMLElement).style;
    style.paddingBottom = shown ? '5.5rem' : '';
    return () => {
      style.paddingBottom = '';
    };
  }, [shown]);

  return (
    <>
      <div
        aria-hidden={!shown}
        className={`fixed inset-x-0 bottom-0 z-40 transition-transform duration-300 ease-out ${
        shown ? 'translate-y-0' : 'pointer-events-none translate-y-full'
      }`}
    >
      {/*
        `pb-[env(safe-area-inset-bottom)]` and nothing else at the bottom: on an
        iPhone the home indicator sits over the last few millimetres, and a play
        button underneath it cannot be pressed.
      */}
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={{
          transform: dragX ? `translateX(${dragX}px)` : undefined,
          opacity: dragX ? Math.max(0.3, 1 - Math.abs(dragX) / 260) : undefined,
          transition: dragX ? 'none' : 'transform 200ms ease, opacity 200ms ease',
          touchAction: 'pan-y',
        }}
        className="glass mx-auto w-full border-t border-white/10 bg-ink-900/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl">
        {/*
          The progress line doubles as the seam between the page and the bar —
          and as the scrubber.

          Drawn 2px tall but GRABBED through a 16px invisible range input laid
          over it. A 2px target cannot be hit with a finger; every player people
          already use makes this draggable, and a line that fills up but refuses
          to be moved reads as broken rather than as decoration.
        */}
        {/* While a spot is sounding the bar shows the spot — its picture, its
            words, its own line — with no like and no next. */}
        {adPlaying ? <AdMiniRow /> : <>
        <div className="relative h-[2px] w-full bg-white/[0.06]">
          <div
            className="h-full bg-gold-400/70 transition-[width] duration-500 ease-linear"
            style={{ width: `${progress}%` }}
          />
          <input
            type="range"
            min={0}
            max={Math.max(duration, 1)}
            step={1}
            value={Math.min(position, duration || 0)}
            onChange={(e) => seek(Number(e.target.value))}
            disabled={!(duration > 0)}
            {...labelled('Seek')}
            aria-valuetext={duration > 0 ? `${fmtTime(position)} of ${fmtTime(duration)}` : 'Loading track length'}
            className="absolute inset-x-0 -top-[7px] h-4 w-full cursor-pointer appearance-none bg-transparent opacity-0 disabled:cursor-default"
          />
        </div>

        <div className="mx-auto flex max-w-4xl items-center gap-3 px-3 py-2.5 sm:px-5">
          {/*
            The picture and the words are one big button back to the song —
            what tapping the bar does in every player people already use. It is
            excluded from the swipe guard above rather than from the swipe
            itself, so the bar can still be thrown off the screen from here.
          */}
          <button
            type="button"
            data-open
            onClick={openSong}
            {...labelled('Back to the song')}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left transition hover:opacity-90"
          >
            <Artwork
              track={track ?? {}}
              listArt={listArt}
              width={40}
              height={40}
              className="h-10 w-10 shrink-0 rounded-lg object-cover ring-1 ring-white/10"
              fallback={<span className="h-10 w-10 shrink-0 rounded-lg bg-white/[0.06] ring-1 ring-white/10" />}
            />

            <span className="min-w-0 flex-1">
              <span className="block truncate text-[0.8125rem] leading-tight text-cream-50">
                {track?.title ?? 'Loading…'}
              </span>
              <span className="mt-0.5 block truncate text-[0.6875rem] text-cream-600">
                {track?.artist || `${index + 1} of ${tracks.length}`}
              </span>
            </span>
          </button>

          <div className="flex shrink-0 items-center gap-0.5">
            {/* Like the current song, in place of Previous — a one-tap like
                from the mini bar. Disabled until the track has an id to key on. */}
            <button
              type="button"
              onClick={() => likeTrack && toggleLikeSong(likeTrack)}
              disabled={!likeTrack?.id}
              aria-pressed={liked}
              {...labelled(liked ? 'Unlike' : 'Like')}
              className={`icon-btn h-9 w-9 text-[0.9375rem] ${liked ? 'text-gold-400' : ''}`}
            >
              <Heart className={liked ? 'fill-current' : ''} />
            </button>

            <button
              type="button"
              onClick={toggle}
              {...labelled(playing ? 'Pause' : 'Play')}
              className="grid h-10 w-10 place-items-center rounded-full bg-cream-50 text-[0.875rem] text-ink-900 transition hover:bg-white active:scale-95"
            >
              {playing ? <Pause /> : <Play />}
            </button>

            <button
              type="button"
              onClick={next}
              {...labelled('Next track')}
              className="icon-btn h-9 w-9 text-[0.9375rem]"
            >
              <Next />
            </button>
          </div>
        </div>
        </>}
      </div>
    </div>
    </>
  );
}
