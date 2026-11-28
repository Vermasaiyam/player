'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { recentSongs, usePlayer } from '@/store/player';
import { genreById, popularSeedsFor } from '@/lib/tasteGenres';
import { market } from '@/lib/market';
import { isBlockedTrack } from '@/lib/blocked';
import { useChartLanguage, useMarket } from '@/lib/useMarket';
import { languageTitle, localLanguages, localThemes, useRegion } from '@/lib/region';
import { searchSaavnClient, trendingClient } from '@/lib/saavnSearchClient';
import { resolveQuery, trackQuery } from '@/lib/resolveClient';
import { playTasteTracks } from '@/lib/actions';
import { Ban, Heart, List, More, Plus, Share } from '@/components/icons';
import BlockedGate from '@/components/BlockedGate';
import MenuPanel from '@/components/MenuPanel';
import { labelled } from '@/lib/labelled';
import { artistNames, songTitleKey } from '@/lib/format';
import type { Track } from '@/store/player';
import { isLikedSong } from '@/lib/ownLists';

/**
 * Personalized home carousels. With a saved taste it's "Made for you" — songs
 * from the picked artists/genres. Without one (skipped / never picked) it's
 * "Popular right now": the catalogue's own chart for this market's language,
 * so the home is never empty and what fills it is actually current rather than
 * five artist names frozen into the source. Plus "Because you listened
 * to {artist}" rows for the most-played artists (implicit taste). Songs are
 * fetched live from JioSaavn; each shelf hides while loading or when empty.
 * Rendered in Hero (outside HomeShelves) so it shows on a brand-new home.
 */
export default function TasteShelf() {
  const taste = usePlayer((s) => s.taste);
  const songs = usePlayer((s) => s.songs);
  const m = useMarket();
  const chartLang = useChartLanguage();
  const region = useRegion();

  const { seeds, title, chart } = useMemo(() => {
    if (taste?.artists.length)
      return { seeds: taste.artists.slice(0, 5), title: 'Made for you', chart: false };
    if (taste?.genres.length) {
      const out: string[] = [];
      for (const id of taste.genres) {
        const a = genreById(id, m)?.artists?.[0];
        if (a) out.push(a);
        if (out.length >= 5) break;
      }
      if (out.length) return { seeds: out, title: 'Made for you', chart: false };
    }
    return { seeds: popularSeedsFor(m).slice(0, 3), title: 'Popular right now', chart: true };
  }, [taste, m]);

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
      <SeedShelf
        title={title}
        seeds={seeds}
        fallbackPopular
        // Only the no-taste shelf is the chart. Once they have picked artists,
        // the row is about THEM, and a chart would be a different row.
        {...(chart ? { language: chartLang } : {})}
      />
      {/* What is local to where they are (from the IP, no permission), so a
          new listener's home is full rather than one row. */}
      {chartLang !== null &&
        localLanguages(region, m, chart ? chartLang : null).map((l) => (
          <SeedShelf key={l} title={languageTitle(l)} seeds={[]} language={l} />
        ))}
      {localThemes(region).map((t) => (
        <SeedShelf key={t.title} title={t.title} seeds={t.seeds} />
      ))}
      {topArtists.map((a) => (
        <SeedShelf key={a} title={`Because you listened to ${a}`} seeds={[a]} hideIfBlocked />
      ))}
    </div>
  );
}

