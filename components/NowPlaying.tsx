'use client';

import { useEffect, useRef, useState } from 'react';
import { usePlayer, type Track } from '@/store/player';
import { saveCurrentList } from '@/lib/actions';
import { artistNames } from '@/lib/format';
import {
  External,
  Heart,
  Library,
  Lyrics as LyricsIcon,
  More,
  Plus,
  Screen,
  Share,
  Swap,
} from '@/components/icons';
import { AdNowPlaying, AdPlayerStrip } from '@/components/Ads';
import Artwork from '@/components/Artwork';
import Settings from '@/components/Settings';
import ReportProblem from '@/components/ReportProblem';
import LyricsCard from '@/components/LyricsCard';
import {
  BufferingBadge,
  ProgressRow,
  TransportRow,
  VolumeControl,
} from '@/components/Transport';
import { labelled } from '@/lib/labelled';
import { isLikedSong } from '@/lib/ownLists';

export default function NowPlaying() {
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const listId = usePlayer((s) => s.listId);
  const listTitle = usePlayer((s) => s.listTitle);
  const listArt = usePlayer((s) => s.listArt);
  const buffering = usePlayer((s) => s.buffering);
  const saved = usePlayer((s) => Boolean(listId && s.library.some((l) => l.list === listId)));
  const toggleVideoMode = usePlayer((s) => s.toggleVideoMode);
  const toggleLikeSong = usePlayer((s) => s.toggleLikeSong);
  const backgroundUnavailable = usePlayer((s) => s.backgroundUnavailable);
  const canvasEnabled = usePlayer((s) => s.canvasEnabled);
  const playing = usePlayer((s) => s.playing);
  const set = usePlayer((s) => s.set);
  const next = usePlayer((s) => s.next);
  const prev = usePlayer((s) => s.prev);
  // Swipe across the cover to change songs (Spotify-style): the touch start, so
  // touchend can tell a horizontal fling (change song) from a tap or a scroll.
  const swipe = useRef<{ x: number; y: number } | null>(null);
  // One sheet, two ways in: the More menu, and the line under the lyrics.
  const [reporting, setReporting] = useState(false);

  // Only phones freeze a backgrounded tab — on a laptop the embed keeps playing
  // with another window in front, so the "won't background" note would be wrong
  // there. `(hover: none) and (pointer: coarse)` is the touch-phone/tablet test.
  const [onPhone, setOnPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(hover: none) and (pointer: coarse)');
    const read = () => setOnPhone(mq.matches);
    read();
    mq.addEventListener('change', read);
    return () => mq.removeEventListener('change', read);
  }, []);

  const track = tracks[index];
  // Positive only: a negative `l` is an UNLIKE tombstone, not a like. Reading it
  // as liked left the heart filled after an unlike, so the next tap re-liked the
  // song — which then synced up and "came back" after a sign out/in.
  const liked = usePlayer((s) => isLikedSong(s.songs, track));
  const adPlaying = usePlayer((s) => s.adPlaying);
  if (!track) return null;

  const query = encodeURIComponent(`${track.title ?? ''} ${track.artist ?? ''}`.trim());

  return (
    <article
      // Watched by <MiniPlayer/>: while this is on screen the bar stays away.
      data-nowplaying
      className="mx-auto w-full max-w-[560px] animate-fade-up px-5 text-center sm:px-6"
    >
      {/* While a spot is sounding it IS what is playing, so the picture, the
          words and the bar are the ad's. No next, no previous: there is
          nothing on either side of it. */}
      {adPlaying ? <AdNowPlaying /> : <>
      {/* ── artwork ─────────────────────────────────────────────────────── */}
      {/*
        THE 3D SCENE IS THE PICTURE ALONE. Everything drawn over it — the
        buffering veil, the Watch video button — is a sibling of it, not a child.
        See the note on the inner div.
      */}
      <div
        data-tour="artwork"
        className="relative mx-auto aspect-square w-[min(66vw,272px)] sm:w-[300px]"
        // Right-to-left plays the next song, left-to-right the previous — the
        // same gesture as the app. A horizontal fling only (must beat the
        // vertical delta), so a scroll or a tap on the cover is left alone.
        onTouchStart={(e) => {
          const t = e.touches[0];
          swipe.current = t ? { x: t.clientX, y: t.clientY } : null;
        }}
        onTouchEnd={(e) => {
          const start = swipe.current;
          swipe.current = null;
          const t = e.changedTouches[0];
          if (!start || !t) return;
          const dx = t.clientX - start.x;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(t.clientY - start.y)) {
            if (dx < 0) next();
            else prev();
          }
        }}
      >
        <div className="ambient absolute -inset-6 rounded-[36px] bg-gold-500/10 blur-3xl" />
        {/*
          WHY THE PICTURE HAS A WRAPPER OF ITS OWN.

          `.art-3d` is `perspective` + `transform-style: preserve-3d`, and on
          hover the image lifts with `translateZ(40px)`. Inside a preserve-3d
          parent, siblings are painted by their position in SPACE — not by DOM
          order, and `z-index` does not enter into it. So an image at Z=40 was
          drawn in front of a button sitting at Z=0, and hovering the artwork
          swallowed the Watch video pill (and would have swallowed the buffering
          spinner too). Lifting the button in Z as well would only move the
          collision.

          So the 3D context wraps nothing but the picture. The chrome lives
          outside it, where ordinary stacking applies and nothing can lift over
          it. `inset-0` on a square parent keeps the geometry exactly as it was.
        */}
        <div className="art-3d absolute inset-0">
          <Artwork
            track={track}
            listArt={listArt}
            eager
            width={320}
            height={320}
            className={`relative h-full w-full rounded-[26px] object-cover shadow-art ring-1 ring-white/10 ${
              canvasEnabled && playing ? 'canvas-live' : ''
            }`}
            fallback={
              /**
               * Nothing to show. Two very different reasons, and a spinner for
               * both meant an unmatchable Spotify track span forever with no
               * explanation: `missing` is a final answer, not a pending one.
               */
              <div className="relative grid h-full w-full place-items-center gap-2 rounded-[26px] bg-white/[0.04] px-6 text-center ring-1 ring-white/10">
                {track.missing ? (
                  <p className="text-[0.75rem] leading-relaxed text-cream-500">
                    Could not find this song — moving on to the next one.
                  </p>
                ) : (
                  <>
                    {/* The shape of the cover that is coming, sweeping, rather
                        than a spinner in an empty frame. */}
                    <span className="shimmer absolute inset-0 rounded-[26px]" aria-hidden />
                    <p className="relative text-[0.6875rem] text-cream-600">Finding this song…</p>
                  </>
                )}
              </div>
            }
            />
        </div>

        {/*
          A sweep across the cover rather than a spinner over it. The picture is
          already there and still correct; what is happening is that the next
          one is on its way, and a shimmer says that without hiding the one you
          are looking at.
        */}
        {buffering && (
          <span
            className="shimmer-over pointer-events-none absolute inset-0 rounded-[26px]"
            aria-hidden
          />
        )}

        <button
          type="button"
          onClick={toggleVideoMode}
          aria-label="Watch video"
          className="pill absolute -bottom-3 left-1/2 -translate-x-1/2 !py-1.5 !text-[0.71875rem] shadow-lift"
        >
          <Screen className="text-[0.8125rem] text-gold-400" />
          Watch video
        </button>
      </div>

      {/* Admin-configurable promo strip under the artwork. Nothing at all
          while the format is off, so the player is unchanged. */}
      <AdPlayerStrip />

      {/* ── titles ──────────────────────────────────────────────────────── */}
      <div className="mt-10">
        {/*
          An h1, not an h2: when a playlist is loaded this replaces the hero
          entirely, and a page whose only headings start at h2 has no subject —
          both a screen reader's document outline and a crawler read it as one.
          Exactly one h1 exists in either state.
        */}
        <h1 className="text-balance font-display text-[1.875rem] leading-[1.12] tracking-tight text-cream-50 sm:text-[2.375rem]">
          {/*
            A bar the size of a title, sweeping, rather than the words "Loading
            title…" — which read as the name of the song for as long as it was
            there. The real title is still announced when it arrives, because
            the heading itself never leaves the accessibility tree.
          */}
          {track.title ?? (
            <span
              className="shimmer mx-auto block h-[1.6em] w-[min(18rem,80%)] rounded-xl align-middle"
              aria-label="Finding this song"
            />
          )}
        </h1>
        {track.artist &&
          (() => {
            // Tapping the credit opens the artists in this song; a single artist
            // opens straight away, two or more via the sheet. No credit → plain text.
            const names = artistNames(track.artist);
            if (!names.length) {
              return (
                <p className="mt-2.5 text-[0.8125rem] font-medium uppercase tracking-[0.2em] text-cream-400">
                  {track.artist}
                </p>
              );
            }
            return (
              <button
                type="button"
                onClick={() =>
                  names.length === 1
                    ? set({ artistView: names[0] })
                    : set({ artistsOf: track.artist ?? null })
                }
                className="mt-2.5 text-[0.8125rem] font-medium uppercase tracking-[0.2em] text-cream-400 transition-colors hover:text-cream-200"
              >
                {track.artist}
              </button>
            );
          })()}
        {backgroundUnavailable && onPhone && (
          <p className="mx-auto mt-3 max-w-xs text-balance text-[0.6875rem] leading-relaxed text-cream-500">
            {/*
              Names no supplier. Where the sound comes from is Mehfil's
              business, not the listener's — and saying "not on JioSaavn"
              contradicted the FAQ, which tells them the music does not come
              from those services at all. What matters to them is what it means:
              this one stops if they leave, and something else will pick up.
            */}
            This song is only available as a video, so it won&rsquo;t keep playing when you leave
            or lock your screen — Mehfil will move on to the next song that can.
          </p>
        )}
      </div>

      </>}

      {!adPlaying && (
        <div className="mt-7" data-tour="progress">
          <ProgressRow />
        </div>
      )}

      <div className="mt-6" data-tour="transport">
        <TransportRow />
      </div>

      {/* ── footer rows ─────────────────────────────────────────────────── */}
      <div className="mt-7 flex flex-wrap items-center justify-center gap-x-3 gap-y-2.5">
        <VolumeControl />
        <span data-tour="settings">
          <Settings align="center" />
        </span>
        <button
          type="button"
          onClick={() => set({ lyricsOpen: true })}
          className="pill !py-1.5 !text-[0.71875rem]"
        >
          <LyricsIcon className="text-[0.875rem] text-gold-400" />
          Lyrics
        </button>
        <SleepButton />
      </div>

      {/* The lyrics card — the line being sung and the next few, on the
          artwork's colour; tap to open the full lyrics, SHARE to pick lines. */}
      <LyricsCard />

      {/* THE SECOND WAY IN, AND THE ONE PEOPLE WILL FIND. Reporting a broken
          song also lives in the More menu, but a listener whose song has no
          sound is not going to go hunting through a menu — they are looking
          straight at the player. So it sits here, under the lyrics: quiet
          enough to ignore, present enough to notice. Same sheet either way. */}
      <div className="mt-3 flex justify-center">
        {/* The SAME pill the Lyrics and Share buttons use. It was faint
            underlined text, which over artwork this dark read as a caption
            nobody could see — and a report nobody can find reports nothing. */}
        <button type="button" onClick={() => setReporting(true)} className="pill !py-1.5 !text-[0.71875rem]">
          <span className="text-[0.875rem] text-gold-400" aria-hidden>
            ⚑
          </span>
          Report a problem
        </button>
      </div>
      {reporting && <ReportProblem onClose={() => setReporting(false)} />}

      <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-3">
        <p className="max-w-[190px] truncate text-[0.71875rem] text-cream-600">
          {listTitle || (listId ? 'Playlist' : 'Single track')} · {index + 1}/{tracks.length}
        </p>

        <div className="flex items-center gap-2">
          {/* Like, out of the old icon row and onto a labelled pill — the one
              action worth a visible word, the way the app now shows it.
              NO `track.id &&` GUARD: a song from the catalogue has no video id
              until something resolves one, and this hid the heart outright for
              exactly those songs. Likes are keyed by name when there is no id
              (lib/ownLists songKey), so there is nothing left to guard. */}
          <button
            type="button"
            onClick={() => toggleLikeSong(track)}
            aria-pressed={liked}
            className={`pill !py-1.5 !text-[0.71875rem] ${liked ? 'text-gold-400' : ''}`}
          >
            <Heart className={liked ? 'fill-current text-gold-400' : 'text-gold-400'} />
            {liked ? 'Liked' : 'Like'}
          </button>
          {/* Share, on the surface rather than three taps into a menu — the one
              thing people came to the song screen to do that they could not
              find. The menu keeps "Share playlist", which is a different thing. */}
          <button
            type="button"
            onClick={() => set({ shareOpen: 'song' })}
            className="pill !py-1.5 !text-[0.71875rem]"
          >
            <Share className="text-[0.9375rem] text-gold-400" />
            Share
          </button>
          {/* Everything else, once a row of unlabelled icons, now a menu whose
              rows say what they do — no guessing what a glyph means. */}
          <MoreMenu
            track={track}
            listId={listId}
            saved={saved}
            query={query}
            onReport={() => setReporting(true)}
          />
        </div>
      </div>

      <div className="mt-5 flex justify-center">
        <BufferingBadge />
      </div>
    </article>
  );
}

