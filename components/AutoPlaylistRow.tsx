'use client';

import { useState } from 'react';

/**
 * One horizontal row of auto-made playlists — the Daily Mixes (per artist) and
 * the Recommended playlists (per genre) both draw with this. A tile OPENS its
 * playlist (the detail screen, unsaved); the small + in the corner SAVES it
 * without playing; a tick marks the ones already in the library. Tiles are
 * cheap: a cover when one is known, else a coloured monogram / emoji.
 */
export type AutoTile = {
  /** The library key the playlist will have — the tick keys on it. */
  key: string;
  name: string;
  /** The small caption on the cover ("Daily Mix 1", "Made for you"). */
  badge: string;
  art?: string;
  /** Shown big on the cover when there is no art (an emoji or an initial). */
  glyph: string;
  /** Hue for the no-art cover, so the row is not six identical greys. */
  hue: number;
};

export default function AutoPlaylistRow({
  title,
  tiles,
  savedKeys,
  onOpen,
  onSave,
  wide = false,
  vertical = false,
  collapsedCount,
}: {
  title: string;
  tiles: AutoTile[];
  savedKeys: Set<string>;
  onOpen: (tile: AutoTile) => Promise<unknown>;
  onSave: (tile: AutoTile) => Promise<unknown>;
  /** Landscape covers (the Recommended playlists) instead of squares. */
  wide?: boolean;
  /** A two-column grid that scrolls with the page instead of a sideways row
   *  (the home's Recommended playlists). */
  vertical?: boolean;
  /** Vertical only: show this many, then an "N more" tile that unfolds the
   *  rest, with a "Show less" to fold them back. */
  collapsedCount?: number;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  if (!tiles.length) return null;

  // Folded: the first few and an "N more" tile in the next cell.
  const folding = vertical && collapsedCount !== undefined && tiles.length > collapsedCount;
  const shown = folding && !expanded ? tiles.slice(0, collapsedCount) : tiles;
  const hidden = tiles.length - shown.length;

  const run = async (tile: AutoTile, fn: (t: AutoTile) => Promise<unknown>) => {
    if (busy) return;
    setBusy(tile.key);
    try {
      await fn(tile);
    } finally {
      setBusy(null);
    }
  };

  const w = vertical ? 'w-full' : wide ? 'w-48' : 'w-36';
  const h = vertical ? 'aspect-[16/10]' : wide ? 'h-28' : 'h-36';

  return (
    <section className="mt-6">
      <h2 className="mb-2 px-1 text-[0.8125rem] font-medium uppercase tracking-[0.16em] text-cream-400">
        {title}
      </h2>
      <div className={vertical ? 'grid grid-cols-2 gap-3 sm:grid-cols-3' : 'flex gap-3 overflow-x-auto pb-1 no-scrollbar'}>
        {shown.map((tile) => {
          const mine = savedKeys.has(tile.key);
          const working = busy === tile.key;
          return (
            <div key={tile.key} className={`relative ${w} ${vertical ? 'min-w-0' : 'shrink-0'}`}>
              <button
                type="button"
                onClick={() => void run(tile, onOpen)}
                disabled={working}
                aria-label={`Open ${tile.name}${mine ? ' (in your playlists)' : ''}`}
                className={`group ${w} text-left disabled:opacity-70`}
              >
                <span className={`relative block ${h} ${w} overflow-hidden rounded-xl bg-white/[0.06]`}>
                  {tile.art ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={tile.art} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-[1.03]" />
                  ) : (
                    <span
                      className="grid h-full w-full place-items-center text-3xl font-black text-cream-50/90"
                      style={{
                        background: `linear-gradient(135deg, hsl(${tile.hue} 45% 28%), hsl(${(tile.hue + 40) % 360} 40% 14%))`,
                      }}
                    >
                      {tile.glyph}
                    </span>
                  )}
                  <span className="absolute bottom-1.5 left-1.5 max-w-[calc(100%-0.75rem)] truncate rounded-md bg-black/55 px-1.5 py-0.5 text-[0.6875rem] font-semibold text-cream-50 backdrop-blur">
                    {tile.badge}
                  </span>
                  {working && (
                    <span className="absolute inset-0 grid place-items-center bg-black/40">
                      <span className="h-6 w-6 animate-spin rounded-full border-2 border-cream-50/30 border-t-cream-50" />
                    </span>
                  )}
                </span>
                <span className="mt-1.5 block truncate px-0.5 text-[0.8125rem] font-medium text-cream-100">{tile.name}</span>
              </button>
              {/* The plain Save: keep it without playing. A tick once it is yours. */}
              {mine ? (
                <span
                  className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-black/55 text-gold-400 backdrop-blur"
                  title="In your playlists"
                >
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" aria-hidden>
                    <path d="M5 12.5l4.5 4.5L19 7.5" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => void run(tile, onSave)}
                  disabled={working}
                  aria-label={`Save ${tile.name} to your playlists`}
                  className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-black/55 text-cream-50 backdrop-blur transition hover:bg-black/75 disabled:opacity-60"
                >
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" aria-hidden>
                    <path d="M12 5v14M5 12h14" strokeWidth="2.2" strokeLinecap="round" />
                  </svg>
                </button>
              )}
            </div>
          );
        })}
        {folding && !expanded && (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-label={`Show ${hidden} more`}
            className={`${w} min-w-0 text-left`}
          >
            <span
              className={`grid ${h} ${w} place-items-center rounded-xl border border-dashed border-white/15 bg-white/[0.04] text-center transition hover:bg-white/[0.08]`}
            >
              <span>
                <span className="block text-2xl font-black text-cream-50">+{hidden}</span>
                <span className="block text-[0.71875rem] font-medium uppercase tracking-[0.14em] text-cream-400">more</span>
              </span>
            </span>
            <span className="mt-1.5 block truncate px-0.5 text-[0.8125rem] font-medium text-cream-100">
              {hidden} more {hidden === 1 ? 'playlist' : 'playlists'}
            </span>
          </button>
        )}
      </div>
      {folding && expanded && (
        <div className="mt-3 flex justify-center">
          <button type="button" onClick={() => setExpanded(false)} className="pill">
            Show less
          </button>
        </div>
      )}
    </section>
  );
}
