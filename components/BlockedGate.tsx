'use client';

import { useState } from 'react';
import { blockReason } from '@/lib/blocked';
import { Ban } from '@/components/icons';
import { toast } from '@/lib/toast';
import { usePlayer } from '@/store/player';

type Matchable = { id?: string; title?: string; artist?: string };

/**
 * Greys out a song the listener has blocked, wherever it is listed, and asks
 * before letting it play again.
 *
 * A block used to be invisible: the song sat in a shelf, the library or a
 * search result looking like every other row, and clicking it either did
 * nothing or quietly played the next song. Both read as a bug. So a blocked
 * song now LOOKS blocked, and the only way past it is to lift the block on
 * purpose.
 *
 * The twin in the app is `widgets/blocked_block.dart`, with the same wording.
 */
export default function BlockedGate({
  track,
  children,
  onAllowed,
  className = '',
}: {
  track: Matchable;
  children: React.ReactNode;
  /** Normally "now play the song they asked for", so confirming lands there. */
  onAllowed?: () => void;
  className?: string;
}) {
  const blockedSongs = usePlayer((s) => s.blockedSongs);
  const blockedArtists = usePlayer((s) => s.blockedArtists);
  const [asking, setAsking] = useState(false);

  const why = blockReason(track, blockedSongs, blockedArtists);
  if (!why.song && !why.artists.length) return <>{children}</>;

  return (
    <div className={`relative ${className}`}>
      <div className="pointer-events-none opacity-40">{children}</div>
      {/*
        THE MARK IS WHAT TELLS THE TWO APART. Dimming alone already means
        "we could not find this song" in the queue (`t.missing`), so a blocked
        row that was only dimmed looked exactly like a broken one — two
        problems with completely different answers. Drawn OUTSIDE the dimmed
        layer, at full strength, because a 40% mark over 40% artwork is the
        thing that was unreadable.
      */}
      <span
        aria-hidden
        className="pointer-events-none absolute left-2 top-2 grid h-[18px] w-[18px] place-items-center rounded-full bg-ink-900/80 text-cream-200"
      >
        <Ban className="text-[0.625rem]" />
      </span>
      <button
        type="button"
        aria-label={`${track.title ?? 'This song'} is blocked — unblock it?`}
        onClick={() => setAsking(true)}
        className="absolute inset-0 h-full w-full cursor-pointer"
      />
      {asking && (
        <UnblockPrompt
          track={track}
          why={why}
          onClose={() => setAsking(false)}
          onAllowed={onAllowed}
        />
      )}
    </div>
  );
}

/**
 * Names what is actually in the way. "Unblock this song" on a song held back
 * by its artist would be a lie.
 */
export function UnblockPrompt({
  track,
  why,
  onClose,
  onAllowed,
}: {
  track: Matchable;
  why: { song: boolean; artists: string[] };
  onClose: () => void;
  onAllowed?: () => void;
}) {
  const allowAgain = usePlayer((s) => s.allowAgain);
  const name = track.title || 'This song';

  const heading = why.artists.length && !why.song ? `Unblock ${why.artists.join(' and ')}?` : 'Unblock this song?';
  const body = !why.artists.length
    ? `"${name}" is blocked, so it never plays. Unblock it and play it now?`
    : !why.song
      ? `"${name}" is by ${why.artists.join(' and ')}, who you blocked. Unblocking plays this song and lets their other songs back too.`
      : `"${name}" is blocked, and so ${why.artists.length === 1 ? 'is' : 'are'} ${why.artists.join(' and ')}. Unblocking lifts both so it can play.`;

  const confirm = () => {
    const lifted = allowAgain(track);
    onClose();
    // No undo button here, unlike the app: this took a deliberate confirmation
    // rather than one tap, and the Blocked list in the library is where it goes
    // back. The toast says WHAT was lifted, because unblocking an artist is a
    // bigger change than the one row they clicked.
    toast(lifted.artists.length ? `Unblocked ${lifted.artists.join(' and ')}.` : 'Unblocked.');
    onAllowed?.();
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-end justify-center bg-black/60 p-3 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={heading}
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-white/10 bg-ink-700 p-4 shadow-lift"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="font-display text-[1.0625rem] text-cream-50">{heading}</p>
        <p className="mt-1 text-[0.8125rem] leading-relaxed text-cream-400">{body}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-3 py-2 text-[0.8125rem] text-cream-300 transition hover:bg-white/[0.06]"
          >
            Keep it blocked
          </button>
          <button
            type="button"
            onClick={confirm}
            className="rounded-xl bg-cream-50 px-3 py-2 text-[0.8125rem] font-medium text-ink-900 transition hover:bg-white"
          >
            Unblock and play
          </button>
        </div>
      </div>
    </div>
  );
}
