'use client';

import { useMemo, useState } from 'react';
import { usePlayer } from '@/store/player';
import { openSong } from '@/lib/actions';
import { rank } from '@/lib/fuzzy';
import { readSongs, type IndexedSong } from '@/lib/songIndex';
import { cacheAll } from '@/lib/trackCache';
import type { LyricsResult } from '@/lib/lyrics';
import { Play, Search } from '@/components/icons';
import { labelled } from '@/lib/labelled';
import { ArtistCover } from '@/components/ArtistRow';
import { thumbUrl } from '@/lib/format';

/**
 * Search every song this browser has played, across all playlists — and the
 * words inside them, where those words are already here.
 *
 * ON LYRICS, honestly: lyrics are searched for songs whose lyrics have been
 * OPENED at some point, because those are cached locally. Searching the words
 * of every song in every playlist would mean fetching lyrics for all of them —
 * hundreds of requests to a free, volunteer-run service, and a search box that
 * stalls for a minute. So the panel says which songs it could search rather
 * than quietly returning nothing for the rest.
 *
 * Everything here runs against local storage. No request is made while typing.
 */
export default function SongSearch() {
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

  // Spotify-style: the artists present in the matches, as circular chips above
  // the songs. Derived from the results (distinct artists, first-seen), each
  // with one of that artist's covers. Tapping opens the artist's songs.
  const artists = useMemo(() => {
    const seen = new Set<string>();
    const out: { name: string; art?: string }[] = [];
    for (const { item } of results) {
      const a = item.artist?.trim();
      if (!a || seen.has(a.toLowerCase())) continue;
      seen.add(a.toLowerCase());
      out.push(item.id ? { name: a, art: thumbUrl(item.id) } : { name: a });
      if (out.length >= 6) break;
    }
    return out;
  }, [results]);

  const withLyrics = Object.keys(lyrics).length;

  return (
    <div>
      <div className="glass flex items-center gap-2 rounded-full p-1 pl-3.5 focus-within:border-gold-400/30">
        <Search className="shrink-0 text-[0.8125rem] text-cream-600" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          type="search"
          autoComplete="off"
          spellCheck={false}
          maxLength={120}
          placeholder="Search your songs"
          {...labelled('Search every song you have played')}
          className="min-w-0 flex-1 bg-transparent py-2 text-[0.8125rem] text-cream-50 outline-none placeholder:text-cream-600"
        />
      </div>

      {query.trim() && (
        <>
          {artists.length > 0 && (
            <div className="mt-2">
              <p className="mb-2 px-1 text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-cream-500">
                Artists
              </p>
              <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1">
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
          {results.length === 0 ? (
            <p className="px-2 py-4 text-[0.75rem] leading-relaxed text-cream-600">
              Nothing matched. Only playlists you have opened can be searched — this browser has
              {' '}
              {songs.length} song{songs.length === 1 ? '' : 's'} indexed
              {withLyrics > 0 && `, ${withLyrics} of them with lyrics`}.
            </p>
          ) : (
            <ul className="mt-2 space-y-0.5">
              {results.map(({ item, where }) => (
                <li key={item.id || `${item.list}|${item.title}`}>
                  <button
                    type="button"
                    onClick={() => openSong(item)}
                    className={`flex w-full items-center gap-3 rounded-2xl p-2 text-left transition hover:bg-white/[0.05] ${
                      item.id !== '' && tracks[index]?.id === item.id ? 'bg-white/[0.08]' : ''
                    }`}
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
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