/**
 * Sleep timer — pause after a set time, or at the end of the song. A pill with
 * a small popover of presets; when armed it shows a live countdown and cancels
 * on tap. Mirrors the app's sleep sheet.
 */
function SleepButton() {
  const sleepUntil = usePlayer((s) => s.sleepUntil);
  const setSleepTimer = usePlayer((s) => s.setSleepTimer);
  const sleepAtTrackEnd = usePlayer((s) => s.sleepAtTrackEnd);
  const [open, setOpen] = useState(false);
  const [, force] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  // Tick a countdown while armed.
  useEffect(() => {
    if (sleepUntil == null) return;
    const id = setInterval(() => force((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [sleepUntil]);

  // Close on outside tap.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const left = sleepUntil == null ? null : Math.max(0, sleepUntil - Date.now());
  const label = left == null
    ? 'Sleep'
    : left >= 60000 ? `${Math.round(left / 60000)}m` : `${Math.round(left / 1000)}s`;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`pill !py-1.5 !text-[0.71875rem] ${left != null ? 'text-gold-400' : ''}`}
        aria-expanded={open}
      >
        <MoonIcon className="text-[0.875rem] text-gold-400" />
        {label}
      </button>
      {open && (
        <div className="absolute bottom-full left-1/2 z-30 mb-2 -translate-x-1/2 rounded-xl border border-ink-700 bg-ink-800 p-2 shadow-xl">
          <div className="flex w-max flex-wrap justify-center gap-1.5 max-w-[220px]">
            {[5, 10, 15, 30, 45, 60].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => { setSleepTimer(m * 60000); setOpen(false); }}
                className="pill !py-1 !text-[0.6875rem]"
              >
                {m} min
              </button>
            ))}
            <button
              type="button"
              onClick={() => { sleepAtTrackEnd(); setOpen(false); }}
              className="pill !py-1 !text-[0.6875rem]"
            >
              End of track
            </button>
            {left != null && (
              <button
                type="button"
                onClick={() => { setSleepTimer(null); setOpen(false); }}
                className="pill !py-1 !text-[0.6875rem] text-gold-400"
              >
                Turn off
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function MoonIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} width="1em" height="1em" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

/**
 * The player's overflow menu — what used to be a row of unlabelled icons, now
 * rows that say what they do: change playlist, add to a playlist, save, share,
 * open on YouTube, find on Spotify. Mirrors the app's "⋯" menu so nobody has to
 * decode a glyph. Popover pattern matches Settings (outside-tap closes).
 */
function MoreMenu({
  track,
  listId,
  saved,
  query,
  onReport,
}: {
  track: Track;
  listId: string | null;
  saved: boolean;
  query: string;
  /** Opens the screen's one report sheet — the menu does not own it. */
  onReport: () => void;
}) {
  const set = usePlayer((s) => s.set);
  const trackCount = usePlayer((s) => s.tracks.length);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    // A user scroll closes it too — but listen for the GESTURE (wheel/touch),
    // not `scroll`, so a layout-shift scroll when it opens can't close it at once.
    const close = () => setOpen(false);
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('wheel', close, true);
    window.addEventListener('touchmove', close, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('wheel', close, true);
      window.removeEventListener('touchmove', close, true);
    };
  }, [open]);

  const row =
    'flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-[0.8125rem] text-cream-100 transition hover:bg-white/[0.06]';

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        className="pill !py-1.5 !text-[0.71875rem]"
        aria-expanded={open}
        data-tour="change-list"
        {...labelled('More actions')}
        onClick={() => setOpen((v) => !v)}
      >
        <More className="text-[0.9375rem] text-gold-400" />
        More
      </button>

      {open && (
        <div className="absolute bottom-[calc(100%+10px)] left-1/2 z-50 w-[236px] -translate-x-1/2 rounded-2xl border border-white/10 bg-ink-700 p-2 text-left shadow-lift">
          <button
            type="button"
            className={row}
            onClick={() => {
              set({ libraryOpen: true });
              setOpen(false);
            }}
          >
            <Swap className="text-[0.9375rem] text-gold-400" />
            Change playlist
          </button>
          <button
            type="button"
            className={row}
            onClick={() => {
              set({
                addingSong: {
                  ...(track.id ? { id: track.id } : {}),
                  title: track.title ?? track.query ?? 'Unknown song',
                  ...(track.artist ? { artist: track.artist } : {}),
                  ...(track.art ? { art: track.art } : {}),
                  ...(track.seconds ? { seconds: track.seconds } : {}),
                },
              });
              setOpen(false);
            }}
          >
            <Plus className="text-[0.9375rem] text-gold-400" />
            Add to a playlist
          </button>
          {listId && (
            <button
              type="button"
              className={row}
              onClick={() => {
                saveCurrentList();
                setOpen(false);
              }}
            >
              <Library className={`text-[0.9375rem] ${saved ? 'text-gold-400' : 'text-gold-400'}`} />
              {saved ? 'Saved to library' : 'Save to library'}
            </button>
          )}
          {/* Sharing the SONG is a pill on the player itself now; what is left
              here is the playlist, which has nowhere else to live. */}
          {trackCount > 1 && (
            <button
              type="button"
              className={row}
              onClick={() => {
                set({ shareOpen: 'playlist' });
                setOpen(false);
              }}
            >
              <Share className="text-[0.9375rem] text-gold-400" />
              Share playlist
            </button>
          )}
          <a
            href={`https://open.spotify.com/search/${query}`}
            target="_blank"
            rel="noreferrer noopener"
            className={row}
            onClick={() => setOpen(false)}
          >
            <External className="text-[0.9375rem] text-gold-400" />
            Find on Spotify
          </a>
          {/* Last, and quiet: it is the row nobody wants to need, but when a
              song will not play it is the only one that matters. */}
          <button
            type="button"
            className={row}
            onClick={() => {
              onReport();
              setOpen(false);
            }}
          >
            <span className="w-[0.9375rem] text-center text-[0.9375rem] text-gold-400" aria-hidden>
              !
            </span>
            Report a problem
          </button>
        </div>
      )}
    </div>
  );
}
