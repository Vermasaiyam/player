'use client';

import { useEffect, useState } from 'react';
import { likedSongs, MIXES_ID, recentSongs, usePlayer, type SavedList, type SongEntry } from '@/store/player';
import { ON_REPEAT_ID, openSong, playRecommended, recommendedList } from '@/lib/actions';
import { readSongs } from '@/lib/songIndex';
import { readPlayLog } from '@/lib/playLog';
import { RECAP_MIN_SONGS } from '@/lib/insights';
import { Heart, List, More, Pause, Play, Plus, Share, Shuffle } from '@/components/icons';
import { RowMenu } from '@/components/TasteShelf';
import { labelled } from '@/lib/labelled';

/** A song as the expand panel needs it, however the list stores them. */
export type PanelSong = { id: string; title: string; artist?: string; art?: string };

/**
 * The songs of a list, from whatever this browser already knows — no fetch. On
 * Repeat is generated; a list the listener built carries its own tracks; any
 * other opened list has its songs in the index. A list never opened is genuinely
 * unknown here, so the panel says so and offers to open it.
 */
export function songsForList(key: string, list: SavedList | undefined, recs: PanelSong[]): PanelSong[] {
  if (key === ON_REPEAT_ID) return recs;
  if (list?.tracks?.length) {
    return list.tracks
      .filter((t) => t.id || t.title)
      .map((t) => ({ id: t.id ?? '', title: t.title, artist: t.artist, art: t.art }));
  }
  const seen = new Set<string>();
  const out: PanelSong[] = [];
  for (const s of readSongs()) {
    if (s.list !== key) continue;
    const k = s.id || s.title;
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push({ id: s.id, title: s.title, artist: s.artist });
  }
  return out;
}

/**
 * A cover for a saved playlist. Nothing stores one — a SavedList is just a name
 * and a count — so it is derived from what we already have: a mix is built
 * around a `seed` video, and any other opened list has its songs in the index,
 * the first with a known video id giving the thumbnail. An import never opened
 * (no ids yet) falls through to the Play glyph.
 */
function playlistArt(list: SavedList, firstVideo: Map<string, string>): string | null {
  // A list the listener built carries its own songs, so its first one is the
  // cover — nothing has to be looked up, and it is right from the first add.
  const first = list.tracks?.[0];
  if (first) return first.art ?? (first.id ? `https://i.ytimg.com/vi/${first.id}/mqdefault.jpg` : null);
  const id = list.seed || firstVideo.get(list.list);
  return id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : null;
}

/**
 * A generated cover for a playlist with no derivable art (a synced stub before
 * its songs load): a warm dark tile with its initial in gold serif, on the
 * app's own palette — no off-theme colours. Free, no network.
 */
function GeneratedCover({ label }: { label: string }) {
  const initial = (label.trim()[0] ?? '♪').toUpperCase();
  return (
    <span className="absolute inset-0 grid place-items-center bg-gradient-to-br from-ink-600 to-ink-800">
      <span className="font-display text-[1.75rem] text-gold-400/85">{initial}</span>
    </span>
  );
}

/**
 * A playlist's cover. A list the listener BUILDS (own lists, and Mixes) forms a
 * 2x2 collage from its first four songs — Spotify's auto-cover. A LINK-formed
 * list keeps its own image (from the link, else its first song), exactly as
 * before; only own/Mixes collage.
 */
export function PlaylistCover({ list, art }: { list: SavedList; art: string | null }) {
  const own = list.source === 'own';
  if (own) {
    const thumbs: string[] = [];
    for (const t of list.tracks ?? []) {
      const u = t.art ?? (t.id ? `https://i.ytimg.com/vi/${t.id}/mqdefault.jpg` : '');
      if (u && !thumbs.includes(u)) thumbs.push(u);
      if (thumbs.length === 4) break;
    }
    if (thumbs.length >= 4) {
      return (
        <span className="absolute inset-0 grid grid-cols-2 grid-rows-2">
          {thumbs.map((u, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src={u} alt="" loading="lazy" className="h-full w-full object-cover" />
          ))}
        </span>
      );
    }
  }
  if (art) {
    // eslint-disable-next-line @next/next/no-img-element
    return (
      <img
        src={art}
        alt=""
        loading="lazy"
        className="absolute inset-0 h-full w-full object-cover transition group-hover:scale-[1.03]"
      />
    );
  }
  return <GeneratedCover label={list.name || list.title} />;
}

