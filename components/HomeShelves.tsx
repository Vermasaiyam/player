'use client';

import { likedSongs, recentSongs, usePlayer, type SongEntry } from '@/store/player';
import { openSaved, openSong } from '@/lib/actions';
import { Heart, Play } from '@/components/icons';

/**
 * The home shelves: your playlists, liked songs and recently played — the same
 * carousels the app opens to. Each row is hidden when empty, so a first-time
 * visitor still sees the clean landing. Tapping a playlist opens it; tapping a
 * song plays it on its own.
 */
export default function HomeShelves() {
  const library = usePlayer((s) => s.library);
  const songs = usePlayer((s) => s.songs);

  const playlists = [...library].sort(
    (a, b) =>
      Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
      (b.playedAt ?? b.savedAt ?? 0) - (a.playedAt ?? a.savedAt ?? 0),
  );
  const liked = likedSongs(songs).slice(0, 24);
  const recent = recentSongs(songs).slice(0, 24);

  if (!playlists.length && !liked.length && !recent.length) return null;

  return (
    <div className="mx-auto mt-12 w-full max-w-3xl space-y-8 px-1 text-left">
      {playlists.length > 0 && (
        <Shelf title="Your playlists">
          {playlists.map((l) => (
            <button
              key={l.list}
              type="button"
              onClick={() => openSaved(l)}
              className="group w-32 shrink-0 text-left"
            >
              <span className="relative grid aspect-square w-32 place-items-center overflow-hidden rounded-2xl bg-white/[0.06] ring-1 ring-white/10 transition group-hover:bg-white/[0.1]">
                {l.pinned && <span className="absolute right-2 top-2 text-[0.7rem] text-gold-400">★</span>}
                <Play className="text-[1.4rem] text-cream-300" />
              </span>
              <span className="mt-2 block truncate text-[0.8125rem] text-cream-100">
                {l.name || l.title}
              </span>
              <span className="block truncate text-[0.6875rem] text-cream-600">
                {l.count} {l.count === 1 ? 'track' : 'tracks'}
              </span>
            </button>
          ))}
        </Shelf>
      )}

      {liked.length > 0 && (
        <Shelf title="Liked songs" icon={<Heart className="fill-current text-[0.8125rem] text-gold-400" />}>
          {liked.map((s) => (
            <SongCard key={s.v} song={s} />
          ))}
        </Shelf>
      )}

      {recent.length > 0 && (
        <Shelf title="Recently played">
          {recent.map((s) => (
            <SongCard key={s.v} song={s} />
          ))}
        </Shelf>
      )}
    </div>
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

function SongCard({ song }: { song: SongEntry }) {
  const art = song.u || `https://i.ytimg.com/vi/${song.v}/mqdefault.jpg`;
  return (
    <button
      type="button"
      onClick={() => openSong({ id: song.v, title: song.t, list: '' })}
      className="group w-32 shrink-0 text-left"
    >
      <span className="block aspect-square w-32 overflow-hidden rounded-2xl bg-white/[0.06] ring-1 ring-white/10">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={art}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover transition group-hover:scale-[1.03]"
        />
      </span>
      <span className="mt-2 block truncate text-[0.8125rem] text-cream-100">{song.t}</span>
      {song.a && <span className="block truncate text-[0.6875rem] text-cream-600">{song.a}</span>}
    </button>
  );
}
