'use client';

import { useEffect, useRef, useState } from 'react';
import { useDesktop } from '@/lib/useDesktop';
import { usePlayer } from '@/store/player';
import { openSaved, openSong } from '@/lib/actions';
import { isOwnList } from '@/lib/ownLists';
import { thumbUrl } from '@/lib/format';
import { caps } from '@/lib/device';
import { Check, Pause, Play, Plus, Share, Shuffle } from '@/components/icons';
import { PanelSongRow, PlaylistCover, songsForList, type PanelSong } from '@/components/HomeShelves';
import { labelled } from '@/lib/labelled';

/**
 * The Spotify-style playlist screen: a big cover, the name, owner and count, a
 * Shuffle and a Play button, then the songs — opened by tapping a playlist. A
 * full-screen overlay (z below the mini player, so the now-playing bar stays
 * visible on top). Its header collapses on scroll into a pinned bar.
 */
export default function PlaylistDetail() {
  const key = usePlayer((s) => s.detailKey);
  const desktop = useDesktop();
  const library = usePlayer((s) => s.library);
  const set = usePlayer((s) => s.set);
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const listId = usePlayer((s) => s.listId);
  const sourceUrl = usePlayer((s) => s.sourceUrl);
  const listTitle = usePlayer((s) => s.listTitle);
  const videoMode = usePlayer((s) => s.videoMode);
  const playing = usePlayer((s) => s.playing);
  const playAt = usePlayer((s) => s.playAt);
  const toggle = usePlayer((s) => s.toggle);
  const shuffle = usePlayer((s) => s.shuffle);
  const toggleShuffle = usePlayer((s) => s.toggleShuffle);
  const user = usePlayer((s) => s.user);

  const draft = usePlayer((s) => s.detailDraft);
  const open = key !== null;
  // The library's copy, else the unsaved draft opened to look at (a Daily Mix).
  const kept = library.find((l) => l.list === key);
  const list = kept ?? (draft && draft.list === key ? draft : undefined);
  // A draft has a plain Save button too — keeping a mix without playing it.
  const draftShown = !!list && !kept;
  // "This list is the one playing." Usually the key matches — but a mix (or a
  // list synced from another device) can carry a slightly different key format
  // (RDMM vs RD, etc.), so also treat it as active when the live queue's title
  // is this list's, which is what lets its songs show instead of a stuck
  // "Loading… 0 songs" while it is clearly playing.
  const listLabel = list ? list.name ?? list.title : '';
  const active =
    !!list &&
    (list.list === listId ||
      list.list === sourceUrl ||
      (tracks.length > 0 && !!listTitle && listLabel === listTitle));
  const currentId = tracks[index]?.id;

  const [scrolled, setScrolled] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open && body.current) body.current.scrollTop = 0;
    setScrolled(false);
    // Opening a playlist leaves theater mode — otherwise the detail overlay and
    // the full-screen video stacked and read as one merged screen.
    if (open && videoMode) set({ videoMode: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, key]);

  // A reference list (a mix, a YouTube/imported list) synced from elsewhere or
  // never opened here has no songs in the index yet, so the screen sat on
  // "Loading…" forever. Open it for real — but PAUSED (autoplay false), so the
  // songs load and the screen fills without hijacking whatever is playing into
  // this one until you actually press play. Own lists carry their songs inline,
  // so they never need this.
  useEffect(() => {
    if (open && list && !active && songs.length === 0) openSaved(list, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, key]);

  // Escape to close, matching the sheets.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') set({ detailKey: null });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, set]);

  // Active → the real loaded queue; else the songs we already know (own list
  // inline, or an opened source list from the song index).
  const liveSongs: PanelSong[] = tracks.map((t) => ({
    id: t.id ?? '',
    title: t.title ?? t.query ?? 'Loading…',
    artist: t.artist,
    art: t.art,
  }));
  // Prefer the live queue when this list is playing; fall back to what the song
  // index already knows (a list opened before) so an embed that hasn't reported
  // its playlist yet doesn't leave the screen blank.
  const indexSongs = list ? songsForList(list.list, list, []) : [];
  const songs: PanelSong[] = !list
    ? []
    : active
      ? liveSongs.length
        ? liveSongs
        : indexSongs
      : indexSongs;

  const slow = caps().slowNetwork;
  const first = songs[0];
  // The cover, derived like Home's card so the image shows even before the songs
  // load: the first known song, else a mix's seed video. Without the seed
  // fallback a mix showed a cover on Home but a blank tile here.
  const art =
    (first?.art ?? (first?.id ? thumbUrl(first.id, slow) : null)) ??
    (list?.seed ? thumbUrl(list.seed, slow) : null);
  const own = list ? isOwnList(list) : false;
  const owner = own ? (user?.name ?? 'You') : 'Playlist';

  const close = () => set({ detailKey: null });
  const onPlay = () => {
    if (!list) return;
    if (active) toggle();
    else openSaved(list); // shuffle-on already starts on a random song
  };
  const onShuffle = () => {
    if (!list) return;
    if (shuffle) {
      toggleShuffle();
    } else {
      toggleShuffle(); // turn on, then start shuffled (random first song)
      openSaved(list);
    }
  };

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
      {/* Warm top wash fading into the page, like the app's detail screen. */}
      <div
        ref={body}
        className={
          desktop
            ? 'relative rounded-2xl bg-gradient-to-b from-[#3a2f1e] to-ink-900'
            : 'absolute inset-0 overflow-y-auto overflow-x-hidden bg-gradient-to-b from-[#3a2f1e] to-ink-900'
        }
        onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 210)}
      >
        {/* Pinned bar: a back button, and — once the header scrolls away — the
            name and a small play button, exactly like the app. */}
        <div
          className={`sticky top-0 z-10 flex items-center gap-2 px-3 py-2.5 transition-colors ${
            // A scrim even before it collapses: the cover scrolls up UNDER this
            // bar, and with no background it bled through the notch and behind
            // the back button as a broken-looking overlap. The gradient keeps
            // the status-bar area dark and the back button legible throughout;
            // at 210px it firms into the solid, blurred bar.
            scrolled
              ? 'bg-ink-900/95 backdrop-blur-md'
              : 'bg-gradient-to-b from-ink-900/85 via-ink-900/45 to-transparent'
          }`}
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
          <p
            className={`min-w-0 flex-1 truncate font-display text-[0.95rem] font-bold text-cream-50 transition-opacity ${
              scrolled ? 'opacity-100' : 'opacity-0'
            }`}
          >
            {list?.name || list?.title}
          </p>
          {list && (
            <button
              type="button"
              onClick={onPlay}
              {...labelled('Play')}
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gold-400 text-ink-900 transition ${
                scrolled ? 'opacity-100' : 'pointer-events-none opacity-0'
              }`}
            >
              {active && playing ? <Pause className="text-[1rem]" /> : <Play className="text-[1rem]" />}
            </button>
          )}
        </div>

        {list && (
          <div className="mx-auto max-w-2xl px-5 pb-28">
            <div className="flex flex-col items-center pt-2 text-center">
              <span className="relative grid aspect-square w-52 max-w-[55vw] place-items-center overflow-hidden rounded-xl shadow-2xl ring-1 ring-white/10">
                <PlaylistCover list={list} art={art} />
              </span>
              <h1 className="mt-5 font-display text-2xl font-black text-cream-50">
                {list.name || list.title}
              </h1>
              <p className="mt-1.5 text-[0.8125rem] text-cream-400">
                {owner} · {songs.length} {songs.length === 1 ? 'song' : 'songs'}
              </p>
            </div>

            {/* Controls row: shuffle toggle + big play + share, like the app. */}
            <div className="mt-4 flex items-center justify-center gap-5">
              <button
                type="button"
                onClick={onShuffle}
                aria-pressed={shuffle}
                {...labelled(shuffle ? 'Shuffle on' : 'Shuffle')}
                className={`icon-btn h-11 w-11 text-[1.25rem] ${shuffle ? 'text-gold-400' : 'text-cream-200'}`}
              >
                <Shuffle />
              </button>
              <button
                type="button"
                onClick={onPlay}
                {...labelled(active && playing ? 'Pause' : 'Play')}
                className="grid h-14 w-14 place-items-center rounded-full bg-gold-400 text-ink-900 shadow-lg transition hover:scale-[1.04]"
              >
                {active && playing ? <Pause className="text-[1.5rem]" /> : <Play className="text-[1.5rem]" />}
              </button>
              <button
                type="button"
                onClick={() => list && set({ shareOpen: 'playlist', shareList: list })}
                {...labelled('Share this playlist')}
                className="icon-btn h-11 w-11 text-[1.25rem] text-cream-200"
              >
                <Share />
              </button>
              {(draftShown || (draft && draft.list === key)) && (
                <button
                  type="button"
                  disabled={!draftShown}
                  onClick={() => list && usePlayer.getState().importLists([list])}
                  {...labelled(draftShown ? 'Save to your playlists' : 'Saved to your playlists')}
                  className={`icon-btn h-11 w-11 text-[1.25rem] ${draftShown ? 'text-cream-200' : 'text-gold-400'}`}
                >
                  {draftShown ? <Plus /> : <Check />}
                </button>
              )}
            </div>

            {/* Songs */}
            <ol className="mt-6 space-y-0.5">
              {songs.length === 0 ? (
                <p className="py-10 text-center text-[0.8125rem] text-cream-600">
                  Loading this playlist…
                </p>
              ) : (
                songs.map((song, i) => (
                  <PanelSongRow
                    key={`${song.id || song.title}-${i}`}
                    song={song}
                    index={i}
                    active={!!song.id && song.id === currentId}
                    playing={playing}
                    onPlay={() =>
                      active ? playAt(i) : openSong({ id: song.id, title: song.title, list: list.list })
                    }
                  />
                ))
              )}
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}
