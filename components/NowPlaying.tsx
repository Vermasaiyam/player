'use client';

import { usePlayer } from '@/store/player';
import { clearList, saveCurrentList } from '@/lib/actions';
import { caps } from '@/lib/device';
import { thumbUrl } from '@/lib/format';
import {
  External,
  Heart,
  Lyrics as LyricsIcon,
  Screen,
  Spinner,
  Swap,
} from '@/components/icons';
import Settings from '@/components/Settings';
import {
  BufferingBadge,
  ProgressRow,
  TransportRow,
  VolumeControl,
} from '@/components/Transport';

export default function NowPlaying() {
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const listId = usePlayer((s) => s.listId);
  const listTitle = usePlayer((s) => s.listTitle);
  const listArt = usePlayer((s) => s.listArt);
  const buffering = usePlayer((s) => s.buffering);
  const saved = usePlayer((s) => Boolean(listId && s.library.some((l) => l.list === listId)));
  const toggleVideoMode = usePlayer((s) => s.toggleVideoMode);
  const set = usePlayer((s) => s.set);

  const track = tracks[index];
  if (!track) return null;

  const query = encodeURIComponent(`${track.title ?? ''} ${track.artist ?? ''}`.trim());

  return (
    <article className="mx-auto w-full max-w-[560px] animate-fade-up px-5 text-center sm:px-6">
      {/* ── artwork ─────────────────────────────────────────────────────── */}
      <div
        data-tour="artwork"
        className="art-3d relative mx-auto aspect-square w-[min(66vw,272px)] sm:w-[300px]"
      >
        <div className="ambient absolute -inset-6 rounded-[36px] bg-gold-500/10 blur-3xl" />
        {track.id || ((track.art || listArt) && !track.missing) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={track.id ?? track.art ?? 'list-cover'}
            // The playlist's cover stands in while a Spotify track is still
            // being matched — a picture that belongs to the music, rather than
            // an empty square with a spinner on it.
            src={track.id ? thumbUrl(track.id, caps().slowNetwork) : (track.art ?? listArt!)}
            alt=""
            width={320}
            height={320}
            loading="eager"
            decoding="async"
            className="relative h-full w-full rounded-[26px] object-cover shadow-art ring-1 ring-white/10"
          />
        ) : (
          /**
           * No id yet. Two very different reasons, and showing a spinner for
           * both meant an unmatchable Spotify track span forever with no
           * explanation: `missing` is a final answer, not a pending one.
           */
          <div className="relative grid h-full w-full place-items-center gap-2 rounded-[26px] bg-white/[0.04] px-6 text-center ring-1 ring-white/10">
            {track.missing ? (
              <p className="text-[12px] leading-relaxed text-cream-500">
                Could not find this song — moving on to the next one.
              </p>
            ) : (
              <>
                <Spinner className="text-[26px] text-cream-400" />
                <p className="text-[11px] text-cream-600">Finding this song…</p>
              </>
            )}
          </div>
        )}

        {buffering && (
          <span className="absolute inset-0 grid place-items-center rounded-[26px] bg-ink-900/45 text-cream-50">
            <Spinner className="text-[28px]" />
          </span>
        )}

        <button
          type="button"
          onClick={toggleVideoMode}
          aria-label="Watch video"
          className="pill absolute -bottom-3 left-1/2 -translate-x-1/2 !py-1.5 !text-[11.5px] shadow-lift"
        >
          <Screen className="text-[13px] text-gold-400" />
          Watch video
        </button>
      </div>

      {/* ── titles ──────────────────────────────────────────────────────── */}
      <div className="mt-10">
        <h2 className="text-balance font-display text-[30px] leading-[1.12] tracking-tight text-cream-50 sm:text-[38px]">
          {track.title ?? 'Loading title…'}
        </h2>
        {track.artist && (
          <p className="mt-2.5 text-[13px] font-medium uppercase tracking-[0.2em] text-cream-400">
            {track.artist}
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
          className="pill !py-1.5 !text-[11.5px]"
        >
          <LyricsIcon className="text-[14px] text-gold-400" />
          Lyrics
        </button>
      </div>

      <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-3">
        <p className="max-w-[190px] truncate text-[11.5px] text-cream-600">
          {listTitle || (listId ? 'Playlist' : 'Single track')} · {index + 1}/{tracks.length}
        </p>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={clearList}
            aria-label="Change playlist"
            data-tour="change-list"
            className="icon-btn h-9 w-9 text-[16px]"
          >
            <Swap />
          </button>
          {listId && (
            <button
              type="button"
              onClick={saveCurrentList}
              aria-label={saved ? 'Saved to library' : 'Save to library'}
              className={`icon-btn h-9 w-9 text-[16px] ${saved ? 'text-gold-400' : ''}`}
            >
              <Heart className={saved ? 'fill-current' : ''} />
            </button>
          )}
          {track.id && (
            <a
              href={`https://www.youtube.com/watch?v=${track.id}${listId ? `&list=${listId}` : ''}`}
              target="_blank"
              rel="noreferrer noopener"
              className="icon-btn h-9 w-9 text-[16px]"
              aria-label="Open on YouTube"
            >
              <External />
            </a>
          )}
          <a
            href={`https://open.spotify.com/search/${query}`}
            target="_blank"
            rel="noreferrer noopener"
            className="pill !px-3 !py-1.5 !text-[11.5px]"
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
