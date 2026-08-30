'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePlayer } from '@/store/player';
import { genreById, POPULAR_SEEDS } from '@/lib/tasteGenres';
import { searchSaavnClient } from '@/lib/saavnSearchClient';
import { trackQuery } from '@/lib/resolveClient';
import { playTasteTracks } from '@/lib/actions';
import type { Track } from '@/store/player';

/**
 * Personalized home carousels. With a saved taste it's "Made for you" — songs
 * from the picked artists/genres. Without one (skipped / never picked) it's
 * "Popular right now", so the home is never empty. Plus "Because you listened
 * to {artist}" rows for the most-played artists (implicit taste). Songs are
 * fetched live from JioSaavn; each shelf hides while loading or when empty.
 * Rendered in Hero (outside HomeShelves) so it shows on a brand-new home.
 */
export default function TasteShelf() {
  const taste = usePlayer((s) => s.taste);
  const songs = usePlayer((s) => s.songs);

  const { seeds, title } = useMemo(() => {
    if (taste?.artists.length) return { seeds: taste.artists.slice(0, 5), title: 'Made for you' };
    if (taste?.genres.length) {
      const out: string[] = [];
      for (const id of taste.genres) {
        const a = genreById(id)?.artists?.[0];
        if (a) out.push(a);
        if (out.length >= 5) break;
      }
      if (out.length) return { seeds: out, title: 'Made for you' };
    }
    return { seeds: POPULAR_SEEDS.slice(0, 3), title: 'Popular right now' };
  }, [taste]);

  // The most-played artists (distinct songs per artist, >=2), for implicit rows.
  const topArtists = useMemo(() => {
    const tally = new Map<string, number>();
    for (const s of Object.values(songs)) {
      const a = s.a?.trim();
      if (a) tally.set(a, (tally.get(a) ?? 0) + 1);
    }
    return [...tally.entries()]
      .filter(([, n]) => n >= 2)
      .sort((x, y) => y[1] - x[1])
      .slice(0, 2)
      .map(([a]) => a);
  }, [songs]);

  return (
    <div>
      <SeedShelf title={title} seeds={seeds} />
      {topArtists.map((a) => (
        <SeedShelf key={a} title={`Because you listened to ${a}`} seeds={[a]} />
      ))}
    </div>
  );
}

function SeedShelf({ title, seeds }: { title: string; seeds: string[] }) {
  const [tracks, setTracks] = useState<Track[]>([]);
  const reqId = useRef(0);
  const key = seeds.join(',');

  useEffect(() => {
    const id = ++reqId.current;
    setTracks([]);
    (async () => {
      const lists = await Promise.all(seeds.map((q) => searchSaavnClient(q)));
      if (id !== reqId.current) return;
      const seen = new Set<string>();
      const out: Track[] = [];
      for (let i = 0; i < 4; i++) {
        for (const list of lists) {
          const h = list[i];
          if (!h) continue;
          const k = `${h.title}|${h.artist ?? ''}`.toLowerCase();
          if (seen.has(k)) continue;
          seen.add(k);
          out.push({
            title: h.title,
            ...(h.artist ? { artist: h.artist } : {}),
            ...(h.image ? { art: h.image } : {}),
            ...(h.seconds ? { seconds: h.seconds } : {}),
            query: trackQuery(h.title, h.artist),
          });
        }
      }
      setTracks(out.slice(0, 18));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!tracks.length) return null;

  return (
    <section className="mt-6">
      <h2 className="mb-3 px-1 text-[0.8125rem] font-medium uppercase tracking-[0.16em] text-cream-400">
        {title}
      </h2>
      <div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tracks.map((t, i) => (
          <button
            key={`${t.title}-${i}`}
            type="button"
            onClick={() => playTasteTracks(tracks, i, title)}
            className="group w-32 shrink-0 text-left"
          >
            <span className="relative block aspect-square w-32 overflow-hidden rounded-2xl bg-white/[0.06] ring-1 ring-white/10">
              {t.art && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={t.art}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover transition group-hover:scale-[1.03]"
                />
              )}
            </span>
            <span className="mt-2 block truncate text-[0.8125rem] text-cream-100">{t.title}</span>
            {t.artist && <span className="block truncate text-[0.6875rem] text-cream-600">{t.artist}</span>}
          </button>
        ))}
      </div>
    </section>
  );
}
