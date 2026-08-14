'use client';

import { useState } from 'react';
import { usePlayer } from '@/store/player';
import { fmtTime } from '@/lib/format';
import { Muted, Next, Pause, Play, Prev, Repeat, Shuffle, Volume } from '@/components/icons';

/**
 * The transport controls, shared by the listening screen and theater mode so
 * the two can never drift apart.
 */

export function ProgressRow({ compact = false }: { compact?: boolean }) {
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const seek = usePlayer((s) => s.seek);
  const [scrub, setScrub] = useState<number | null>(null);

  /**
   * A duration of 0 means "not known yet", not "zero seconds long".
   *
   * The native thumb is positioned from value/max, while the coloured fill
   * comes from --fill. When duration was 0 the max fell back to 1 and a value
   * of, say, 79 was clamped by the browser to the maximum — so the thumb sat at
   * the far right of an empty track. `known` keeps the two in agreement: no
   * scale, no thumb travel, and nothing to scrub.
   */
  const known = duration > 0;
  const max = known ? duration : 1;
  const shown = scrub ?? position;
  // Clamped, so the thumb can never be asked to sit past the end of the track.
  const value = known ? Math.min(Math.max(shown, 0), max) : 0;
  const pct = known ? Math.min(100, (value / max) * 100) : 0;
  const label = compact ? 'text-[10.5px]' : 'text-[11px]';

  const commit = () => {
    if (scrub !== null) seek(scrub);
    setScrub(null);
  };

  return (
    <div className="flex items-center gap-3">
      <span className={`w-11 shrink-0 text-right tabular-nums text-cream-400 ${label}`}>
        {fmtTime(shown)}
      </span>
      <input
        type="range"
        className="slider min-w-0 flex-1"
        style={{ '--fill': `${pct}%` } as React.CSSProperties}
        min={0}
        max={max}
        step={1}
        value={value}
        // Nothing to seek within until we know how long the track is.
        disabled={!known}
        aria-label="Seek"
        aria-valuetext={known ? `${fmtTime(value)} of ${fmtTime(duration)}` : 'Loading track length'}
        onChange={(e) => setScrub(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={() => setScrub(null)}
      />
      <span className={`w-11 shrink-0 tabular-nums text-cream-400 ${label}`}>
        {known ? fmtTime(duration) : '--:--'}
      </span>
    </div>
  );
}

export function TransportRow({ size = 'lg' }: { size?: 'lg' | 'sm' }) {
  const playing = usePlayer((s) => s.playing);
  const toggle = usePlayer((s) => s.toggle);
  const next = usePlayer((s) => s.next);
  const prev = usePlayer((s) => s.prev);

  const main = size === 'lg' ? 'h-[62px] w-[62px] text-[22px]' : 'h-12 w-12 text-[17px]';
  const side = size === 'lg' ? 'h-11 w-11 text-[19px]' : 'h-10 w-10 text-[16px]';

  return (
    <div className="flex items-center justify-center gap-2 sm:gap-3.5">
      <ShuffleButton />
      <button type="button" onClick={prev} className={`icon-btn ${side}`} aria-label="Previous track">
        <Prev />
      </button>

      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? 'Pause' : 'Play'}
        className={`grid place-items-center rounded-full bg-cream-50 text-ink-900 shadow-lift transition duration-200 hover:scale-[1.04] hover:bg-white active:scale-95 ${main}`}
      >
        {playing ? <Pause /> : <Play className="ml-0.5" />}
      </button>

      <button type="button" onClick={next} className={`icon-btn ${side}`} aria-label="Next track">
        <Next />
      </button>
      <RepeatButton />
    </div>
  );
}

export function ShuffleButton() {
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

export function RepeatButton() {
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

export function VolumeControl() {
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

/** Spinner + an honest explanation once a buffer stops looking momentary. */
export function BufferingBadge() {
  const buffering = usePlayer((s) => s.buffering);
  const stalled = usePlayer((s) => s.stalled);
  if (!buffering && !stalled) return null;

  return (
    <p className="pill !border-white/10 !text-[11.5px] !text-cream-200">
      <span className="eq flex h-[13px] items-end gap-[2px]" aria-hidden>
        <span />
        <span />
        <span />
      </span>
      {stalled ? 'Slow connection — holding the stream' : 'Buffering'}
    </p>
  );
}
