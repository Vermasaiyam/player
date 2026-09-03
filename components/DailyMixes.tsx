'use client';

import { useMemo } from 'react';
import { recentSongs, usePlayer } from '@/store/player';
import { searchSaavnClient } from '@/lib/saavnSearchClient';
import { trackQuery } from '@/lib/resolveClient';
import { playTasteTracks } from '@/lib/actions';
import { songTitleKey } from '@/lib/format';
import type { Track } from '@/store/player';

/**
 * Daily Mixes — a Spotify-style row of per-artist mixes built from the listener's
 * own history. The set of artists is stable; a date-seeded shuffle rotates the
 * play order each day, so a mix feels fresh without any server or stored state.
 * Tiles come entirely from local history (cover = a song you played), and the
 * songs are only fetched from JioSaavn when you tap one. Hidden until there are
 * at least two artists with enough history to make a mix.
 */

// Deterministic RNG so a mix's order is the same all day, different tomorrow.
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function shuffle<T>(arr: T[], rnd: () => number): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

type Mix = { artist: string; cover?: string; count: number };

export default function DailyMixes() {
  const songs = usePlayer((s) => s.songs);

  const mixes = useMemo<Mix[]>(() => {
    // Distinct songs and a representative cover per played artist.
    const byArtist = new Map<string, { titles: Set<string>; cover?: string }>();
    for (const s of recentSongs(songs)) {
      const a = s.a?.trim();
      const title = s.t?.trim();
      if (!a || !title) continue;
      const entry = byArtist.get(a) ?? { titles: new Set<string>() };
      entry.titles.add(songTitleKey(title));
      if (!entry.cover && s.u) entry.cover = s.u;
      byArtist.set(a, entry);
    }
    return [...byArtist.entries()]
      .map(([artist, e]) => ({ artist, cover: e.cover, count: e.titles.size }))
      .filter((m) => m.count >= 3) // enough depth to feel like a mix
      .sort((x, y) => y.count - x.count)
      .slice(0, 6);
  }, [songs]);

  if (mixes.length < 2) return null;

  const dayStamp = Math.floor(Date.now() / 86_400_000);

  const play = async (mix: Mix, n: number) => {
    const list = await searchSaavnClient(mix.artist);
    const seen = new Set<string>();
    const tracks: Track[] = [];
    for (const h of list) {
      const k = songTitleKey(h.title);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      tracks.push({
        title: h.title,
        ...(h.artist ? { artist: h.artist } : {}),
        ...(h.image ? { art: h.image } : {}),
        ...(h.seconds ? { seconds: h.seconds } : {}),
        query: trackQuery(h.title, h.artist),
        saavn: true,
      });
    }
    if (!tracks.length) return;
    const ordered = shuffle(tracks, seeded(dayStamp ^ hash(mix.artist)));
    playTasteTracks(ordered, 0, `Daily Mix ${n} · ${mix.artist}`);
  };

  return (
    <section className="mt-6">
      <h2 className="mb-2 px-1 text-[0.8125rem] font-medium uppercase tracking-[0.16em] text-cream-400">
        Daily Mixes
      </h2>
      <div className="flex gap-3 overflow-x-auto pb-1 no-scrollbar">
        {mixes.map((mix, i) => (
          <button
            key={mix.artist}
            type="button"
            onClick={() => void play(mix, i + 1)}
            className="group w-36 shrink-0 text-left"
          >
            <span className="relative block h-36 w-36 overflow-hidden rounded-xl bg-white/[0.06]">
              {mix.cover ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={mix.cover} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-[1.03]" />
              ) : (
                <span className="grid h-full w-full place-items-center text-2xl font-bold text-cream-500">
                  {mix.artist[0]?.toUpperCase()}
                </span>
              )}
              <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/55 px-1.5 py-0.5 text-[0.6875rem] font-semibold text-cream-50 backdrop-blur">
                Daily Mix {i + 1}
              </span>
            </span>
            <span className="mt-1.5 block truncate px-0.5 text-[0.8125rem] font-medium text-cream-100">
              {mix.artist}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
