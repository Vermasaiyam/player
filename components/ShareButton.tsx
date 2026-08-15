'use client';

import { useEffect, useState } from 'react';
import { usePlayer } from '@/store/player';
import { shareBlob, shareText, type ShareKind } from '@/lib/share';
import { track as logEvent } from '@/lib/firebase';
import { Share } from '@/components/icons';

/**
 * Shares whatever is on screen: the playlist, or Mehfil itself.
 *
 * Uses the system share sheet where there is one, which is what people expect
 * on a phone and puts the message into WhatsApp or Messages properly formatted.
 * Where there is not — most desktop browsers — it copies the same text and
 * link to the clipboard and says so, rather than opening a dialog full of
 * social buttons nobody asked for.
 *
 * The address bar is already the share link (`/?list=…`, `/?sp=…`), so there is
 * nothing to generate and no shortener in the way.
 */
export default function ShareButton({
  kind = 'playlist',
  label,
  className = '',
}: {
  kind?: ShareKind;
  label?: string;
  className?: string;
}) {
  const listTitle = usePlayer((s) => s.listTitle);
  const tracks = usePlayer((s) => s.tracks);
  const [note, setNote] = useState<string | null>(null);

  // The note is a confirmation, not a state — it should fade rather than sit
  // there implying something is still happening.
  useEffect(() => {
    if (!note) return;
    const id = window.setTimeout(() => setNote(null), 3000);
    return () => window.clearTimeout(id);
  }, [note]);

  async function send() {
    const url =
      kind === 'app'
        ? `${window.location.origin}/`
        : window.location.href;

    const share = shareText({ kind, url, listTitle, count: tracks.length });

    try {
      if (navigator.share) {
        await navigator.share(share);
        logEvent('share', { kind, how: 'system' });
        return;
      }
      await navigator.clipboard.writeText(shareBlob(share));
      setNote('Link copied');
      logEvent('share', { kind, how: 'clipboard' });
    } catch {
      /**
       * Dismissing the system sheet REJECTS, and so does a clipboard write the
       * browser did not consider trusted. Neither is a failure worth shouting
       * about — but a copy that silently did nothing would leave someone
       * pasting an old link, so say plainly that it did not happen.
       */
      if (!navigator.share) setNote('Could not copy — the link is in the address bar');
    }
  }

  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => void send()}
        aria-label={label ?? (kind === 'app' ? 'Share Mehfil' : 'Share this playlist')}
        className={className || 'icon-btn h-9 w-9 text-cream-300'}
      >
        <Share />
        {label && <span className="ml-1.5 text-[12px]">{label}</span>}
      </button>

      {note && (
        <span
          role="status"
          className="pointer-events-none absolute left-1/2 top-full z-50 mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-full bg-ink-900 px-2.5 py-1 text-[11px] text-cream-200 ring-1 ring-white/10"
        >
          {note}
        </span>
      )}
    </span>
  );
}
