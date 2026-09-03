'use client';

import Sheet from '@/components/Sheet';
import { ArtistCover } from '@/components/ArtistRow';
import { artistNames } from '@/lib/format';
import { usePlayer } from '@/store/player';

/**
 * The artists named in a song, one per row — tapping a name opens that artist's
 * songs (which records the view, so they start surfacing at home). Opened by
 * clicking the title/artist in the now-playing view; a single-artist song skips
 * this and opens the artist straight away. Mirrors the app's artists sheet.
 */
export default function ArtistsSheet() {
  const credit = usePlayer((s) => s.artistsOf);
  const set = usePlayer((s) => s.set);
  const names = artistNames(credit);
  const close = () => set({ artistsOf: null });

  return (
    <Sheet open={!!credit} onClose={close} title="Artists" subtitle="Open any artist in this song">
      <div className="flex flex-col">
        {names.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => set({ artistsOf: null, artistView: name })}
            className="flex items-center gap-3 rounded-2xl px-2 py-2.5 text-left transition-colors hover:bg-white/5"
          >
            <ArtistCover label={name} size={44} />
            <span className="min-w-0 flex-1 truncate text-[0.9375rem] text-cream-50">{name}</span>
            <span aria-hidden className="shrink-0 text-cream-600">›</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}