/**
 * The home shelves: your playlists, liked songs and recently played — the same
 * carousels the app opens to. Each row is hidden when empty, so a first-time
 * visitor still sees the clean landing. Tapping a playlist opens it; tapping a
 * song plays it on its own.
 */
export default function HomeShelves() {
  const library = usePlayer((s) => s.library);
  const songs = usePlayer((s) => s.songs);
  // What is playing now, so the active playlist and song read as active
  // everywhere — a pause icon on the running one, a highlight on the rest.
  const playing = usePlayer((s) => s.playing);
  const listId = usePlayer((s) => s.listId);
  const sourceUrl = usePlayer((s) => s.sourceUrl);
  const currentId = usePlayer((s) => s.tracks[s.index]?.id);
  const toggle = usePlayer((s) => s.toggle);
  const removeFromHistory = usePlayer((s) => s.removeFromHistory);
  // The live queue, so an opened list shows its ACTUAL songs (a synced playlist
  // is a stub until it loads) and the playing one is highlighted.
  const tracks = usePlayer((s) => s.tracks);
  const playAt = usePlayer((s) => s.playAt);
  const isActiveList = (key: string) => key === listId || key === sourceUrl;

  const set = usePlayer((s) => s.set);
  // Which On Repeat card is expanded to show its songs. Real playlists now open
  // the full detail screen instead of expanding in place.
  const [openKey, setOpenKey] = useState<string | null>(null);
  // Tapping a playlist opens its full detail screen (Spotify-style).
  const openList = (l: SavedList) => set({ detailKey: l.list });
  const openOnRepeat = () => {
    if (openKey === ON_REPEAT_ID) return setOpenKey(null);
    if (!isActiveList(ON_REPEAT_ID)) playRecommended(0);
    setOpenKey(ON_REPEAT_ID);
  };

  const liveSongs: PanelSong[] = tracks.map((t) => ({
    id: t.id ?? '',
    title: t.title ?? t.query ?? 'Loading…',
    artist: t.artist,
    art: t.art,
  }));

  const playlists = [...library]
    // A one-track "playlist" is a single song that belongs in Mixes, not a
    // shelf of its own — hide the clutter (older ones included). Mixes itself
    // always shows, however few songs it holds.
    .filter((l) => l.list === MIXES_ID || (l.count ?? 0) > 1)
    .sort(
      (a, b) =>
        Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
        (b.playedAt ?? b.savedAt ?? 0) - (a.playedAt ?? a.savedAt ?? 0),
    );
  const liked = likedSongs(songs).slice(0, 24);
  const recent = recentSongs(songs).slice(0, 24);

  // "On Repeat" — a generated playlist of your most-played songs (lib/recommend).
  // Recomputed here from the play log; subscribing to `songs` and `recEvents`
  // keeps this re-rendering as you listen and once the cross-device log arrives.
  // Shown only once there is enough to make a real mix.
  usePlayer((s) => s.recEvents);
  const recs = recommendedList();
  const onRepeat = recs.length >= 4;
  const onRepeatArt =
    recs[0]?.art ?? (recs[0]?.id ? `https://i.ytimg.com/vi/${recs[0].id}/mqdefault.jpg` : null);
  const onRepeatActive = isActiveList(ON_REPEAT_ID);

  // Show "Your Recap" only when the Recap itself would have enough to build — it
  // gates on real play EVENTS (distinct top songs), not on `recs`, which seeds
  // synthetic events from synced history and so can reach 5 with zero listening.
  // Reading the same signal stops Home offering a Recap that opens empty.
  const recapReadyNow =
    new Set(readPlayLog().filter((e) => e.ts > 0).map((e) => e.v)).size >= RECAP_MIN_SONGS;

  if (!playlists.length && !liked.length && !recent.length && !onRepeat) return null;

  // First known video id per list, for a playlist cover. Built once from the
  // song index (localStorage), newest sighting first so we keep the earliest.
  const firstVideo = new Map<string, string>();
  for (const s of readSongs()) {
    if (s.id && s.list) firstVideo.set(s.list, s.id);
  }

  return (
    <div className="mx-auto mt-12 w-full max-w-3xl space-y-8 px-1 text-left">
      {/* Your Recap (Wrapped), surfaced on Home the way Spotify does — not
          buried under Insights. Shown once there is enough listening. */}
      {recapReadyNow && (
        <button
          type="button"
          onClick={() => usePlayer.getState().set({ recapOpen: true, insightsOpen: false })}
          className="flex w-full items-center gap-4 rounded-2xl bg-gradient-to-br from-[#4A2E6E] to-[#1C1826] p-4 text-left transition hover:brightness-110 active:scale-[0.99]"
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gold-400/20 text-gold-400">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden>
              <path d="M12 2l1.9 5.6L19.5 9l-4.5 3.3 1.7 5.7L12 14.8 7.3 18l1.7-5.7L4.5 9l5.6-1.4z" />
            </svg>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[0.95rem] font-bold text-cream-50">Your Recap</span>
            <span className="block text-[0.8125rem] text-cream-200">Your top songs &amp; artists, wrapped up</span>
          </span>
          <span className="text-cream-200" aria-hidden>›</span>
        </button>
      )}
      {onRepeat && (
        <Shelf title="On Repeat">
          <button
            type="button"
            onClick={openOnRepeat}
            aria-current={onRepeatActive ? 'true' : undefined}
            aria-expanded={openKey === ON_REPEAT_ID}
            className="group w-40 shrink-0 text-left"
          >
            <span
              className={`relative grid aspect-square w-40 place-items-center overflow-hidden rounded-2xl bg-gradient-to-br from-[#FF2D55] to-[#6A00F4] ring-1 transition ${
                onRepeatActive ? 'ring-2 ring-gold-400' : 'ring-white/10'
              }`}
            >
              {onRepeatArt && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={onRepeatArt}
                  alt=""
                  loading="lazy"
                  className="absolute inset-0 h-full w-full object-cover opacity-45 transition group-hover:scale-[1.03]"
                />
              )}
              <span className="pointer-events-none absolute left-3 top-3 font-display text-[0.8125rem] font-black uppercase tracking-widest text-white/90">
                On
                <br />
                Repeat
              </span>
              <span
                className={`relative grid h-11 w-11 place-items-center rounded-full bg-ink-900/55 backdrop-blur-sm ${
                  onRepeatActive ? 'text-gold-400' : 'text-cream-50'
                }`}
              >
                {onRepeatActive && playing ? (
                  <Pause className="text-[1.2rem]" />
                ) : (
                  <Play className="text-[1.2rem]" />
                )}
              </span>
            </span>
            <span
              className={`mt-2 block truncate text-[0.8125rem] ${onRepeatActive ? 'text-gold-400' : 'text-cream-100'}`}
            >
              On Repeat
            </span>
            <span className="block truncate text-[0.6875rem] text-cream-600">
              {recs.length} songs · your most played
            </span>
          </button>
        </Shelf>
      )}
      {openKey === ON_REPEAT_ID && (
        <SongPanel
          title="On Repeat"
          songs={
            onRepeatActive
              ? liveSongs
              : recs.map((r) => ({ id: r.id, title: r.title ?? 'Unknown', artist: r.artist, art: r.art }))
          }
          currentId={currentId}
          playing={playing}
          onPlayAll={() => playRecommended(0)}
          onShuffle={() => playRecommended(0, true)}
          onPlaySong={(_song, i) => (onRepeatActive ? playAt(i) : playRecommended(i))}
          onClose={() => setOpenKey(null)}
        />
      )}

      {playlists.length > 0 && (
        <Shelf title="Your playlists">
          {playlists.map((l) => {
            const art = playlistArt(l, firstVideo);
            const active = isActiveList(l.list);
            return (
            <button
              key={l.list}
              type="button"
              // Tap opens the list in place: loads its songs (a synced playlist
              // is a stub until then) and shows them below; a second tap closes.
              onClick={() => openList(l)}
              aria-current={active ? 'true' : undefined}
              className="group w-32 shrink-0 text-left"
            >
              <span
                className={`relative grid aspect-square w-32 place-items-center overflow-hidden rounded-2xl bg-white/[0.06] ring-1 transition group-hover:bg-white/[0.1] ${
                  active ? 'ring-2 ring-gold-400' : 'ring-white/10'
                }`}
              >
                {/* Own/Mixes lists collage from their songs; link lists keep
                    their own image; a synced stub falls back to a generated
                    tile — so nothing shows an empty grey square. */}
                <PlaylistCover list={l} art={art} />
                {/* The running playlist shows Pause; everything else shows Play,
                    over a scrim when there is cover art so it stays legible. */}
                <span
                  className={`relative grid h-9 w-9 place-items-center rounded-full ${
                    art ? 'bg-ink-900/55 backdrop-blur-sm' : ''
                  } ${active ? 'text-gold-400' : 'text-cream-100'} ${
                    art && !active ? 'opacity-0 transition group-hover:opacity-100' : ''
                  }`}
                >
                  {active && playing ? (
                    <Pause className="text-[1.1rem]" />
                  ) : (
                    <Play className="text-[1.1rem]" />
                  )}
                </span>
                {l.pinned && <span className="absolute right-2 top-2 text-[0.7rem] text-gold-400 drop-shadow">★</span>}
              </span>
              <span className={`mt-2 block truncate text-[0.8125rem] ${active ? 'text-gold-400' : 'text-cream-100'}`}>
                {l.name || l.title}
              </span>
              <span className="block truncate text-[0.6875rem] text-cream-600">
                {l.count} {l.count === 1 ? 'track' : 'tracks'}
              </span>
            </button>
            );
          })}
        </Shelf>
      )}
      {liked.length > 0 && (
        <Shelf title="Liked songs" icon={<Heart className="fill-current text-[0.8125rem] text-gold-400" />}>
          {liked.map((s) => (
            <SongCard key={s.v} song={s} active={s.v === currentId} playing={playing} onToggle={toggle} />
          ))}
        </Shelf>
      )}

      {recent.length > 0 && (
        <Shelf title="Recently played">
          {recent.map((s) => (
            <SongCard
              key={s.v}
              song={s}
              active={s.v === currentId}
              playing={playing}
              onToggle={toggle}
              onRemove={() => removeFromHistory(s.v)}
            />
          ))}
        </Shelf>
      )}
    </div>
  );
}

