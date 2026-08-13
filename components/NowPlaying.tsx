'use client';

import { usePlayer } from '@/store/player';
import { saveCurrentList } from '@/lib/actions';
import { caps } from '@/lib/device';
import { thumbUrl } from '@/lib/format';
import { External, Heart, Screen, Spinner } from '@/components/icons';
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
  const buffering = usePlayer((s) => s.buffering);
  const saved = usePlayer((s) => Boolean(listId && s.library.some((l) => l.list === listId)));
  const toggleVideoMode = usePlayer((s) => s.toggleVideoMode);

  const track = tracks[index];
  if (!track) return null;

  const query = encodeURIComponent(`${track.title ?? ''} ${track.artist ?? ''}`.trim());

  return (
    <article className="mx-auto w-full max-w-[560px] animate-fade-up px-5 text-center sm:px-6">
      {/* ── artwork ─────────────────────────────────────────────────────── */}
      <div className="relative mx-auto aspect-square w-[min(66vw,272px)] sm:w-[300px]">
        <div className="ambient absolute -inset-6 rounded-[36px] bg-gold-500/10 blur-3xl" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={track.id}
          src={thumbUrl(track.id, caps().slowNetwork)}
          alt=""
          width={320}
          height={320}
          loading="eager"
          decoding="async"
          className="relative h-full w-full rounded-[26px] object-cover shadow-art ring-1 ring-white/10"
        />

        {buffering && (
          <span className="absolute inset-0 grid place-items-center rounded-[26px] bg-ink-900/45 text-cream-50">
            <Spinner className="text-[28px]" />
          </span>
        )}

        <button
          type="button"
          onClick={toggleVideoMode}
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

      <div className="mt-7">
        <ProgressRow />
      </div>

      <div className="mt-6">
        <TransportRow />
      </div>

      {/* ── footer row ──────────────────────────────────────────────────── */}
      <div className="mt-7 flex flex-wrap items-center justify-center gap-x-4 gap-y-3">
        <VolumeControl />

        <span className="hidden h-4 w-px bg-white/10 sm:block" />

        <p className="max-w-[190px] truncate text-[11.5px] text-cream-600">
          {listTitle || (listId ? 'Playlist' : 'Single track')} · {index + 1}/{tracks.length}
        </p>

        <div className="flex items-center gap-1.5">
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
          <a
            href={`https://www.youtube.com/watch?v=${track.id}${listId ? `&list=${listId}` : ''}`}
            target="_blank"
            rel="noreferrer noopener"
            className="icon-btn h-9 w-9 text-[16px]"
            aria-label="Open on YouTube"
          >
            <External />
          </a>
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
