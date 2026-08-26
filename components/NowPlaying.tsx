'use client';

import { useEffect, useState } from 'react';
import { usePlayer } from '@/store/player';
import { saveCurrentList } from '@/lib/actions';
import ShareButton from '@/components/ShareButton';
import {
  External,
  Heart,
  Library,
  Lyrics as LyricsIcon,
  Plus,
  Screen,
  Swap,
} from '@/components/icons';
import Artwork from '@/components/Artwork';
import Settings from '@/components/Settings';
import {
  BufferingBadge,
  ProgressRow,
  TransportRow,
  VolumeControl,
} from '@/components/Transport';
import { labelled } from '@/lib/labelled';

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
  const set = usePlayer((s) => s.set);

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
  const liked = usePlayer((s) => Boolean(track?.id && (s.songs[track.id]?.l ?? 0) > 0));
  if (!track) return null;

  const query = encodeURIComponent(`${track.title ?? ''} ${track.artist ?? ''}`.trim());

  return (
    <article
      // Watched by <MiniPlayer/>: while this is on screen the bar stays away.
      data-nowplaying
      className="mx-auto w-full max-w-[560px] animate-fade-up px-5 text-center sm:px-6"
    >
      {/* ── artwork ─────────────────────────────────────────────────────── */}
      {/*
        THE 3D SCENE IS THE PICTURE ALONE. Everything drawn over it — the
        buffering veil, the Watch video button — is a sibling of it, not a child.
        See the note on the inner div.
      */}
      <div
        data-tour="artwork"
        className="relative mx-auto aspect-square w-[min(66vw,272px)] sm:w-[300px]"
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
            className="relative h-full w-full rounded-[26px] object-cover shadow-art ring-1 ring-white/10"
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
        {track.artist && (
          <p className="mt-2.5 text-[0.8125rem] font-medium uppercase tracking-[0.2em] text-cream-400">
            {track.artist}
          </p>
        )}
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

      <div className="mt-7" data-tour="progress">
        <ProgressRow />
      </div>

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
      </div>

      <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-3">
        <p className="max-w-[190px] truncate text-[0.71875rem] text-cream-600">
          {listTitle || (listId ? 'Playlist' : 'Single track')} · {index + 1}/{tracks.length}
        </p>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            // Open the library to pick another saved playlist or add one, rather
            // than clearing back to an empty screen.
            onClick={() => set({ libraryOpen: true })}
            {...labelled('Change playlist')}
            data-tour="change-list"
            className="icon-btn h-9 w-9 text-[1rem]"
          >
            <Swap />
          </button>
          {track.id && (
            <button
              type="button"
              onClick={() => toggleLikeSong(track)}
              aria-pressed={liked}
              {...labelled(liked ? 'Remove from Liked Songs' : 'Add to Liked Songs')}
              className={`icon-btn h-9 w-9 text-[1rem] ${liked ? 'text-gold-400' : ''}`}
            >
              <Heart className={liked ? 'fill-current' : ''} />
            </button>
          )}
          {/*
            Next to the heart, because liking a song and filing it are the same
            impulse a moment apart. Shown whether or not the track has a video
            id yet: an imported song has only a title until the queue reaches
            it, and that is enough to put on a list.
          */}
          <button
            type="button"
            onClick={() =>
              set({
                addingSong: {
                  ...(track.id ? { id: track.id } : {}),
                  title: track.title ?? track.query ?? 'Unknown song',
                  ...(track.artist ? { artist: track.artist } : {}),
                  ...(track.art ? { art: track.art } : {}),
                  ...(track.seconds ? { seconds: track.seconds } : {}),
                },
              })
            }
            {...labelled('Add this song to a playlist')}
            className="icon-btn h-9 w-9 text-[1rem]"
          >
            <Plus />
          </button>
          {listId && (
            <button
              type="button"
              onClick={saveCurrentList}
              {...labelled(saved ? 'Playlist saved to library' : 'Save playlist to library')}
              className={`icon-btn h-9 w-9 text-[1rem] ${saved ? 'text-gold-400' : ''}`}
            >
              <Library />
            </button>
          )}
          {/* Sharing what is playing is the commonest reason to reach for this row. */}
          <ShareButton className="icon-btn h-9 w-9 text-[1rem] text-cream-300" />
          {track.id && (
            <a
              href={`https://www.youtube.com/watch?v=${track.id}${listId ? `&list=${listId}` : ''}`}
              target="_blank"
              rel="noreferrer noopener"
              className="icon-btn h-9 w-9 text-[1rem]"
              {...labelled('Open on YouTube')}
            >
              <External />
            </a>
          )}
          <a
            href={`https://open.spotify.com/search/${query}`}
            target="_blank"
            rel="noreferrer noopener"
            className="pill !px-3 !py-1.5 !text-[0.71875rem]"
          >
            Spotify
          </a>
        </div>
      </div>

      <div className="mt-5 flex justify-center">
        <BufferingBadge />
      </div>
    </article>
  );
}
