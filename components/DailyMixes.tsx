'use client';

import { useMemo, useState } from 'react';
import { usePlayer } from '@/store/player';
import { artistCandidates } from '@/lib/artistCircles';
import { dailyMixId } from '@/lib/dailyMix';
import { openDailyMix, saveDailyMix } from '@/lib/actions';
import { artistSources } from '@/components/ArtistRow';

/**
 * Daily Mixes — a Spotify-style row of auto-made playlists, one per artist,
 * for EVERY listener: a brand-new one gets mixes seeded from the genres, a
 * one-song listener from that song's artist, a regular from their habits — the
 * same artists, in the same order, as "Artists for you" (lib/artistCircles).
 * Tiles cost nothing (cover = a song you played, or a monogram); the songs are
 * fetched when a mix is tapped, in a day-stable order (lib/dailyMix).
 *
 * TAPPING ONE OPENS IT — the playlist detail screen, songs and all, like any
 * playlist. Listening is what SAVES it: Play, Shuffle or a song from there
 * makes the mix an own playlist in "Your playlists" (see openDailyMix) — or
 * the plain Save (+) on the tile keeps it without playing. A tick marks the
 * mixes already yours.
 */
export default function DailyMixes() {
  const songs = usePlayer((s) => s.songs);
  const taste = usePlayer((s) => s.taste);
  const recentArtists = usePlayer((s) => s.recentArtists);
  const library = usePlayer((s) => s.library);
  const [busy, setBusy] = useState<string | null>(null);

  const mixes = useMemo(
    () => artistCandidates(artistSources(recentArtists, songs, taste), 6),
    [songs, taste, recentArtists],
  );
  if (!mixes.length) return null;

  const saved = new Set(library.map((l) => l.list));

  const run = async (artist: string, fn: (a: string) => Promise<boolean>) => {
    if (busy) return;
    setBusy(artist);
    try {
      await fn(artist);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="mt-6">
      <h2 className="mb-2 px-1 text-[0.8125rem] font-medium uppercase tracking-[0.16em] text-cream-400">
        Daily Mixes
      </h2>
      <div className="flex gap-3 overflow-x-auto pb-1 no-scrollbar">
        {mixes.map((mix, i) => {
          const mine = saved.has(dailyMixId(mix.name));
          return (
            <div key={mix.name} className="relative w-36 shrink-0">
              <button
                type="button"
                onClick={() => void run(mix.name, openDailyMix)}
                disabled={busy === mix.name}
                aria-label={`Open Daily Mix ${i + 1}, ${mix.name}${mine ? ' (in your playlists)' : ''}`}
                className="group w-36 text-left disabled:opacity-70"
              >
                <span className="relative block h-36 w-36 overflow-hidden rounded-xl bg-white/[0.06]">
                  {mix.art ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={mix.art} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-[1.03]" />
                  ) : (
                    <span className="grid h-full w-full place-items-center bg-gradient-to-br from-gold-400/25 to-white/10 text-3xl font-black text-gold-400">
                      {[...mix.name.trim()][0]?.toUpperCase()}
                    </span>
                  )}
                  <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/55 px-1.5 py-0.5 text-[0.6875rem] font-semibold text-cream-50 backdrop-blur">
                    Daily Mix {i + 1}
                  </span>
                  {busy === mix.name && (
                    <span className="absolute inset-0 grid place-items-center bg-black/40">
                      <span className="h-6 w-6 animate-spin rounded-full border-2 border-cream-50/30 border-t-cream-50" />
                    </span>
                  )}
                </span>
                <span className="mt-1.5 block truncate px-0.5 text-[0.8125rem] font-medium text-cream-100">
                  {mix.name}
                </span>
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
                  onClick={() => void run(mix.name, saveDailyMix)}
                  disabled={busy === mix.name}
                  aria-label={`Save Daily Mix ${i + 1}, ${mix.name}, to your playlists`}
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
      </div>
    </section>
  );
}
