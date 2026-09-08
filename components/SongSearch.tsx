'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePlayer } from '@/store/player';
import { openSong, playTasteTracks, isImportableLink, openPastedLink } from '@/lib/actions';
import { rank } from '@/lib/fuzzy';
import { readSongs, type IndexedSong } from '@/lib/songIndex';
import { cacheAll } from '@/lib/trackCache';
import type { LyricsResult } from '@/lib/lyrics';
import { Play, Search, Spinner } from '@/components/icons';
import { labelled } from '@/lib/labelled';
import { ArtistCover } from '@/components/ArtistRow';
import { thumbUrl, songTitleKey, artistNames } from '@/lib/format';
import { searchSaavnClient } from '@/lib/saavnSearchClient';
import { trackQuery, searchYouTubeClient } from '@/lib/resolveClient';
import type { SaavnSearchHit } from '@/lib/saavn';
import type { Track } from '@/store/player';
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
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || isImportableLink(q)) {
      setSaavn([]);
      setYt([]);
      setSearching(false);
      return;
    }
    let live = true;
    setSearching(true);
    setYt([]);
    const t = setTimeout(async () => {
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

  const playHit = (h: SaavnSearchHit) => playTasteTracks([hitToTrack(h)], 0, h.title);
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
                    onClick={() => set({ artistView: a.name })}
                    className="flex w-[68px] shrink-0 flex-col items-center gap-1.5"
                  >
                    <ArtistCover img={a.art} label={a.name} size={60} />
                    <span className="w-full truncate text-center text-[0.6875rem] text-cream-400">{a.name}</span>
                  </button>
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
                    <button
                      type="button"
                      onClick={() => openSong(item)}
                      className="flex min-w-0 flex-1 items-center gap-3 p-2 text-left"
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
                  <li
                    key={`${h.title}-${i}`}
                    className="flex items-center gap-1 rounded-2xl transition hover:bg-white/[0.05]"
                  >
                    <button
                      type="button"
                      onClick={() => playHit(h)}
                      className="flex min-w-0 flex-1 items-center gap-3 p-2 text-left"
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
                    {/* The full options on a catalogue hit — add to queue, add to
                        a playlist, share — like a song anywhere else. */}
                    <RowMenu track={hitToTrack(h)} />
                  </li>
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
                    <button
                      type="button"
                      onClick={() => playTasteTracks([ytTrack(c)], 0, c.title)}
                      className="flex min-w-0 flex-1 items-center gap-3 p-2 text-left"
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
                    <RowMenu track={ytTrack(c)} />
                  </li>
                ))}
              </ul>
            </>
          )}

          {/* Only when nothing matched anywhere AND the catalogue search has
              settled — otherwise the note flashes during the debounce/fetch. */}
          {results.length === 0 && saavn.length === 0 && yt.length === 0 && !searching && (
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