/**
 * The songs of the expanded list, opened in place: a FIXED header (name, Play,
 * count) with the song list scrolling under it, the playing song highlighted,
 * and any song a tap away. The header stays put — only the list scrolls — so a
 * long playlist never runs off the page.
 */
export function SongPanel({
  title,
  songs,
  currentId,
  playing,
  emptyNote,
  onPlayAll,
  onShuffle,
  onPlaySong,
  onClose,
}: {
  title: string;
  songs: PanelSong[];
  currentId: string | undefined;
  playing: boolean;
  emptyNote?: string;
  onPlayAll: () => void;
  onShuffle?: () => void;
  onPlaySong: (song: PanelSong, index: number) => void;
  onClose: () => void;
}) {
  return (
    <section className="animate-fade-up overflow-hidden rounded-2xl bg-white/[0.04] ring-1 ring-white/10">
      {/* Fixed header — does not scroll with the songs. */}
      <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2.5">
        <button
          type="button"
          onClick={onPlayAll}
          {...labelled(`Play ${title}`)}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-cream-50 text-ink-900 transition hover:bg-white"
        >
          <Play className="text-[1.05rem]" />
        </button>
        {onShuffle && (
          <button
            type="button"
            onClick={onShuffle}
            {...labelled(`Shuffle ${title}`)}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-cream-200 ring-1 ring-white/10 transition hover:text-gold-400"
          >
            <Shuffle className="text-[1rem]" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.84375rem] font-medium text-cream-50">{title}</p>
          <p className="truncate text-[0.6875rem] text-cream-600">
            {songs.length} {songs.length === 1 ? 'song' : 'songs'}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          {...labelled('Close')}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-cream-400 transition hover:bg-white/[0.06] hover:text-cream-100"
        >
          <span className="text-[1.1rem] leading-none">×</span>
        </button>
      </div>

      {songs.length === 0 ? (
        <p className="px-4 py-8 text-center text-[0.8125rem] text-cream-600">
          {emptyNote ?? 'No songs to show yet.'}
        </p>
      ) : (
        // Only this scrolls; the header above stays fixed.
        <ol className="max-h-72 space-y-0.5 overflow-y-auto p-1.5 [scrollbar-width:thin]">
          {songs.map((song, i) => (
            <PanelSongRow
              key={`${song.id || song.title}-${i}`}
              song={song}
              index={i}
              active={!!song.id && song.id === currentId}
              playing={playing}
              onPlay={() => onPlaySong(song, i)}
            />
          ))}
        </ol>
      )}
    </section>
  );
}

/**
 * One song in the expand panel: tap the row to play it, or open the "…" menu for
 * the Spotify-style handful — add to queue, like/unlike, add to a playlist.
 */
export function PanelSongRow({
  song,
  index,
  active,
  playing,
  onPlay,
}: {
  song: PanelSong;
  index: number;
  active: boolean;
  playing: boolean;
  onPlay: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const appendTracks = usePlayer((s) => s.appendTracks);
  const toggleLikeSong = usePlayer((s) => s.toggleLikeSong);
  const set = usePlayer((s) => s.set);
  const liked = usePlayer((s) => (song.id ? (s.songs[song.id]?.l ?? 0) > 0 : false));
  const art = song.art || (song.id ? `https://i.ytimg.com/vi/${song.id}/mqdefault.jpg` : null);

  const track = {
    id: song.id,
    title: song.title,
    ...(song.artist ? { artist: song.artist } : {}),
    ...(song.art ? { art: song.art } : {}),
  };
  const close = () => setMenuOpen(false);

  // A user scroll closes the menu — otherwise it floats away from its row as
  // the list moves. Listen for the GESTURE (wheel/touch), not the `scroll`
  // event: opening a menu near the bottom auto-scrolls it into view, and a
  // plain `scroll` listener would fire on that and close the menu the instant
  // it opened — which is exactly why the last row's menu would not open.
  useEffect(() => {
    if (!menuOpen) return;
    const close = () => setMenuOpen(false);
    window.addEventListener('wheel', close, true);
    window.addEventListener('touchmove', close, true);
    return () => {
      window.removeEventListener('wheel', close, true);
      window.removeEventListener('touchmove', close, true);
    };
  }, [menuOpen]);

  return (
    <li className="group relative">
      <button
        type="button"
        onClick={onPlay}
        aria-current={active ? 'true' : undefined}
        className={`flex w-full items-center gap-3 rounded-xl p-2 pr-10 text-left transition ${
          active ? 'bg-white/[0.08]' : 'hover:bg-white/[0.05]'
        }`}
      >
        <span className="grid w-6 shrink-0 place-items-center">
          {active && playing ? (
            <span className="eq flex h-[14px] items-end gap-[2px]" aria-label="Now playing">
              <span />
              <span />
              <span />
            </span>
          ) : (
            <span className={`text-[0.6875rem] tabular-nums ${active ? 'text-gold-400' : 'text-cream-600'}`}>
              {index + 1}
            </span>
          )}
        </span>
        <span className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-white/[0.05] ring-1 ring-white/10">
          {art && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={art} alt="" loading="lazy" className="h-full w-full object-cover" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[0.84375rem] ${active ? 'text-gold-400' : 'text-cream-100'}`}>
            {song.title}
          </span>
          {song.artist && (
            <span className="block truncate text-[0.6875rem] text-cream-600">{song.artist}</span>
          )}
        </span>
      </button>

      <button
        type="button"
        onClick={() => setMenuOpen((v) => !v)}
        {...labelled(`More options for ${song.title}`)}
        className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-cream-400 opacity-80 transition hover:bg-white/[0.08] hover:text-cream-100 focus-visible:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100"
      >
        <More className="text-[0.9rem]" />
      </button>

      {menuOpen && (
        <>
          {/* Click-away catcher. */}
          <button type="button" aria-hidden className="fixed inset-0 z-40 cursor-default" onClick={close} tabIndex={-1} />
          <div className="absolute right-2 top-11 z-50 w-52 overflow-hidden rounded-xl bg-ink-800 py-1 shadow-xl ring-1 ring-white/10">
            <MenuRow
              icon={<List className="text-[0.8125rem]" />}
              label="Add to queue"
              onClick={() => {
                if (song.id) appendTracks([track]);
                close();
              }}
            />
            <MenuRow
              icon={<Heart className={`text-[0.8125rem] ${liked ? 'fill-current text-gold-400' : ''}`} />}
              label={liked ? 'Remove from liked' : 'Add to liked'}
              onClick={() => {
                if (song.id) toggleLikeSong(track);
                close();
              }}
            />
            <MenuRow
              icon={<Plus className="text-[0.8125rem]" />}
              label="Add to playlist"
              onClick={() => {
                set({ addingSong: track });
                close();
              }}
            />
            <MenuRow
              icon={<Share className="text-[0.8125rem]" />}
              label="Share"
              onClick={() => {
                if (song.id || song.title) set({ shareOpen: 'song', shareSong: track });
                close();
              }}
            />
          </div>
        </>
      )}
    </li>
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

function Shelf({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 flex items-center gap-1.5 px-1 text-[0.8125rem] font-medium uppercase tracking-[0.16em] text-cream-400">
        {icon}
        {title}
      </h2>
      {/* Horizontal scroll — the row itself scrolls, the page never does. */}
      <div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {children}
      </div>
    </section>
  );
}

function SongCard({
  song,
  active,
  playing,
  onToggle,
  onRemove,
}: {
  song: SongEntry;
  active: boolean;
  playing: boolean;
  onToggle: () => void;
  /** When set (the Recently played shelf), a ✕ removes the song from history. */
  onRemove?: () => void;
}) {
  const art = song.u || `https://i.ytimg.com/vi/${song.v}/mqdefault.jpg`;
  return (
    /*
      A wrapper rather than one big button, because the card carries actions
      besides play (the 3-dot menu), and a button inside a button is not valid
      HTML and does not reliably fire.
    */
    <div className="group relative w-32 shrink-0">
    <button
      type="button"
      // The playing song toggles play/pause; any other starts from here (which
      // opens its own playlist, so the songs around it play on in sequence).
      onClick={() => (active ? onToggle() : openSong({ id: song.v, title: song.t, list: '' }))}
      aria-current={active ? 'true' : undefined}
      className="w-full text-left"
    >
      <span
        className={`relative block aspect-square w-32 overflow-hidden rounded-2xl bg-white/[0.06] ring-1 ${
          active ? 'ring-2 ring-gold-400' : 'ring-white/10'
        }`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={art}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover transition group-hover:scale-[1.03]"
        />
        {/* Pause on the playing song; a Play appears on hover for the rest. */}
        <span
          className={`absolute inset-0 grid place-items-center ${
            active ? 'bg-ink-900/45' : 'bg-ink-900/0 opacity-0 transition group-hover:bg-ink-900/35 group-hover:opacity-100'
          }`}
        >
          <span className={`grid h-9 w-9 place-items-center rounded-full ${active ? 'text-gold-400' : 'text-cream-50'}`}>
            {active && playing ? <Pause className="text-[1.1rem]" /> : <Play className="text-[1.1rem]" />}
          </span>
        </span>
      </span>
      <span className={`mt-2 block truncate text-[0.8125rem] ${active ? 'text-gold-400' : 'text-cream-100'}`}>
        {song.t}
      </span>
      {song.a && <span className="block truncate text-[0.6875rem] text-cream-600">{song.a}</span>}
    </button>

    {/*
      The full 3-dot menu (add to queue / like / add to playlist / share) —
      always there, not hover-only (a phone has no hover), so every song card has
      the same actions as a song row anywhere else. On a chip so it stays legible
      over the cover art.
    */}
    <span className="absolute right-1.5 top-1.5 grid place-items-center rounded-full bg-ink-900/70 text-cream-100 backdrop-blur-sm">
      <RowMenu track={{ id: song.v, title: song.t, ...(song.a ? { artist: song.a } : {}), ...(song.u ? { art: song.u } : {}) }} />
    </span>
    {onRemove && (
      <button
        type="button"
        onClick={onRemove}
        {...labelled(`Remove ${song.t} from history`)}
        className="absolute left-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-ink-900/70 text-cream-100 opacity-80 backdrop-blur-sm transition hover:bg-ink-900/90 hover:opacity-100 focus-visible:opacity-100"
      >
        <span className="text-[0.8125rem] leading-none">✕</span>
      </button>
    )}
    </div>
  );
}
