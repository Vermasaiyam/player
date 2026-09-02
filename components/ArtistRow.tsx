'use client';

import { useEffect, useMemo, useState } from 'react';
import { recentSongs, usePlayer } from '@/store/player';
import { genreById, GENRES } from '@/lib/tasteGenres';
import { thumbUrl } from '@/lib/format';
import { dedupeArtists, type ArtistCircle } from '@/lib/artistCircles';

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
export default function ArtistRow() {
  const songs = usePlayer((s) => s.songs);
  const taste = usePlayer((s) => s.taste);
  const recentArtists = usePlayer((s) => s.recentArtists);
  const set = usePlayer((s) => s.set);

  // Candidates in priority order — artists just searched/opened first (so a
  // fresh search shows at once), then habits (with a cover), taste, genre
  // artists, then one artist per genre as a never-empty fallback; dedupeArtists
  // keeps the first of each name (so a played/recent cover beats an art-less seed).
  const artists = useMemo(() => {
    const cands: ArtistCircle[] = [];
    for (const r of recentArtists) if (r.name.trim()) cands.push({ name: r.name, art: r.art });
    for (const e of recentSongs(songs)) {
      const a = e.a?.trim();
      if (a) cands.push({ name: a, art: e.u || thumbUrl(e.v) });
    }
    for (const a of taste?.artists ?? []) cands.push({ name: a });
    for (const id of taste?.genres ?? []) {
      for (const a of genreById(id)?.artists ?? []) cands.push({ name: a });
    }
    for (const g of GENRES) if (g.artists.length) cands.push({ name: g.artists[0] });
    return dedupeArtists(cands, 12);
  }, [songs, taste, recentArtists]);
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
            <ArtistCover img={a.art} label={a.name} size={76} />
            <span className="w-full truncate text-center text-xs text-cream-200">{a.name}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
