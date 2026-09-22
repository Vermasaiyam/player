'use client';

import { useEffect, useMemo, useState } from 'react';
import { recentSongs, usePlayer } from '@/store/player';
import { genreById, genresFor } from '@/lib/tasteGenres';
import type { Market } from '@/lib/market';
import { useMarket } from '@/lib/useMarket';
import { artistNames, thumbUrl } from '@/lib/format';
import { artistCandidates, type ArtistCircle } from '@/lib/artistCircles';
import { useArtistArt } from '@/lib/artistArt';
import { songArt } from '@/lib/ownLists';

/**
 * A circular artist avatar — the song cover when known, else a letter tile — so
 * a fallback artist (or a broken thumbnail) is never a blank grey box. Mirrors
 * Recap's Cover; shared by the artist row, the artist screen header and search.
 */
export function ArtistCover({ img, label, size }: { img?: string; label: string; size: number }) {
  const [ok, setOk] = useState(true);
  // Reset when the cover URL changes — this component is reused across artists
  // (e.g. the single artist-screen header instance), so a prior 404 must not
  // stick and show a monogram for a later artist whose cover is fine.
  useEffect(() => setOk(true), [img]);
  const ch = ([...label.trim()][0] ?? '♪').toUpperCase();
  return (
    <div
      className="relative shrink-0 overflow-hidden rounded-full"
      style={{ width: size, height: size }}
    >
      <div
        className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-gold-400/25 to-white/10 font-black text-gold-400"
        style={{ fontSize: size * 0.4 }}
      >
        {ch}
      </div>
      {img && ok && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={img} alt="" className="absolute inset-0 h-full w-full object-cover" onError={() => setOk(false)} />
      )}
    </div>
  );
}

/**
 * A horizontal row of circular artist avatars — Spotify-style — built from the
 * listener's habits, then taste, then a genre fallback (see artistCircles).
 * Tapping one opens that artist's songs. Hides while empty so it never leaves a
 * dead gap.
 */
/** The raw candidate lists for artistCandidates, from the store's state. */
export function artistSources(
  recentArtists: ArtistCircle[],
  songs: Parameters<typeof recentSongs>[0],
  taste: { genres: string[]; artists: string[] } | null,
  // Passed in, never read here: this runs during render, and `market()` gives a
  // server a different answer than the browser. See lib/useMarket.
  m: Market,
) {
  // A song's credit is often several names ("Anirudh Ravichander, Singer
  // Prabha"); each becomes its own artist, or a Daily Mix tile would carry the
  // whole credit and a search for it would find nothing.
  const played: ArtistCircle[] = [];
  for (const e of recentSongs(songs)) {
    for (const name of artistNames(e.a)) played.push({ name, art: songArt(e) });
  }
  return {
    recent: recentArtists.filter((r) => r.name.trim()),
    played,
    tasteArtists: taste?.artists ?? [],
    tasteGenreArtists: (taste?.genres ?? []).flatMap((id) => genreById(id, m)?.artists ?? []),
    genreLeads: genresFor(m).filter((g) => g.artists.length).map((g) => g.artists[0]),
  };
}

export default function ArtistRow() {
  const songs = usePlayer((s) => s.songs);
  const taste = usePlayer((s) => s.taste);
  const recentArtists = usePlayer((s) => s.recentArtists);
  const set = usePlayer((s) => s.set);
  const m = useMarket();

  // Candidates in priority order — artists just searched/opened first (so a
  // fresh search shows at once), then habits (with a cover), taste, genre
  // artists, then one artist per genre as a never-empty fallback. The same
  // waterfall makes the Daily Mixes (artistCandidates).
  const artists = useMemo(
    () => artistCandidates(artistSources(recentArtists, songs, taste, m), 12),
    [songs, taste, recentArtists, m],
  );
  // Seed artists (taste, genre leads) have no cover — borrow a song's.
  const covers = useArtistArt(artists.filter((a) => !a.art).map((a) => a.name));
  if (!artists.length) return null;

  return (
    <section className="mt-6">
      <h2 className="mb-3 px-1 font-display text-lg font-bold text-cream-50">Artists for you</h2>
      <div className="no-scrollbar -mx-1 flex gap-4 overflow-x-auto px-1 pb-1">
        {artists.map((a) => (
          <button
            key={a.name}
            type="button"
            onClick={() => set({ artistView: a.name })}
            className="flex w-[84px] shrink-0 flex-col items-center gap-2"
          >
            <ArtistCover img={a.art ?? covers[a.name]} label={a.name} size={76} />
            <span className="w-full truncate text-center text-xs text-cream-200">{a.name}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
