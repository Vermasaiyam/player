'use client';

import { likedSongs, MIXES_ID, recentSongs, usePlayer, type SavedList, type SongEntry } from '@/store/player';
import { ON_REPEAT_ID, openSaved, openSong, playRecommended, recommendedList } from '@/lib/actions';
import { readSongs } from '@/lib/songIndex';
import { Heart, Pause, Play, Plus } from '@/components/icons';
import { labelled } from '@/lib/labelled';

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
  const isActiveList = (key: string) => key === listId || key === sourceUrl;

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

  if (!playlists.length && !liked.length && !recent.length && !onRepeat) return null;

  // First known video id per list, for a playlist cover. Built once from the
  // song index (localStorage), newest sighting first so we keep the earliest.
  const firstVideo = new Map<string, string>();
  for (const s of readSongs()) {
    if (s.id && s.list) firstVideo.set(s.list, s.id);
  }

  return (
    <div className="mx-auto mt-12 w-full max-w-3xl space-y-8 px-1 text-left">
      {onRepeat && (
        <Shelf title="Made for you">
          <button
            type="button"
            onClick={() => (onRepeatActive ? toggle() : playRecommended())}
            aria-current={onRepeatActive ? 'true' : undefined}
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

      {playlists.length > 0 && (
        <Shelf title="Your playlists">
          {playlists.map((l) => {
            const art = playlistArt(l, firstVideo);
            const active = isActiveList(l.list);
            return (
            <button
              key={l.list}
              type="button"
              // The running playlist toggles play/pause; any other opens.
              onClick={() => (active ? toggle() : openSaved(l))}
              aria-current={active ? 'true' : undefined}
              className="group w-32 shrink-0 text-left"
            >
              <span
                className={`relative grid aspect-square w-32 place-items-center overflow-hidden rounded-2xl bg-white/[0.06] ring-1 transition group-hover:bg-white/[0.1] ${
                  active ? 'ring-2 ring-gold-400' : 'ring-white/10'
                }`}
              >
                {art && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={art}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover transition group-hover:scale-[1.03]"
                  />
                )}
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
            <SongCard key={s.v} song={s} active={s.v === currentId} playing={playing} onToggle={toggle} />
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

function SongCard({
  song,
  active,
  playing,
  onToggle,
}: {
  song: SongEntry;
  active: boolean;
  playing: boolean;
  onToggle: () => void;
}) {
  const art = song.u || `https://i.ytimg.com/vi/${song.v}/mqdefault.jpg`;
  const set = usePlayer((s) => s.set);
  return (
    /*
      A wrapper rather than one big button, because the card now carries two
      actions — play it, and file it — and a button inside a button is not
      valid HTML and does not reliably fire.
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
      Always there, not hover-only: a phone has no hover, and a control that
      only appears to a mouse is a control half the listeners never find.
    */}
    <button
      type="button"
      onClick={() =>
        set({ addingSong: { id: song.v, title: song.t, ...(song.a ? { artist: song.a } : {}), ...(song.u ? { art: song.u } : {}) } })
      }
      {...labelled(`Add ${song.t} to a playlist`)}
      className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-ink-900/70 text-cream-100 opacity-80 backdrop-blur-sm transition hover:bg-ink-900/90 hover:opacity-100 focus-visible:opacity-100"
    >
      <Plus className="text-[0.8125rem]" />
    </button>
    </div>
  );
}
