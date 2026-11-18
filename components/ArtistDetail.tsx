'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useDesktop } from '@/lib/useDesktop';
import { usePlayer } from '@/store/player';
import { artistSongsClient } from '@/lib/saavnSearchClient';
import { playTasteTracks } from '@/lib/actions';
import BlockedGate from '@/components/BlockedGate';
import { pushRecentArtists } from '@/lib/sync';
import { resolveQuery, trackQuery } from '@/lib/resolveClient';
import { songTitleKey } from '@/lib/format';
import { ArtistCover } from '@/components/ArtistRow';
import { RowMenu } from '@/components/TasteShelf';
import { Close, Heart, Play, Search, Share, Shuffle } from '@/components/icons';
import { labelled } from '@/lib/labelled';
import type { Track } from '@/store/player';
import { isLikedSong } from '@/lib/ownLists';

/**
 * An artist's songs, Spotify-style: a circular header, Play + Shuffle, then the
 * songs fetched live from JioSaavn by the artist's name. A full-screen overlay
 * gated by `artistView`, opened by tapping an artist avatar anywhere. Mirrors
 * PlaylistDetail's overlay pattern (z below the mini player, Escape to close).
 */
/** A uniform (Fisher-Yates) shuffle — a random comparator to sort() is biased. */
function shuffled<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export default function ArtistDetail() {
  const name = usePlayer((s) => s.artistView);
  const desktop = useDesktop();
  const set = usePlayer((s) => s.set);
  const videoMode = usePlayer((s) => s.videoMode);
  const songs = usePlayer((s) => s.songs);
  const toggleLikeSong = usePlayer((s) => s.toggleLikeSong);
  // The song playing right now, so its row gets the same "now playing" cue the
  // playlists use. Match by id, or by title-key when the row hasn't resolved an
  // id yet (an artist row starts id-less until it's played).
  const curTrack = usePlayer((s) => s.tracks[s.index]);
  const playing = usePlayer((s) => s.playing);
  const curId = curTrack?.id;
  const curKey = curTrack ? songTitleKey(curTrack.title ?? '') : '';

  const open = name !== null;
  const [tracks, setTracks] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(0);
  // Search-within-artist: filter the loaded songs by title/artist. Opening it
  // eagerly pages in the rest of the catalogue (bounded) so the filter sees more
  // than the first page.
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const hasMore = useRef(true);
  const fetchingMore = useRef(false); // synchronous re-entrancy guard for loadMore
  const seen = useRef<Set<string>>(new Set()); // songTitleKey — dedupe across pages
  const reqId = useRef(0);
  const body = useRef<HTMLDivElement>(null);

  // Map catalogue hits to tracks, dropping any whose title is already shown.
  const hitsToTracks = (hits: { title: string; artist?: string; image?: string; seconds?: number }[]) => {
    const out: Track[] = [];
    for (const h of hits) {
      const k = songTitleKey(h.title);
      if (!k || seen.current.has(k)) continue;
      seen.current.add(k);
      out.push({
        title: h.title,
        ...(h.artist ? { artist: h.artist } : {}),
        ...(h.image ? { art: h.image } : {}),
        ...(h.seconds ? { seconds: h.seconds } : {}),
        query: trackQuery(h.title, h.artist),
        saavn: true, // a real JioSaavn credit — resolve JioSaavn-first
      });
    }
    return out;
  };

  // Leave theater mode while this overlay is open — otherwise the full-screen
  // video renders behind it and the two read as one merged screen. Subscribes
  // to videoMode (not just open), so turning video on WHILE the overlay is up
  // (the global "v" key) is undone too. Mirrors PlaylistDetail.
  useEffect(() => {
    if (open && videoMode) set({ videoMode: false });
  }, [open, videoMode, set]);

  // First page per artist, superseded if the artist changes mid-flight.
  useEffect(() => {
    if (!open || !name) return;
    const id = ++reqId.current;
    seen.current = new Set();
    hasMore.current = true;
    fetchingMore.current = false;
    setTracks([]);
    setPage(0);
    setSearching(false);
    setQuery('');
    setLoading(true);
    if (body.current) body.current.scrollTop = 0;
    (async () => {
      const hits = await artistSongsClient(name, 0);
      if (id !== reqId.current) return;
      const fresh = hitsToTracks(hits);
      setTracks(fresh);
      hasMore.current = hits.length > 0; // no first page → nothing to page through
      setLoading(false);
      // Remember this artist (with a cover) so it joins the "Artists for you"
      // row, then sync it to the account so it follows the listener across devices.
      usePlayer.getState().recordArtistView(name, fresh[0]?.art);
      void pushRecentArtists(usePlayer.getState().recentArtists);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, name]);

  // Load the next page (infinite scroll), appending only songs not already shown.
  const loadMore = useCallback(async () => {
    // fetchingMore (a ref, set synchronously) closes the window where two scroll
    // events both pass the async `loadingMore` state and double-fetch the same
    // page — whose all-duplicate result would wrongly end pagination.
    if (!name || loading || fetchingMore.current || !hasMore.current) return;
    fetchingMore.current = true;
    const id = reqId.current;
    setLoadingMore(true);
    const next = page + 1;
    const hits = await artistSongsClient(name, next);
    if (id !== reqId.current) {
      fetchingMore.current = false;
      setLoadingMore(false);
      return;
    }
    const fresh = hitsToTracks(hits);
    setPage(next);
    setTracks((cur) => [...cur, ...fresh]);
    if (hits.length === 0 || fresh.length === 0) hasMore.current = false; // exhausted
    fetchingMore.current = false;
    setLoadingMore(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, page, loading]);

  // Fire loadMore as the scroll nears the bottom of the overlay.
  useEffect(() => {
    const el = body.current;
    if (!el || !open) return;
    const onScroll = () => {
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 500) void loadMore();
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [open, loadMore]);

  // Escape to close, matching the sheets and PlaylistDetail.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') set({ artistView: null });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, set]);

  // Search within the artist: page the WHOLE catalogue in (bounded) while a query
  // is active, then filter it locally. Because it's THIS artist's catalogue, the
  // search is global across their songs and never returns other artists'.
  useEffect(() => {
    if (query.trim() && hasMore.current && !fetchingMore.current && page < 15) void loadMore();
  }, [query, tracks.length, page, loadMore]);

  const close = () => set({ artistView: null });

  // Like a row in place. These are query-tracks (no id — likes are id-keyed), so
  // resolve one first, remember it on the track (same object ref lives in
  // `tracks`) so the heart reflects the like, then toggle. Mirrors TasteShelf.
  const likeRow = async (t: Track) => {
    let id = t.id;
    if (!id) {
      id = (await resolveQuery(t.query ?? trackQuery(t.title ?? '', t.artist))) ?? undefined;
      if (!id) return;
      setTracks((cur) => cur.map((x) => (x === t ? { ...x, id } : x)));
    }
    toggleLikeSong({
      id,
      title: t.title,
      ...(t.artist ? { artist: t.artist } : {}),
      ...(t.art ? { art: t.art } : {}),
    });
  };

  const headerArt = tracks[0]?.art;
  const q = query.trim().toLowerCase();
  const visible = q
    ? tracks.filter(
        (t) => (t.title ?? '').toLowerCase().includes(q) || (t.artist ?? '').toLowerCase().includes(q),
      )
    : tracks;
  // Still paging the catalogue in for a search → show a spinner, not "no match".
  const searchBusy = q !== '' && hasMore.current;

  return (
    <div
      // A full-screen overlay on a phone; on a wide screen it is the middle
      // column's content (the page's own scroll), and gone entirely when
      // closed so the shelves take the column back.
      className={
        desktop
          ? `relative z-10 w-full ${open ? '' : 'hidden'}`
          : `fixed inset-0 z-[35] transition-opacity duration-300 ${
              open ? 'opacity-100' : 'pointer-events-none opacity-0'
            }`
      }
      aria-hidden={!open}
    >
      <div
        ref={body}
        className={
          desktop
            ? 'relative rounded-2xl bg-gradient-to-b from-[#3a2f1e] to-ink-900'
            : 'absolute inset-0 overflow-y-auto overflow-x-hidden bg-gradient-to-b from-[#3a2f1e] to-ink-900'
        }
      >
        {/* Pinned back bar (mirrors PlaylistDetail). */}
        <div
          className="sticky top-0 z-10 flex items-center gap-2 bg-gradient-to-b from-ink-900/85 via-ink-900/45 to-transparent px-3 py-2.5"
          style={{ paddingTop: 'max(0.625rem, env(safe-area-inset-top))' }}
        >
          <button
            type="button"
            onClick={close}
            {...labelled('Back')}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-cream-50 transition hover:bg-white/[0.08]"
          >
            <span className="text-[1.4rem] leading-none">‹</span>
          </button>
          {searching && (
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={name ? `Search ${name}…` : 'Search…'}
              className="min-w-0 flex-1 bg-transparent text-[0.95rem] text-cream-50 placeholder:text-cream-600 focus:outline-none"
            />
          )}
          {!searching && name && (
            <button
              type="button"
              onClick={() =>
                set({
                  shareOpen: 'artist',
                  shareArtist: {
                    name,
                    ...(headerArt ? { cover: headerArt } : {}),
                    songs: tracks
                      .slice(0, 4)
                      .map((t) => ({ title: t.title ?? '', ...(t.artist ? { artist: t.artist } : {}) })),
                  },
                })
              }
              {...labelled('Share this artist')}
              className="ml-auto grid h-9 w-9 shrink-0 place-items-center rounded-full text-cream-50 transition hover:bg-white/[0.08]"
            >
              <Share />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setSearching((s) => !s);
              if (searching) setQuery('');
            }}
            {...labelled(searching ? 'Close search' : 'Search in this artist')}
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-cream-50 transition hover:bg-white/[0.08] ${
              searching ? 'ml-auto' : ''
            }`}
          >
            {searching ? <Close /> : <Search />}
          </button>
        </div>

        {name && (
          <div className="mx-auto max-w-2xl px-5 pb-28">
            <div className="flex flex-col items-center pt-2 text-center">
              <ArtistCover img={headerArt} label={name} size={176} />
              <h1 className="mt-5 font-display text-2xl font-black text-cream-50">{name}</h1>
              <p className="mt-1.5 text-[0.8125rem] text-cream-400">
                {loading ? 'Loading…' : `${tracks.length} ${tracks.length === 1 ? 'song' : 'songs'}`}
              </p>
            </div>

            {visible.length > 0 && (
              <div className="mt-4 flex items-center justify-center gap-5">
                <button
                  type="button"
                  onClick={() => playTasteTracks(shuffled(visible), 0, name)}
                  {...labelled('Shuffle')}
                  className="icon-btn h-11 w-11 text-[1.25rem] text-cream-200"
                >
                  <Shuffle />
                </button>
                <button
                  type="button"
                  onClick={() => playTasteTracks(visible, 0, name)}
                  {...labelled('Play')}
                  className="grid h-14 w-14 place-items-center rounded-full bg-gold-400 text-ink-900 shadow-lg transition hover:scale-[1.04]"
                >
                  <Play className="text-[1.5rem]" />
                </button>
              </div>
            )}

            <ol className="mt-6 space-y-0.5">
              {loading || (searchBusy && visible.length === 0) ? (
                <p className="py-10 text-center text-[0.8125rem] text-cream-600">
                  {searchBusy ? 'Searching…' : 'Loading songs…'}
                </p>
              ) : visible.length === 0 ? (
                <p className="py-10 text-center text-[0.8125rem] text-cream-600">
                  {query.trim()
                    ? `No songs match “${query.trim()}”.`
                    : 'No songs found for this artist right now.'}
                </p>
              ) : (
                visible.map((t, i) => {
                  const liked = isLikedSong(songs, t);
                  const active =
                    (!!t.id && t.id === curId) ||
                    (curKey !== '' && songTitleKey(t.title ?? '') === curKey);
                  return (
                    <li
                      key={`${t.title}-${i}`}
                      className={`flex items-center gap-1 rounded-2xl transition ${
                        active ? 'bg-white/[0.08]' : 'hover:bg-white/[0.05]'
                      }`}
                    >
                      <BlockedGate track={t} onAllowed={() => playTasteTracks(visible, i, name)} className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => playTasteTracks(visible, i, name)}
                        aria-current={active ? 'true' : undefined}
                        className="flex w-full min-w-0 items-center gap-3 p-2 text-left"
                      >
                        <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-white/[0.06]">
                          {t.art && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={t.art} alt="" loading="lazy" className="h-full w-full object-cover" />
                          )}
                          {active && (
                            <span className="absolute inset-0 grid place-items-center bg-black/45" aria-label="Now playing">
                              {playing ? (
                                <span className="eq flex h-[14px] items-end gap-[2px]">
                                  <span />
                                  <span />
                                  <span />
                                </span>
                              ) : (
                                <svg viewBox="0 0 24 24" className="h-5 w-5 fill-gold-400">
                                  <path d="M8 5v14l11-7z" />
                                </svg>
                              )}
                            </span>
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={`block truncate text-[0.9rem] font-semibold ${active ? 'text-gold-400' : 'text-cream-50'}`}>{t.title}</span>
                          {t.artist && <span className="block truncate text-xs text-cream-400">{t.artist}</span>}
                        </span>
                      </button>
                      </BlockedGate>
                      <button
                        type="button"
                        onClick={() => void likeRow(t)}
                        aria-pressed={liked}
                        {...labelled(liked ? 'Unlike' : 'Like')}
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-full"
                      >
                        <Heart className={liked ? 'fill-current text-gold-400' : 'text-cream-400'} />
                      </button>
                      <RowMenu track={t} />
                    </li>
                  );
                })
              )}
            </ol>
            {loadingMore && !query.trim() && (
              <p className="py-6 text-center text-[0.8125rem] text-cream-600">Loading more…</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
