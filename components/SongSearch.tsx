'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import { usePlayer } from '@/store/player';
import { openSong, playTasteTracks, isImportableLink, openPastedLink, saveImportLink } from '@/lib/actions';
import { rank } from '@/lib/fuzzy';
import { readSongs, type IndexedSong } from '@/lib/songIndex';
import { cacheAll } from '@/lib/trackCache';
import type { LyricsResult } from '@/lib/lyrics';
import { Close, Play, Plus, Search, Spinner } from '@/components/icons';
import { AdListCard, AdSearchEmpty } from '@/components/Ads';
import { addRecentSearch, removeRecentSearch } from '@/lib/searchHistory';
import { labelled } from '@/lib/labelled';
import { ArtistCover } from '@/components/ArtistRow';
import { thumbUrl, songTitleKey, artistNames } from '@/lib/format';
import { searchSaavnClient, searchSaavnListsClient } from '@/lib/saavnSearchClient';
import type { SaavnListHit } from '@/lib/saavnLists';
import { toast } from '@/lib/toast';
import { trackQuery, searchYouTubeClient } from '@/lib/resolveClient';
import type { SaavnSearchHit } from '@/lib/saavn';
import type { Track } from '@/store/player';
import BlockedGate from '@/components/BlockedGate';
import { RowMenu } from '@/components/TasteShelf';

/** A catalogue hit as a playable query-track (resolves JioSaavn-first on play). */
function hitToTrack(h: SaavnSearchHit): Track {
  return {
    title: h.title,
    ...(h.artist ? { artist: h.artist } : {}),
    ...(h.image ? { art: h.image } : {}),
    ...(h.seconds ? { seconds: h.seconds } : {}),
    query: trackQuery(h.title, h.artist),
    saavn: true,
  };
}

/**
 * Search — your own songs AND the wider catalogue, like Spotify. Your played
 * songs (across every opened playlist) and their lyrics, where cached, are
 * matched locally and instantly; a debounced JioSaavn search adds catalogue
 * results beneath. Tapping a library hit jumps into its list; tapping a
 * catalogue hit plays it.
 *
 * ON LYRICS, honestly: lyrics are searched for songs whose lyrics have been
 * OPENED at some point, because those are cached locally. Searching the words
 * of every song in every playlist would mean fetching lyrics for all of them —
 * hundreds of requests to a free, volunteer-run service, and a search box that
 * stalls for a minute. So the panel says which songs it could search rather
 * than quietly returning nothing for the rest.
 */
/** Where the chips live between visits — the app's key, the same shape. */
const RECENT_KEY = 'mehfil.searches.v1';

