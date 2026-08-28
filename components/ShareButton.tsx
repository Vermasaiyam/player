'use client';

import { usePlayer } from '@/store/player';
import type { ShareKind } from '@/lib/share';
import { Share } from '@/components/icons';
import { labelled } from '@/lib/labelled';

/**
 * Opens the Spotify-style share sheet for whatever is on screen — the playlist,
 * the song, or Mehfil itself. The sheet (see ShareSheet.tsx) renders the card
 * and owns every send route (image, system text, clipboard), so this is just
 * the door.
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
  const set = usePlayer((s) => s.set);

  return (
    <button
      type="button"
      onClick={() => set({ shareOpen: kind })}
      {...labelled(label ?? (kind === 'app' ? 'Share Mehfil' : 'Share this playlist'))}
      className={className || 'icon-btn h-9 w-9 text-cream-300'}
    >
      <Share />
      {label && <span className="ml-1.5 text-[0.75rem]">{label}</span>}
    </button>
  );
}
