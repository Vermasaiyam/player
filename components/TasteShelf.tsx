'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePlayer } from '@/store/player';
import { genreById, POPULAR_SEEDS } from '@/lib/tasteGenres';
import { searchSaavnClient } from '@/lib/saavnSearchClient';
import { trackQuery } from '@/lib/resolveClient';
import { playTasteTracks } from '@/lib/actions';
import type { Track } from '@/store/player';

/**
 * A personalized home carousel. With a saved taste it's "Made for you" — songs
 * from the artists/genres picked in onboarding. Without one (skipped, or never
 * picked) it's "Popular right now", so the home is never empty. Songs are
 * fetched live from JioSaavn; the shelf hides while loading or when empty, so it
 * never leaves a dead gap. Rendered in Hero (outside HomeShelves) so it shows
 * even on a brand-new, otherwise-empty home.
 */
export default function TasteShelf() {
  const taste = usePlayer((s) => s.taste);
  const [tracks, setTracks] = useState<Track[]>([]);
  const reqId = useRef(0);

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

  useEffect(() => {
    const id = ++reqId.current;
    setTracks([]);
    (async () => {
      const lists = await Promise.all(seeds.map((q) => searchSaavnClient(q)));
      if (id !== reqId.current) return; // superseded by a newer taste
      const seen = new Set<string>();
      const out: Track[] = [];
      // Round-robin across seeds so the shelf isn't all one artist up front.
      for (let i = 0; i < 4; i++) {
        for (const list of lists) {
          const h = list[i];
          if (!h) continue;
          const key = `${h.title}|${h.artist ?? ''}`.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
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
  }, [seeds]);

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
