'use client';

import { useState } from 'react';
import { usePlayer } from '@/store/player';
import { saveCurrentList } from '@/lib/actions';
import { caps } from '@/lib/device';
import { fmtTime, thumbUrl } from '@/lib/format';
import {
  External,
  Heart,
  Muted,
  Next,
  Pause,
  Play,
  Prev,
  Repeat,
  Shuffle,
  Spinner,
  Volume,
} from '@/components/icons';

export default function NowPlaying() {
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const listId = usePlayer((s) => s.listId);
  const listTitle = usePlayer((s) => s.listTitle);
  const playing = usePlayer((s) => s.playing);
  const buffering = usePlayer((s) => s.buffering);
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const saved = usePlayer((s) => Boolean(listId && s.library.some((l) => l.list === listId)));

  const toggle = usePlayer((s) => s.toggle);
  const next = usePlayer((s) => s.next);
  const prev = usePlayer((s) => s.prev);
  const seek = usePlayer((s) => s.seek);

  const [scrub, setScrub] = useState<number | null>(null);
  const track = tracks[index];
  const shown = scrub ?? position;
  const pct = duration > 0 ? Math.min(100, (shown / duration) * 100) : 0;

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
      </div>

      {/* ── titles ──────────────────────────────────────────────────────── */}
      <div className="mt-8">
        <h2 className="text-balance font-display text-[30px] leading-[1.12] tracking-tight text-cream-50 sm:text-[38px]">
          {track.title ?? 'Loading title…'}
        </h2>
        {track.artist && (
          <p className="mt-2.5 text-[13px] font-medium uppercase tracking-[0.2em] text-cream-400">
            {track.artist}
          </p>
        )}
      </div>

      {/* ── progress ────────────────────────────────────────────────────── */}
      <div className="mt-7 flex items-center gap-3">
        <span className="w-11 shrink-0 text-right text-[11px] tabular-nums text-cream-400">
          {fmtTime(shown)}
        </span>
        <input
          type="range"
          className="slider min-w-0 flex-1"
          style={{ '--fill': `${pct}%` } as React.CSSProperties}
          min={0}
          max={Math.max(duration, 1)}
          step={1}
          value={shown}
          aria-label="Seek"
          aria-valuetext={`${fmtTime(shown)} of ${fmtTime(duration)}`}
          onChange={(e) => setScrub(Number(e.target.value))}
          onPointerUp={() => {
            if (scrub !== null) seek(scrub);
            setScrub(null);
          }}
          onKeyUp={() => {
            if (scrub !== null) seek(scrub);
            setScrub(null);
          }}
          onBlur={() => setScrub(null)}
        />
        <span className="w-11 shrink-0 text-[11px] tabular-nums text-cream-400">
          {fmtTime(duration)}
        </span>
      </div>

      {/* ── transport ───────────────────────────────────────────────────── */}
      <div className="mt-6 flex items-center justify-center gap-2 sm:gap-3.5">
        <ShuffleButton />
        <button type="button" onClick={prev} className="icon-btn h-11 w-11 text-[19px]" aria-label="Previous track">
          <Prev />
        </button>

        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? 'Pause' : 'Play'}
          className="grid h-[62px] w-[62px] place-items-center rounded-full bg-cream-50 text-[22px] text-ink-900 shadow-lift transition duration-200 hover:scale-[1.04] hover:bg-white active:scale-95"
        >
          {playing ? <Pause /> : <Play className="ml-0.5" />}
        </button>

        <button type="button" onClick={next} className="icon-btn h-11 w-11 text-[19px]" aria-label="Next track">
          <Next />
        </button>
        <RepeatButton />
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
    </article>
  );
}

function ShuffleButton() {
  const shuffle = usePlayer((s) => s.shuffle);
  const toggleShuffle = usePlayer((s) => s.toggleShuffle);
  return (
    <button
      type="button"
      onClick={toggleShuffle}
      aria-pressed={shuffle}
      aria-label="Shuffle"
      className={`icon-btn h-10 w-10 text-[17px] ${shuffle ? 'text-gold-400' : ''}`}
    >
      <Shuffle />
    </button>
  );
}

function RepeatButton() {
  const repeat = usePlayer((s) => s.repeat);
  const toggleRepeat = usePlayer((s) => s.toggleRepeat);
  return (
    <button
      type="button"
      onClick={toggleRepeat}
      aria-pressed={repeat === 'all'}
      aria-label="Repeat playlist"
      className={`icon-btn h-10 w-10 text-[17px] ${repeat === 'all' ? 'text-gold-400' : ''}`}
    >
      <Repeat />
    </button>
  );
}

function VolumeControl() {
  const volume = usePlayer((s) => s.volume);
  const muted = usePlayer((s) => s.muted);
  const setVolume = usePlayer((s) => s.setVolume);
  const toggleMute = usePlayer((s) => s.toggleMute);
  const level = muted ? 0 : volume;

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={toggleMute}
        aria-label={muted ? 'Unmute' : 'Mute'}
        className="icon-btn h-9 w-9 text-[16px]"
      >
        {muted ? <Muted /> : <Volume />}
      </button>
      <input
        type="range"
        className="slider w-[84px] sm:w-[104px]"
        style={{ '--fill': `${level}%` } as React.CSSProperties}
        min={0}
        max={100}
        step={1}
        value={level}
        aria-label="Volume"
        onChange={(e) => setVolume(Number(e.target.value))}
      />
    </div>
  );
}