function SeedShelf({
  title,
  seeds,
  fallbackPopular = false,
  language,
  hideIfBlocked = false,
}: {
  title: string;
  seeds: string[];
  // The main "Made for you" shelf falls back to the popular seeds when the
  // taste seeds return nothing, so the recommendations appear for EVERY online
  // listener (an "Because you listened" row does NOT — it just hides).
  fallbackPopular?: boolean;
  // Set on the chart shelf: fill it from the catalogue's trending list for this
  // language, and only search the seeds if that comes back empty. `null` is
  // the chart shelf before the browser has said which language — wait, rather
  // than fetch one chart and then another (see useChartLanguage).
  language?: string | null;
  /** "Because you listened to X": hidden when the listener has blocked most of
   *  what it shows (4 or more, or over half), so it never recommends what they refused. */
  hideIfBlocked?: boolean;
}) {
  const [tracks, setTracks] = useState<Track[]>([]);
  const reqId = useRef(0);
  const key = seeds.join(',');
  const songs = usePlayer((s) => s.songs);
  const toggleLikeSong = usePlayer((s) => s.toggleLikeSong);
  const blockedSongs = usePlayer((s) => s.blockedSongs);
  const blockedArtists = usePlayer((s) => s.blockedArtists);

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
    if (language === null) return; // the chart shelf, still waiting to be told
    const id = ++reqId.current;
    setTracks([]);
    const merge = (lists: Awaited<ReturnType<typeof searchSaavnClient>>[], perList = 4): Track[] => {
      const seen = new Set<string>();
      const out: Track[] = [];
      for (let i = 0; i < perList; i++) {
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
      // The chart first, where there is one — one request, already in the right
      // order, and it moves with the week.
      if (language) {
        const hits = await trendingClient(language);
        if (id !== reqId.current) return;
        const chart = merge([hits], 18);
        if (chart.length) {
          setTracks(chart);
          return;
        }
      }
      const lists = await Promise.all(seeds.map((q) => searchSaavnClient(q)));
      if (id !== reqId.current) return;
      let out = merge(lists);
      // Nothing came back for the taste seeds — fall back to popular so the
      // shelf still appears (only the main shelf; see fallbackPopular).
      const popular = popularSeedsFor(market()).slice(0, 3);
      if (out.length === 0 && fallbackPopular && key !== popular.join(',')) {
        const pop = await Promise.all(popular.map((q) => searchSaavnClient(q)));
        if (id !== reqId.current) return;
        out = merge(pop);
      }
      setTracks(out);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, language]);

  if (!tracks.length) return null;
  if (hideIfBlocked) {
    const n = tracks.filter((t) => isBlockedTrack(t, blockedSongs, blockedArtists)).length;
    if (n >= 4 || n * 2 > tracks.length) return null;
  }

  // Vertical list rather than a horizontal carousel, so it fills the screen.
  return (
    <section className="mt-6">
      <h2 className="mb-2 px-1 text-[0.8125rem] font-medium uppercase tracking-[0.16em] text-cream-400">
        {title}
      </h2>
      <ol className="space-y-0.5">
        {tracks.map((t, i) => {
          const liked = isLikedSong(songs, t);
          return (
            <li
              key={`${t.title}-${i}`}
              className="flex items-center gap-1 rounded-2xl transition hover:bg-white/[0.05]"
            >
              <BlockedGate
                track={t}
                onAllowed={() => playTasteTracks(tracks, i, title)}
                className="min-w-0 flex-1"
              >
              <button
                type="button"
                onClick={() => playTasteTracks(tracks, i, title)}
                className="flex min-w-0 w-full flex-1 items-center gap-3 p-2 text-left"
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
              </BlockedGate>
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
  const btn = useRef<HTMLButtonElement>(null);
  const appendTracks = usePlayer((s) => s.appendTracks);
  const set = usePlayer((s) => s.set);
  const close = () => setOpen(false);

  const asOwnTrack = () => ({
    ...(track.id ? { id: track.id } : {}),
    title: track.title ?? '',
    ...(track.artist ? { artist: track.artist } : {}),
    ...(track.art ? { art: track.art } : {}),
  });

  const toggleLikeSong = usePlayer((s) => s.toggleLikeSong);
  const blockSong = usePlayer((s) => s.blockSong);
  const blockArtist = usePlayer((s) => s.blockArtist);
  const next = usePlayer((s) => s.next);
  const current = usePlayer((s) => s.tracks[s.index]);

  /**
   * Blocking the song that is PLAYING has to move off it as well as remember
   * it: the blocklist stops the queue PICKING a song, and this one was picked
   * before the block existed.
   */
  const leaveIfPlaying = (matches: boolean) => {
    if (matches) next();
  };

  const blockThisSong = async () => {
    let id = track.id;
    if (!id) id = (await resolveQuery(track.query ?? trackQuery(track.title ?? '', track.artist))) ?? undefined;
    if (!id) return;
    blockSong({ ...asOwnTrack(), id });
    leaveIfPlaying(current?.id === id);
  };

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
        ref={btn}
        type="button"
        onClick={() => setOpen((v) => !v)}
        {...labelled(`More options for ${track.title}`)}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-cream-400 transition hover:bg-white/[0.08] hover:text-cream-100"
      >
        <More className="text-[0.9rem]" />
      </button>
      <MenuPanel anchorRef={btn} open={open} onClose={close} label={`Options for ${track.title}`}>
        <MenuRow icon={<List className="text-[0.8125rem]" />} label="Add to queue" onClick={() => { appendTracks([track], true); close(); }} />
        <MenuRow icon={<Heart className="text-[0.8125rem]" />} label="Add to liked" onClick={() => { void addToLiked(); close(); }} />
        <MenuRow icon={<Plus className="text-[0.8125rem]" />} label="Add to playlist" onClick={() => { void addToPlaylist(); close(); }} />
        <MenuRow icon={<Share className="text-[0.8125rem]" />} label="Share" onClick={() => { set({ shareOpen: 'song', shareSong: asOwnTrack() }); close(); }} />
        <MenuRow icon={<Ban className="text-[0.8125rem]" />} label="Never play this song" onClick={() => { void blockThisSong(); close(); }} />
        {/* One row per name on the credit: "Arijit Singh, Pritam" is two
            artists, and blocking one must not depend on the other being there.
            Capped so a long credit does not become a wall of block rows. */}
        {artistNames(track.artist).slice(0, 3).map((name) => (
          <MenuRow
            key={name}
            icon={<Ban className="text-[0.8125rem]" />}
            label={`Never play ${name}`}
            onClick={() => {
              blockArtist(name);
              leaveIfPlaying(
                artistNames(current?.artist).some((a) => a.toLowerCase() === name.toLowerCase()),
              );
              close();
            }}
          />
        ))}
      </MenuPanel>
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
