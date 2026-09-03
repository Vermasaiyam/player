'use client';

import { useEffect, useRef } from 'react';
import { usePlayer } from '@/store/player';

/**
 * Crossfade — eases the outgoing song's volume down over its last N seconds and
 * the incoming one's up over its first N. It ONLY ramps `player.setVolume`; it
 * never touches play/pause, the engine, the queue, or end-detection, so it is
 * safe next to the reconcile loop. A no-op unless the listener sets a crossfade
 * length (default 0 = off), so the default playback path is unchanged.
 *
 * There is no true overlap — one iframe / one <audio> plays at a time — so this
 * is a fade-out then fade-in, not two songs playing at once. Mounted once.
 */
export default function Crossfade() {
  const crossfadeSeconds = usePlayer((s) => s.crossfadeSeconds);
  const index = usePlayer((s) => s.index);
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const playing = usePlayer((s) => s.playing);

  const mulRef = useRef(1); // current 0..1 fade multiplier
  const fadingOutRef = useRef(false); // so the tail fade arms once per track
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  // Apply the multiplier on top of the listener's real volume (respecting mute).
  const apply = () => {
    const { player, volume, muted } = usePlayer.getState();
    try {
      player?.setVolume(muted ? 0 : Math.round(volume * mulRef.current));
    } catch {
      /* player mid-rebuild — the next tick re-applies */
    }
  };

  const ramp = (to: number, ms: number) => {
    stop();
    const from = mulRef.current;
    const start = Date.now();
    timerRef.current = setInterval(() => {
      const t = Math.min(1, (Date.now() - start) / ms);
      mulRef.current = from + (to - from) * t;
      apply();
      if (t >= 1) {
        mulRef.current = to;
        apply();
        stop();
      }
    }, 80);
  };

  // Fade the new track in (and whenever crossfade is turned on).
  useEffect(() => {
    if (crossfadeSeconds <= 0) return;
    fadingOutRef.current = false;
    mulRef.current = 0;
    apply();
    ramp(1, crossfadeSeconds * 1000);
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, crossfadeSeconds]);

  // Fade out once the track is inside its last crossfadeSeconds.
  useEffect(() => {
    if (crossfadeSeconds <= 0 || !playing || !duration) return;
    const remaining = duration - position;
    // The tail fade already ran (mul → 0) but we're no longer near the end: the
    // SAME track restarted (repeat-one keeps `index`, so the fade-in effect never
    // fires) or the listener seeked back out of the tail. Fade back in, or the
    // track would play silent. This is the repeat-one recovery.
    if (fadingOutRef.current && remaining > crossfadeSeconds) {
      fadingOutRef.current = false;
      mulRef.current = 0;
      apply();
      ramp(1, crossfadeSeconds * 1000);
      return;
    }
    if (remaining > 0 && remaining <= crossfadeSeconds && !fadingOutRef.current) {
      fadingOutRef.current = true;
      ramp(0, Math.max(200, remaining * 1000));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, duration, playing, crossfadeSeconds]);

  // Restore the real level when crossfade is switched off.
  useEffect(() => {
    if (crossfadeSeconds > 0) return;
    stop();
    mulRef.current = 1;
    apply();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crossfadeSeconds]);

  return null;
}