export default function SongSearch({ autoFocus = false }: { autoFocus?: boolean } = {}) {
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  /**
   * Keyed on the panel opening, and that matters: this component is mounted
   * with the panel closed, from the first paint. Reading the index once at
   * MOUNT captured it while it was still empty — songs indexed as playlists
   * loaded were then invisible to the search for the rest of the session.
   */
  const open = usePlayer((s) => s.libraryOpen);
  const set = usePlayer((s) => s.set);
  const [query, setQuery] = useState('');

  // Recent searches — the words that led somewhere, as chips under an empty
  // box (the app keeps the same list under the same rule). Remembered when a
  // result is USED — a song played, a list opened or saved, an artist opened —
  // never merely typed, so half-typed words and pasted links stay out.
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_KEY);
      const v = raw ? (JSON.parse(raw) as unknown) : null;
      if (Array.isArray(v)) setRecent(v.filter((e): e is string => typeof e === 'string'));
    } catch {
      /* no stored history — start empty */
    }
  }, []);
  const storeRecent = (update: (prev: string[]) => string[]) =>
    setRecent((prev) => {
      const next = update(prev);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        /* private mode / full — the chips just don't survive a reload */
      }
      return next;
    });
  const remember = () => {
    const q = query.trim();
    if (!q || isImportableLink(q)) return;
    storeRecent((prev) => addRecentSearch(prev, q));
  };

  // A pasted/typed LINK isn't a song to search for — it gets an "Open link" card
  // (opened on click, so an in-progress paste is never opened half-typed).
  const link = useMemo(() => isImportableLink(query), [query]);
  const [opening, setOpening] = useState(false);
  const [linkErr, setLinkErr] = useState<string | null>(null);
  const openLink = async () => {
    setOpening(true);
    setLinkErr(null);
    const r = await openPastedLink(query);
    setOpening(false);
    if (r.ok) {
      setQuery('');
      set({ libraryOpen: false, ...(r.detailKey ? { detailKey: r.detailKey } : {}) });
    } else {
      setLinkErr(r.error ?? 'Could not read that link.');
    }
  };

  // Once per open rather than per keystroke: parsing the index on every letter
  // is what would make this feel slow.
  const songs = useMemo(() => readSongs(), [open]);
  const lyrics = useMemo(() => cacheAll<LyricsResult>('lyrics'), [open]);

  /** `title|artist`, the key lyrics are cached under. */
  const lyricsFor = (song: IndexedSong): string => {
    const hit = lyrics[`${song.title}|${song.artist}`];
    if (!hit?.lines?.length) return '';
    return hit.lines.map((l) => l.text).join(' ');
  };

  const results = useMemo(
    () =>
      rank(query, songs, (song) => [
        { text: song.title, where: '' },
        { text: song.artist, where: song.artist },
        // Weighted below the title: a song whose NAME you typed should always
        // beat one that merely happens to contain the word somewhere in verse
        // three.
        { text: lyricsFor(song), where: 'in the lyrics', weight: 0.55 },
      ]),
    // `lyrics` and `songs` are read once and never mutated here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query, songs],
  );

  // The wider catalogue, debounced — so the search covers songs you've never
  // played, not just your own. Never throws (searchSaavnClient returns []).
  const [saavn, setSaavn] = useState<SaavnSearchHit[]>([]);
  // YouTube fallback hits, for songs JioSaavn's India-heavy catalogue lacks
  // (international / less-famous artists). Each carries a videoId, so it plays
  // directly. Only fetched when JioSaavn is sparse — the common Indian search is
  // unchanged and pays for no extra request.
  const [yt, setYt] = useState<{ id: string; title: string }[]>([]);
  // Albums & playlists the words match ("dhurandhar songs" → the film's
  // album) — each opens through the ordinary link import, so playing one saves
  // it like any pasted JioSaavn link. Its own request; the songs never wait on it.
  const [lists, setLists] = useState<SaavnListHit[]>([]);
  /** URL of the album/playlist card being saved+opened — shows a spinner. */
  const [openingList, setOpeningList] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || isImportableLink(q)) {
      setSaavn([]);
      setYt([]);
      setLists([]);
      setSearching(false);
      return;
    }
    let live = true;
    setSearching(true);
    setYt([]);
    setLists([]);
    const t = setTimeout(async () => {
      void searchSaavnListsClient(q).then((l) => {
        if (live) setLists(l);
      });
      const hits = await searchSaavnClient(q);
      if (!live) return;
      // De-duplicate by song name so the results aren't the same title as many
      // album/compilation versions.
      const seen = new Set<string>();
      const deduped = hits.filter((h) => {
        const k = songTitleKey(h.title);
        if (!k || seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      setSaavn(deduped);
      // Sparse → likely an international / less-famous song JioSaavn doesn't have.
      // Pull YouTube results (which cover any artist) so it's still offered and
      // playable, dropping any that are the same song JioSaavn already showed.
      if (deduped.length < 4) {
        const cands = await searchYouTubeClient(q);
        if (!live) return;
        setYt(
          cands.filter((c) => {
            const k = songTitleKey(c.title);
            return !!k && !seen.has(k);
          }),
        );
      }
      setSearching(false);
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query]);

  const playHit = (h: SaavnSearchHit) => {
    remember();
    return playTasteTracks([hitToTrack(h)], 0, h.title);
  };
  /** Open an album/playlist hit the way a library entry opens: KEEP it in the
   *  library (resolved like a pasted link), then show its detail view — the
   *  songs, ready to play from there. Opening is browsing, so it does not pin:
   *  a list somebody merely looked at must not jump over the ones they put
   *  first. The save button beside it is the one that pins. */
  const openList = async (l: SaavnListHit) => {
    if (openingList) return;
    remember();
    setOpeningList(l.url);
    const err = await saveImportLink(l.url, l.title);
    setOpeningList(null);
    if (err) {
      toast(err, 'bad');
      return;
    }
    setQuery('');
    set({ libraryOpen: false, detailKey: l.url.trim() });
  };
  /** Keep an album/playlist for later, without playing it — the deliberate
   *  choice, so this one pins it to the top. */
  const saveList = async (l: SaavnListHit) => {
    remember();
    const err = await saveImportLink(l.url, l.title, true);
    toast(err ?? `Saved “${l.title}” to your library.`, err ? 'bad' : 'ok');
  };
  /** A YouTube search hit as a playable track — its videoId plays directly. */
  const ytTrack = (c: { id: string; title: string }): Track => ({
    id: c.id,
    title: c.title,
    art: thumbUrl(c.id),
    query: c.title,
  });

  // Spotify-style: the artists present in the matches, as circular chips above
  // the songs. Drawn from your own results first, then the catalogue hits
  // (distinct artists, first-seen), each with one of that artist's covers.
  // Tapping opens the artist's songs.
  const artists = useMemo(() => {
    const seen = new Set<string>();
    const out: { name: string; art?: string }[] = [];
    const add = (name: string | undefined, art?: string) => {
      // Split a joined credit ("Sachin-Jigar, Arijit Singh") into its individual
      // artists, so each shows as its own chip — tapping "Arijit Singh" opens HIS
      // feed (which already includes his collabs and features), not the combined
      // act. A plain single name comes back as one entry unchanged.
      for (const a of artistNames(name)) {
        if (out.length >= 8) break;
        if (seen.has(a.toLowerCase())) continue;
        seen.add(a.toLowerCase());
        out.push(art ? { name: a, art } : { name: a });
      }
    };
    for (const { item } of results) add(item.artist, item.id ? thumbUrl(item.id) : undefined);
    for (const h of saavn) add(h.artist, h.image);
    return out;
  }, [results, saavn]);

  const withLyrics = Object.keys(lyrics).length;

  return (
    <div>
      <div className="glass flex items-center gap-2 rounded-full p-1 pl-3.5 focus-within:border-gold-400/30">
        <Search className="shrink-0 text-[0.8125rem] text-cream-600" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          type="search"
          autoFocus={autoFocus}
          autoComplete="off"
          spellCheck={false}
          maxLength={120}
          placeholder="What do you want to listen to?"
          {...labelled('Search songs, artists and your library')}
          className="min-w-0 flex-1 bg-transparent py-2 text-[0.8125rem] text-cream-50 outline-none placeholder:text-cream-600"
        />
      </div>

      {/* Admin-configurable promo for an empty search box. Nothing when the
          format is off, so this page is unchanged. */}
      {!query.trim() && <AdSearchEmpty />}

      {!query.trim() && recent.length > 0 && (
        <div className="mt-3">
          <div className="mb-2 flex items-center justify-between px-1">
            <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-cream-500">
              Recent searches
            </p>
            <button
              type="button"
              onClick={() => storeRecent(() => [])}
              className="text-[0.6875rem] text-cream-600 transition hover:text-cream-300"
            >
              Clear
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {recent.map((term) => (
              <span key={term} className="pill !gap-1 !py-1 !pr-1.5 !text-[0.71875rem]">
                <button type="button" onClick={() => setQuery(term)} className="max-w-[12rem] truncate">
                  {term}
                </button>
                <button
                  type="button"
                  onClick={() => storeRecent((prev) => removeRecentSearch(prev, term))}
                  {...labelled(`Remove ${term} from recent searches`)}
                  className="grid h-5 w-5 place-items-center rounded-full text-cream-600 transition hover:bg-white/10 hover:text-cream-200"
                >
                  <Close className="text-[0.625rem]" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {query.trim() && link && (
        <div className="mt-2">
          <button
            type="button"
            onClick={() => void openLink()}
            disabled={opening}
            className="glass flex w-full items-center gap-3 rounded-2xl p-3 text-left transition hover:bg-white/[0.05] disabled:opacity-60"
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gold-400/15 text-gold-400">
              {opening ? <Spinner className="text-[0.9375rem]" /> : <Play className="text-[0.8125rem]" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[0.8125rem] font-semibold text-cream-50">Open this link</span>
              <span className="mt-0.5 block truncate text-[0.6875rem] text-cream-600">{query.trim()}</span>
            </span>
          </button>
          {linkErr && (
            <p role="alert" className="mt-2 px-1 text-[0.75rem] leading-relaxed text-red-300/90">
              {linkErr}
            </p>
          )}
        </div>
      )}

      {query.trim() && !link && (
        <>
          {artists.length > 0 && (
            <div className="mt-2">
              <p className="mb-2 px-1 text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-cream-500">
                Artists
              </p>
              <div className="no-scrollbar -mx-1 flex gap-3 overflow-x-auto px-1 pb-1">
                {artists.map((a) => (
                  <button
                    key={a.name}
                    type="button"
                    onClick={() => {
                      remember();
                      set({ artistView: a.name });
                    }}
                    className="flex w-[68px] shrink-0 flex-col items-center gap-1.5"
                  >
                    <ArtistCover img={a.art} label={a.name} size={60} />
                    <span className="w-full truncate text-center text-[0.6875rem] text-cream-400">{a.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {/* Albums & playlists — a film's soundtrack, an editorial list. Tap
              plays (and saves) the whole list; the + keeps it for later. */}
          {lists.length > 0 && (
            <div className="mt-3">
              <p className="mb-2 px-1 text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-cream-500">
                Albums &amp; playlists
              </p>
              <div className="no-scrollbar -mx-1 flex gap-3 overflow-x-auto px-1 pb-1">
                {lists.map((l) => (
                  <div key={l.url} className="relative w-[124px] shrink-0">
                    <button type="button" onClick={() => void openList(l)} className="block w-full text-left">
                      <span className="relative block h-[124px] w-[124px] overflow-hidden rounded-xl bg-white/[0.06]">
                        {l.image && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={l.image} alt="" loading="lazy" className="h-full w-full object-cover" />
                        )}
                        {openingList === l.url && (
                          <span className="absolute inset-0 grid place-items-center rounded-xl bg-black/60">
                            <span className="h-5 w-5 animate-spin rounded-full border-2 border-cream-50 border-t-transparent" />
                          </span>
                        )}
                      </span>
                      {/* NO `block` HERE. `line-clamp-2` works by setting
                          `display: -webkit-box`, and Tailwind emits `.block`
                          AFTER `.line-clamp-*` in the stylesheet — so the two
                          together silently cancel the clamp, and a mashup
                          album called "Ada / Shake It / Saiyyan / …" ran to
                          nine lines and pushed the whole row down the page.
                          The full name is on the element for a hover. */}
                      <span
                        title={l.title}
                        className="mt-1.5 line-clamp-2 text-[0.75rem] leading-snug text-cream-50"
                      >
                        {l.title}
                      </span>
                      <span
                        title={l.subtitle ?? undefined}
                        className="mt-0.5 block truncate text-[0.6875rem] text-cream-600"
                      >
                        {l.kind === 'album' ? 'Album' : 'Playlist'}
                        {l.subtitle ? ` · ${l.subtitle}` : ''}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void saveList(l)}
                      {...labelled(`Save ${l.title} to your library`)}
                      className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-black/60 text-cream-50 transition hover:bg-black/80"
                    >
                      <Plus className="text-[0.75rem]" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
          {/* Your library — instant, local. */}
          {results.length > 0 && (
            <>
              <p className="mb-1 mt-3 px-1 text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-cream-500">
                From your library
              </p>
              <ul className="space-y-0.5">
                {results.map(({ item, where }) => (
                  <li
                    key={item.id || `${item.list}|${item.title}`}
                    className={`flex items-center gap-1 rounded-2xl transition hover:bg-white/[0.05] ${
                      item.id !== '' && tracks[index]?.id === item.id ? 'bg-white/[0.08]' : ''
                    }`}
                  >
                    <BlockedGate
                      track={{ ...(item.id ? { id: item.id } : {}), title: item.title, ...(item.artist ? { artist: item.artist } : {}) }}
                      onAllowed={() => {
                        remember();
                        openSong(item);
                      }}
                      className="min-w-0 flex-1"
                    >
                    <button
                      type="button"
                      onClick={() => {
                        remember();
                        openSong(item);
                      }}
                      className="flex w-full min-w-0 items-center gap-3 p-2 text-left"
                    >
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-white/[0.06] text-[0.6875rem] text-cream-200">
                        <Play />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[0.8125rem] text-cream-50">{item.title}</span>
                        <span className="mt-0.5 block truncate text-[0.6875rem] text-cream-600">
                          {[item.artist, item.listTitle, where].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                    </button>
                    </BlockedGate>
                    {/* The full options on an app-song hit too — add to queue,
                        add to a playlist, share — like a song anywhere else. */}
                    <RowMenu
                      track={{
                        ...(item.id ? { id: item.id } : {}),
                        title: item.title,
                        ...(item.artist ? { artist: item.artist } : {}),
                        query: trackQuery(item.title, item.artist),
                      }}
                    />
                  </li>
                ))}
              </ul>
            </>
          )}

          {/* The wider catalogue — JioSaavn. */}
          {saavn.length > 0 && (
            <>
              <p className="mb-1 mt-3 px-1 text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-cream-500">
                Songs
              </p>
              <ul className="space-y-0.5">
                {saavn.map((h, i) => (
                  <Fragment key={`${h.title}-${i}`}>
                  <li className="flex items-center gap-1 rounded-2xl transition hover:bg-white/[0.05]">
                    <BlockedGate track={hitToTrack(h)} onAllowed={() => playHit(h)} className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => playHit(h)}
                      className="flex w-full min-w-0 items-center gap-3 p-2 text-left"
                    >
                      <span className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-white/[0.06]">
                        {h.image && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={h.image} alt="" loading="lazy" className="h-full w-full object-cover" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[0.8125rem] text-cream-50">{h.title}</span>
                        {h.artist && (
                          <span className="mt-0.5 block truncate text-[0.6875rem] text-cream-600">
                            Song · {h.artist}
                          </span>
                        )}
                      </span>
                    </button>
                    </BlockedGate>
                    {/* The full options on a catalogue hit — add to queue, add to
                        a playlist, share — like a song anywhere else. */}
                    <RowMenu track={hitToTrack(h)} />
                  </li>
                  {/* Every Nth row, if an admin turned the sponsored row on. */}
                  <AdListCard row={i} />
                  </Fragment>
                ))}
              </ul>
            </>
          )}

          {/* YouTube fallback — songs JioSaavn's catalogue lacks (international /
              less-famous). Shown beneath the JioSaavn songs, only when Saavn was
              sparse; each plays directly by its videoId. */}
          {yt.length > 0 && (
            <>
              <p className="mb-1 mt-3 px-1 text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-cream-500">
                More songs
              </p>
              <ul className="space-y-0.5">
                {yt.map((c) => (
                  <li
                    key={c.id}
                    className="flex items-center gap-1 rounded-2xl transition hover:bg-white/[0.05]"
                  >
                    <BlockedGate
                      track={ytTrack(c)}
                      onAllowed={() => {
                        remember();
                        void playTasteTracks([ytTrack(c)], 0, c.title);
                      }}
                      className="min-w-0 flex-1"
                    >
                    <button
                      type="button"
                      onClick={() => {
                        remember();
                        void playTasteTracks([ytTrack(c)], 0, c.title);
                      }}
                      className="flex w-full min-w-0 items-center gap-3 p-2 text-left"
                    >
                      <span className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-white/[0.06]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={thumbUrl(c.id)}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[0.8125rem] text-cream-50">{c.title}</span>
                      </span>
                    </button>
                    </BlockedGate>
                    <RowMenu track={ytTrack(c)} />
                  </li>
                ))}
              </ul>
            </>
          )}

          {/* Only when nothing matched anywhere AND the catalogue search has
              settled — otherwise the note flashes during the debounce/fetch. */}
          {results.length === 0 && saavn.length === 0 && yt.length === 0 && lists.length === 0 && !searching && (
            <p className="px-2 py-4 text-[0.75rem] leading-relaxed text-cream-600">
              Nothing matched. Your library has {songs.length} song{songs.length === 1 ? '' : 's'} indexed
              {withLyrics > 0 && `, ${withLyrics} of them with lyrics`}.
            </p>
          )}
        </>
      )}
    </div>
  );
}
