'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { recentSongs, usePlayer } from '@/store/player';
import { genreById, POPULAR_SEEDS } from '@/lib/tasteGenres';
import { searchSaavnClient } from '@/lib/saavnSearchClient';
import { resolveQuery, trackQuery } from '@/lib/resolveClient';
import { playTasteTracks } from '@/lib/actions';
import { Heart, List, More, Plus, Share } from '@/components/icons';
import { labelled } from '@/lib/labelled';
import { songTitleKey } from '@/lib/format';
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
    // Only songs actually PLAYED and not removed from history — a liked-but-
    // never-played (or removed) artist shouldn't seed "Because you listened to X".
    for (const s of recentSongs(songs)) {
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
      <SeedShelf title={title} seeds={seeds} fallbackPopular />
      {topArtists.map((a) => (
        <SeedShelf key={a} title={`Because you listened to ${a}`} seeds={[a]} />
      ))}
    </div>
  );
}

function SeedShelf({
  title,
  seeds,
  fallbackPopular = false,
}: {
  title: string;
  seeds: string[];
  // The main "Made for you" shelf falls back to the popular seeds when the
  // taste seeds return nothing, so the recommendations appear for EVERY online
  // listener (an "Because you listened" row does NOT — it just hides).
  fallbackPopular?: boolean;
}) {
  const [tracks, setTracks] = useState<Track[]>([]);
  const reqId = useRef(0);
  const key = seeds.join(',');
  const songs = usePlayer((s) => s.songs);
  const toggleLikeSong = usePlayer((s) => s.toggleLikeSong);

  // Like a recommendation row in place. These tracks have no id (likes are
  // id-keyed), so resolve one first, remember it on the track so the heart
  // reflects the like, then toggle.
  const likeRow = async (i: number) => {
    const t = tracks[i];
    let id = t.id;
    if (!id) {
      id = (await resolveQuery(t.query ?? trackQuery(t.title ?? '', t.artist))) ?? undefined;
      if (!id) return;
      setTracks((cur) => cur.map((x, j) => (j === i ? { ...x, id } : x)));
    }
    toggleLikeSong({
      id,
      title: t.title,
      ...(t.artist ? { artist: t.artist } : {}),
      ...(t.art ? { art: t.art } : {}),
    });
  };

  useEffect(() => {
    const id = ++reqId.current;
    setTracks([]);
    const merge = (lists: Awaited<ReturnType<typeof searchSaavnClient>>[]): Track[] => {
      const seen = new Set<string>();
      const out: Track[] = [];
      for (let i = 0; i < 4; i++) {
        for (const list of lists) {
          const h = list[i];
          if (!h) continue;
          // By song name — a title under several artists/albums lands once.
          const k = songTitleKey(h.title);
          if (!k || seen.has(k)) continue;
          seen.add(k);
          out.push({
            title: h.title,
            ...(h.artist ? { artist: h.artist } : {}),
            ...(h.image ? { art: h.image } : {}),
            ...(h.seconds ? { seconds: h.seconds } : {}),
            query: trackQuery(h.title, h.artist),
            saavn: true, // a real JioSaavn credit — resolve JioSaavn-first, see streamQuery
          });
        }
      }
      return out.slice(0, 18);
    };
    (async () => {
      const lists = await Promise.all(seeds.map((q) => searchSaavnClient(q)));
      if (id !== reqId.current) return;
      let out = merge(lists);
      // Nothing came back for the taste seeds — fall back to popular so the
      // shelf still appears (only the main shelf; see fallbackPopular).
      const popular = POPULAR_SEEDS.slice(0, 3);
      if (out.length === 0 && fallbackPopular && key !== popular.join(',')) {
        const pop = await Promise.all(popular.map((q) => searchSaavnClient(q)));
        if (id !== reqId.current) return;
        out = merge(pop);
      }
      setTracks(out);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!tracks.length) return null;

  // Vertical list rather than a horizontal carousel, so it fills the screen.
  return (
    <section className="mt-6">
      <h2 className="mb-2 px-1 text-[0.8125rem] font-medium uppercase tracking-[0.16em] text-cream-400">
        {title}
      </h2>
      <ol className="space-y-0.5">
        {tracks.map((t, i) => {
          const liked = Boolean(t.id && (songs[t.id]?.l ?? 0) > 0);
          return (
            <li
              key={`${t.title}-${i}`}
              className="flex items-center gap-1 rounded-2xl transition hover:bg-white/[0.05]"
            >
              <button
                type="button"
                onClick={() => playTasteTracks(tracks, i, title)}
                className="flex min-w-0 flex-1 items-center gap-3 p-2 text-left"
              >
                <span className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-white/[0.06]">
                  {t.art && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={t.art} alt="" loading="lazy" className="h-full w-full object-cover" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9rem] font-semibold text-cream-50">{t.title}</span>
                  {t.artist && <span className="block truncate text-xs text-cream-400">{t.artist}</span>}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void likeRow(i)}
                aria-pressed={liked}
                {...labelled(liked ? 'Unlike' : 'Like')}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full"
              >
                <Heart className={liked ? 'fill-current text-gold-400' : 'text-cream-400'} />
              </button>
              <RowMenu track={t} />
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * The "…" menu on a shelf row, so a Popular/Made-for-you song has the same
 * actions as a song anywhere else: add to queue, add to a playlist, share.
 * These are query-tracks (no id yet); add-to-playlist resolves one on demand.
 */
export function RowMenu({ track }: { track: Track }) {
  const [open, setOpen] = useState(false);
  const appendTracks = usePlayer((s) => s.appendTracks);
  const set = usePlayer((s) => s.set);
  const close = () => setOpen(false);

  // A user scroll/gesture closes the menu (it would otherwise float off its row).
  useEffect(() => {
    if (!open) return;
    const c = () => setOpen(false);
    window.addEventListener('wheel', c, true);
    window.addEventListener('touchmove', c, true);
    return () => {
      window.removeEventListener('wheel', c, true);
      window.removeEventListener('touchmove', c, true);
    };
  }, [open]);

  const asOwnTrack = () => ({
    ...(track.id ? { id: track.id } : {}),
    title: track.title ?? '',
    ...(track.artist ? { artist: track.artist } : {}),
    ...(track.art ? { art: track.art } : {}),
  });

  const toggleLikeSong = usePlayer((s) => s.toggleLikeSong);

  const addToPlaylist = async () => {
    let id = track.id;
    if (!id) id = (await resolveQuery(track.query ?? trackQuery(track.title ?? '', track.artist))) ?? undefined;
    set({ addingSong: { ...asOwnTrack(), ...(id ? { id } : {}) } });
  };

  // A query-track has no id, and a like is keyed by it — resolve one first, else
  // the like silently does nothing (the app had the same bug).
  const addToLiked = async () => {
    let id = track.id;
    if (!id) id = (await resolveQuery(track.query ?? trackQuery(track.title ?? '', track.artist))) ?? undefined;
    if (!id) return;
    toggleLikeSong({ ...asOwnTrack(), id });
  };

  return (
    <span className="relative mr-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        {...labelled(`More options for ${track.title}`)}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-cream-400 transition hover:bg-white/[0.08] hover:text-cream-100"
      >
        <More className="text-[0.9rem]" />
      </button>
      {open && (
        <>
          <button type="button" aria-hidden className="fixed inset-0 z-40 cursor-default" onClick={close} tabIndex={-1} />
          <div className="absolute right-0 top-10 z-50 w-52 overflow-hidden rounded-xl bg-ink-800 py-1 shadow-xl ring-1 ring-white/10">
            <MenuRow icon={<List className="text-[0.8125rem]" />} label="Add to queue" onClick={() => { appendTracks([track]); close(); }} />
            <MenuRow icon={<Heart className="text-[0.8125rem]" />} label="Add to liked" onClick={() => { void addToLiked(); close(); }} />
            <MenuRow icon={<Plus className="text-[0.8125rem]" />} label="Add to playlist" onClick={() => { void addToPlaylist(); close(); }} />
            <MenuRow icon={<Share className="text-[0.8125rem]" />} label="Share" onClick={() => { set({ shareOpen: 'song', shareSong: asOwnTrack() }); close(); }} />
          </div>
        </>
      )}
    </span>
  );
}

function MenuRow({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 px-3 py-2 text-left text-[0.8125rem] text-cream-100 transition hover:bg-white/[0.06]"
    >
      <span className="grid w-4 place-items-center text-cream-400">{icon}</span>
      {label}
    </button>
  );
}
