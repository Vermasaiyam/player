'use client';

import { useEffect, useState } from 'react';
import { usePlayer } from '@/store/player';

/**
 * Speaks state changes to a screen reader.
 *
 * The whole interface is one screen that rewrites itself in place — the track
 * advances, playback stalls, a list finishes — and none of that moves focus, so
 * without a live region a screen-reader user gets silence and no way to tell
 * what happened. The visual UI has always shown all of this; this is the same
 * information, announced.
 *
 * `polite` rather than `assertive`: a track change is worth saying, not worth
 * interrupting someone mid-sentence for.
 */
export default function Announcer() {
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const playing = usePlayer((s) => s.playing);
  const stalled = usePlayer((s) => s.stalled);
  const error = usePlayer((s) => s.error);

  const [message, setMessage] = useState('');
  const track = tracks[index];
  const title = track?.title;
  const artist = track?.artist;

  // Announce the track only once it has a real title — firing on the id alone
  // would say "Loading…" and then repeat itself a moment later.
  useEffect(() => {
    if (!title) return;
    setMessage(artist ? `Now playing: ${title}, by ${artist}` : `Now playing: ${title}`);
  }, [title, artist]);

  useEffect(() => {
    if (stalled) setMessage('Connection is slow. Buffering.');
  }, [stalled]);

  useEffect(() => {
    if (error) setMessage(error);
  }, [error]);

  useEffect(() => {
    // Only meaningful once something is loaded; skip the initial idle state.
    if (!title) return;
    setMessage(playing ? 'Playing.' : 'Paused.');
    // Intentionally keyed on `playing` alone: this is the play/pause
    // announcement, and re-running it on a title change would double up with
    // the "Now playing" message above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  return (
    <div aria-live="polite" aria-atomic="true" className="sr-only">
      {message}
    </div>
  );
}
