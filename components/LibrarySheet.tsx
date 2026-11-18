'use client';

import { useEffect, useRef, useState } from 'react';
import { useDesktop } from '@/lib/useDesktop';
import {
  likedSongs,
  recentSongs,
  usePlayer,
  type SavedList,
  type SongEntry,
} from '@/store/player';
import { openSaved, openSong, playTasteTracks } from '@/lib/actions';
import { pushTextScale } from '@/lib/sync';
import { PLATFORM_NAME, parseSource } from '@/lib/importParse';
import { fetchStations } from '@/lib/firebase';
import Sheet from '@/components/Sheet';
import SongSearch from '@/components/SongSearch';
import { RowMenu } from '@/components/TasteShelf';
import BlockedGate from '@/components/BlockedGate';
import ReportProblem from '@/components/ReportProblem';
import Stats from '@/components/Stats';
import Connectors from '@/components/Connectors';
import ArtistRow from '@/components/ArtistRow';
import TasteShelf from '@/components/TasteShelf';
import DailyMixes from '@/components/DailyMixes';
import RecommendedPlaylists from '@/components/RecommendedPlaylists';
import { Flag, Heart, Pause, Pencil, Play, Share, Star, Trash } from '@/components/icons';
import { labelled } from '@/lib/labelled';
import { listShareUrl, performShare } from '@/lib/shareClient';
import { shareText } from '@/lib/share';
import { shareQuote } from '@/lib/quotes';
import { songArt, songTrack } from '@/lib/ownLists';

const SHORTCUTS: [string, string][] = [
  ['Space', 'Play / pause'],
  ['⌘ ← →', 'Change track'],
  ['← →', 'Seek 5s'],
  ['J · L', 'Seek 10s'],
  ['↑ ↓', 'Volume'],
  ['0–9', 'Jump to %'],
  ['S · R', 'Shuffle / repeat'],
  ['M', 'Mute'],
  ['V', 'Watch the video'],
  ['Q · B', 'Queue / library'],
  ['/', 'Paste a link'],
];

export default function LibrarySheet() {
  // The general "report a problem" sheet, opened from the bottom of this one.
  const [reporting, setReporting] = useState(false);
  const open = usePlayer((s) => s.libraryOpen);
  const library = usePlayer((s) => s.library);
  const stations = usePlayer((s) => s.stations);
  const listId = usePlayer((s) => s.listId);
  const sourceUrl = usePlayer((s) => s.sourceUrl);
  const remove = usePlayer((s) => s.removeFromLibrary);
  const rename = usePlayer((s) => s.renameList);
  const togglePin = usePlayer((s) => s.togglePin);
  const songs = usePlayer((s) => s.songs);
  const toggleLikeSong = usePlayer((s) => s.toggleLikeSong);
  const blockedSongs = usePlayer((s) => s.blockedSongs);
  const blockedArtists = usePlayer((s) => s.blockedArtists);
  const unblockSong = usePlayer((s) => s.unblockSong);
  const unblockArtist = usePlayer((s) => s.unblockArtist);
  const liked = likedSongs(songs);
  const recent = recentSongs(songs).slice(0, 50);
  const set = usePlayer((s) => s.set);
  // On a wide screen this is the left column, always open — see useDesktop.
  const desktop = useDesktop();

  /**
   * Curated stations come from Firestore — but only once this panel is opened.
   *
   * On mount it ran on EVERY page load, for everyone, whether or not they ever
   * looked in here: Firestore's transport then opens a long-polling channel and
   * keeps it alive, which was around twenty requests on the network tab before
   * a note of music had played. Most visitors paste a link and never touch the
   * library.
   *
   * `fetched` rather than `stations.length`, so an empty collection is asked for
   * once and not on every open. Absent config just means an empty list.
   */
  const fetched = useRef(false);
  useEffect(() => {
    if ((!open && !desktop) || fetched.current) return;
    fetched.current = true;
    void fetchStations().then((rows) => rows.length && usePlayer.getState().set({ stations: rows }));
  }, [open, desktop]);

  /**
   * Pinned first, then most recently played. Ordering by when something was
   * SAVED put a playlist you open every day below one you tried once.
   */
  const ordered = [...library].sort(
    (a, b) =>
      Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
      (b.playedAt ?? b.savedAt) - (a.playedAt ?? a.savedAt),
  );

  const playing = (entry: SavedList) => entry.list === (sourceUrl ?? listId);
  // Whether sound is actually coming out, and which song — so the active row
  // shows a Pause and tapping it toggles, matching the queue and home shelves.
  const isPlaying = usePlayer((s) => s.playing);
  const currentId = usePlayer((s) => s.tracks[s.index]?.id);
  const toggle = usePlayer((s) => s.toggle);

  // Playlists drop down to show their songs in place, exactly like the home
  // shelves — one open at a time, a second tap on the same row closes it. The
  // live queue feeds the open list its real songs once it has loaded.
  const tracks = usePlayer((s) => s.tracks);
  // Tapping a playlist opens its full detail screen (Spotify-style) and closes
  // the library sheet behind it.
  const openList = (l: SavedList) => set({ detailKey: l.list, libraryOpen: false });

  return (
    <Sheet
      inline={desktop}
      tourTarget="library-open"
      open={open}
      onClose={() => set({ libraryOpen: false })}
      title="Library"
      subtitle="Saved on this device"
    >
      {/*
        The one search — songs, artists, your library, and pasted links (its
        "Open this link" card) — same component as the home hero. Also here, not
        only on the front page, because the hero is replaced by the player the
        moment a playlist loads.
      */}
      <div className="px-2 pt-1 pb-2">
        <SongSearch />
      </div>

      <div className="px-1">
        <Stats narrow={desktop} />
      </div>

      {/* Artists to explore — habits first, then taste, then a genre fallback,
          so even a listener who has played nothing yet sees some artists here
          (ArtistRow hides itself only when truly empty). */}
      <div className="px-3">
        <ArtistRow />
      </div>

      {stations.length > 0 && (
        <Section label="Stations">
          {stations.map((station) => (
            <Row
              key={station.list}
              title={station.title}
              meta={station.subtitle ?? 'Curated'}
              active={station.list === (sourceUrl ?? listId)}
              isPlaying={isPlaying}
              onPlay={() => openSaved({ list: station.list, title: station.title, count: 0, savedAt: 0 })}
              onToggle={toggle}
            />
          ))}
        </Section>
      )}

      {/* Above the library rather than below: its whole purpose is to fill an
          empty library, and somebody arriving with nothing saved should not
          have to scroll past the emptiness to find it. */}
      <Section label="Bring your playlists across">
        <Connectors />
      </Section>

      <Section label={`Your playlists${library.length ? ` · ${library.length}` : ''}`}>
        {ordered.length > 0 && (
          // Share the WHOLE library in one link — whoever opens it copies every
          // playlist in one go.
          <div className="mb-1 flex justify-end px-3">
            <button
              type="button"
              onClick={() => set({ shareOpen: 'playlists' })}
              className="pill !py-1 !text-[0.6875rem]"
            >
              Share all
            </button>
          </div>
        )}
        {ordered.length ? (
          ordered.map((entry) => {
            const active = playing(entry);
            return (
            <div key={entry.list}>
              <Row
                title={entry.name || entry.title}
                meta={meta(entry)}
                active={active}
                isPlaying={isPlaying}
                pinned={entry.pinned}
                expanded={false}
                // Tapping the row opens the playlist's full detail screen.
                onExpand={() => openList(entry)}
                onPlay={() => openSaved(entry)}
                onToggle={toggle}
                onTogglePin={() => togglePin(entry.list)}
                onRename={(name) => rename(entry.list, name)}
                onRemove={() => remove(entry.list)}
                // Only a list with a source to reopen from can be shared as a link
                // — an own/Mixes list lives only in this browser, so no Share on it.
                onShare={
                  listShareUrl(entry)
                    ? () => {
                        const url = listShareUrl(entry);
                        if (!url) return;
                        void performShare(
                          shareText({
                            kind: 'playlist',
                            url,
                            listTitle: entry.name || entry.title,
                            count: entry.count,
                            quote: shareQuote(),
                          }),
                          'playlist',
                        );
                      }
                    : undefined
                }
              />
            </div>
            );
          })
        ) : (
          <p className="px-3 py-6 text-[0.78125rem] leading-relaxed text-cream-600">
            Every playlist you open is kept here, so you never have to find the same link twice.
          </p>
        )}
      </Section>

      {liked.length > 0 && (
        <Section
          label={`Liked songs · ${liked.length}`}
          action={
            <div className="flex items-center gap-3">
              {/*
                Newest like first, which is the order the list is already shown
                in — the queue matches what is on screen rather than a second,
                invisible order.
              */}
              <button
                type="button"
                onClick={() => playTasteTracks(liked.map(songTrack), 0, 'Liked songs')}
                {...labelled('Play all your liked songs')}
                className="flex items-center gap-1 text-[0.6875rem] text-cream-400 transition hover:text-cream-100"
              >
                <Play className="text-[0.75rem]" />
                Play all
              </button>
              <button
                type="button"
                onClick={() => set({ shareOpen: 'liked' })}
                {...labelled('Share your liked songs')}
                className="flex items-center gap-1 text-[0.6875rem] text-cream-400 transition hover:text-cream-100"
              >
                <Share className="text-[0.75rem]" />
                Share
              </button>
            </div>
          }
        >
          {liked.map((s) => (
            <SongRow
              key={s.v}
              song={s}
              liked
              active={s.v === currentId}
              isPlaying={isPlaying}
              onPlay={() => openSong({ ...songTrack(s), list: '' })}
              onToggle={toggle}
              onToggleLike={() => toggleLikeSong(songTrack(s))}
            />
          ))}
        </Section>
      )}

      {/*
        WHAT WILL NEVER PLAY, and the only way to change your mind about it.
        Blocking happens in the moment, from a song's "…" menu; without this a
        block made by accident is permanent and invisible, and the listener is
        left wondering why a song they like never comes up any more.

        Hidden entirely when nothing is blocked — an empty section here would
        be a permanent reminder of a feature most people never use.
      */}
      {(blockedArtists.length > 0 || blockedSongs.length > 0) && (
        <Section label={`Blocked · ${blockedArtists.length + blockedSongs.length}`}>
          <p className="px-3 pb-2 text-[0.6875rem] leading-relaxed text-cream-600">
            These never play — not in a mix, not on the radio, not when a
            playlist reaches them.
          </p>
          {blockedArtists.map((name) => (
            <BlockedRow
              key={`a:${name}`}
              title={name}
              subtitle="Everything credited to them"
              onUnblock={() => unblockArtist(name)}
            />
          ))}
          {blockedSongs.map((song) => (
            <BlockedRow
              key={`s:${song.id}`}
              title={song.title || song.id}
              subtitle={song.artist || 'This song only'}
              onUnblock={() => unblockSong(song.id)}
            />
          ))}
        </Section>
      )}

      {recent.length > 0 && (
        <Section label="Recently played">
          {recent.map((s) => (
            <SongRow
              key={s.v}
              song={s}
              liked={(s.l ?? 0) > 0}
              active={s.v === currentId}
              isPlaying={isPlaying}
              onPlay={() => openSong({ ...songTrack(s), list: '' })}
              onToggle={toggle}
              onToggleLike={() => toggleLikeSong(songTrack(s))}
            />
          ))}
        </Section>
      )}

      <Section label="Text size">
        <TextSize />
      </Section>

      {/**
        * A report that is NOT about a song. The song sheet lives behind the
        * player's "…", so until this existed the only way to tell us anything
        * was to be playing something.
        */}
      <Section label="Something wrong?">
        <button
          type="button"
          onClick={() => setReporting(true)}
          className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[0.8125rem] text-cream-100 transition hover:bg-white/[0.06]"
        >
          <Flag className="h-4 w-4 shrink-0 text-cream-400" />
          Report a problem with the site
        </button>
      </Section>
      {reporting && <ReportProblem general onClose={() => setReporting(false)} />}

      {/**
        * KEYBOARD SHORTCUTS, ONLY WHERE THERE IS A KEYBOARD.
        *
        * Eleven rows telling a phone to press Space and J·L are eleven rows of
        * nothing, and they sat above the fold of the sheet on the device with
        * the least room for them.
        *
        * Gated on the POINTER, not the width: a phone in landscape is wider
        * than a small laptop window, so any width-based guess gets both cases
        * wrong. `(hover: none) and (pointer: coarse)` is the touch test this
        * codebase already uses — see lib/device.ts and NowPlaying.tsx — and it
        * is pure CSS, so the server and the client render the same markup and
        * there is no hydration mismatch to resolve.
        *
        * A tablet with a keyboard case reads as coarse and loses the list even
        * though the keys work. There is no media query for "has a physical
        * keyboard", and that is the rarer wrong answer of the two.
        */}
      <Section label="Shortcuts" className="[@media(hover:none)and(pointer:coarse)]:hidden">
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 px-3 py-1">
          {SHORTCUTS.map(([key, action]) => (
            <div key={key} className="flex items-center gap-2">
              <dt className="rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[0.65625rem] text-cream-200">
                {key}
              </dt>
              <dd className="truncate text-[0.71875rem] text-cream-600">{action}</dd>
            </div>
          ))}
        </dl>
      </Section>
      {/* Recommendations fill the library/search sheet too — so it's never a
          dead end. The shelf hides itself when it has nothing. */}
      <div className="px-1 pb-2">
        <DailyMixes />
        <RecommendedPlaylists />
        <TasteShelf />
      </div>
    </Sheet>
  );
}

const SOURCE: Record<string, string> = { mix: 'Mix', youtube: 'Playlist', own: 'Yours' };

/**
 * Which service a saved list came from. An import is stored as the link itself,
 * so the name is read back out of it rather than kept twice — and `spotify` is
 * the old tag for one, from when Spotify was the only source there was.
 */
function sourceName(entry: SavedList): string {
  if (entry.source === 'import' || entry.source === 'spotify') {
    const source = parseSource(entry.list);
    return source ? PLATFORM_NAME[source.platform] : 'Imported';
  }
  // A fallback, not a default: an unknown source is better unnamed than wrong.
  return SOURCE[entry.source ?? 'youtube'] ?? '';
}

function meta(entry: SavedList): string {
  const bits = [entry.count ? `${entry.count} tracks` : null, sourceName(entry)];
  // Only worth saying once it means something — "played 1 time" is noise.
  if ((entry.plays ?? 0) > 1) bits.push(`played ${entry.plays} times`);
  return bits.filter(Boolean).join(' · ');
}

/**
 * Bigger text, for people who want it bigger HERE — on top of whatever their
 * browser or phone is already set to, which the app follows on its own.
 *
 * Three steps, not a slider: the difference between 104% and 108% is not worth
 * a decision, and every size in the app is a multiple of one number, so each
 * step moves the whole interface — rows, buttons, the lot — together.
 */
const TEXT_SIZES: [string, number][] = [
  ['Smaller', 0.85],
  ['Normal', 1],
  ['Large', 1.15],
  ['Larger', 1.3],
];

function TextSize() {
  const textScale = usePlayer((s) => s.textScale);
  const set = usePlayer((s) => s.set);

  return (
    <div className="px-3">
      <div className="flex flex-wrap gap-2">
        {TEXT_SIZES.map(([label, scale]) => (
          <button
            key={label}
            type="button"
            aria-pressed={textScale === scale}
            onClick={() => {
              set({ textScale: scale });
              // Follows the listener to the app / another device (no-op signed out).
              void pushTextScale(scale);
            }}
            className={`pill !py-1.5 !text-[0.71875rem] ${
              textScale === scale ? '!bg-cream-50 !text-ink-900' : ''
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-[0.6875rem] leading-relaxed text-cream-600">
        Mehfil already follows the text size your browser or phone is set to. This makes it
        larger again, only here.
      </p>
    </div>
  );
}

/** One blocked thing: what it was, and the way back. */
function BlockedRow({
  title,
  subtitle,
  onUnblock,
}: {
  title: string;
  subtitle: string;
  onUnblock: () => void;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[0.8125rem] text-cream-100">{title}</p>
        <p className="truncate text-[0.6875rem] text-cream-600">{subtitle}</p>
      </div>
      <button
        type="button"
        onClick={onUnblock}
        {...labelled(`Unblock ${title}`)}
        className="shrink-0 rounded-full px-3 py-1 text-[0.6875rem] text-gold-400 transition hover:bg-white/[0.08]"
      >
        Unblock
      </button>
    </div>
  );
}

function Section({
  label,
  children,
  className = '',
  action,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
  action?: React.ReactNode;
}) {
  return (
    <section className={`mt-5 ${className}`}>
      <div className="flex items-center justify-between px-3 pb-2">
        <h3 className="text-[0.625rem] font-semibold uppercase tracking-[0.22em] text-cream-600">
          {label}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Row({
  title,
  meta,
  active,
  isPlaying,
  pinned,
  expanded,
  onExpand,
  onPlay,
  onToggle,
  onTogglePin,
  onRename,
  onRemove,
  onShare,
}: {
  title: string;
  meta: string;
  active: boolean;
  isPlaying?: boolean;
  pinned?: boolean;
  expanded?: boolean;
  onExpand?: () => void;
  onPlay: () => void;
  onToggle?: () => void;
  onTogglePin?: () => void;
  onRename?: (name: string) => void;
  onRemove?: () => void;
  onShare?: () => void;
}) {
  const [editing, setEditing] = useState(false);

  if (editing && onRename) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onRename(new FormData(e.currentTarget).get('name') as string);
          setEditing(false);
        }}
        className="flex items-center gap-2 rounded-2xl bg-white/[0.06] p-2"
      >
        <input
          name="name"
          defaultValue={title}
          autoFocus
          maxLength={80}
          {...labelled('Name for this playlist')}
          // Escape is how every rename anywhere is abandoned.
          onKeyDown={(e) => e.key === 'Escape' && setEditing(false)}
          className="min-w-0 flex-1 rounded-lg bg-transparent px-2 py-1.5 text-[0.8125rem] text-cream-50 outline-none"
        />
        <button type="submit" className="pill shrink-0 !px-3 !py-1.5 !text-[0.71875rem]">
          Save
        </button>
      </form>
    );
  }

  return (
    <div
      className={`group flex items-center gap-2 rounded-2xl p-2 transition ${
        active ? 'bg-white/[0.08]' : 'hover:bg-white/[0.05]'
      }`}
    >
      <button
        type="button"
        // A playlist row drops its songs down (onExpand); a station just plays.
        onClick={() => (onExpand ? onExpand() : active && onToggle ? onToggle() : onPlay())}
        aria-expanded={onExpand ? Boolean(expanded) : undefined}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <span
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[0.75rem] ${
            active ? 'bg-gold-400 text-ink-900' : 'bg-white/[0.06] text-cream-200'
          }`}
        >
          {active && isPlaying ? <Pause /> : <Play />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[0.84375rem] text-cream-50">{title}</span>
          <span className="mt-0.5 block truncate text-[0.71875rem] text-cream-600">{meta}</span>
        </span>
        {onExpand && (
          <span
            aria-hidden
            className={`shrink-0 text-cream-600 transition-transform ${expanded ? 'rotate-90' : ''}`}
          >
            ›
          </span>
        )}
      </button>

      {/* A pinned row keeps its star lit and at the edge. */}
      {onTogglePin && pinned && (
        <button
          type="button"
          onClick={onTogglePin}
          aria-pressed
          {...labelled(`Unpin ${title}`)}
          className="icon-btn h-8 w-8 shrink-0 text-[0.8125rem] text-gold-400"
        >
          <Star className="fill-current" />
        </button>
      )}

      {/* The rest of the actions reveal on hover (always shown on touch) and take
          NO space until they do — so nothing floats with dead space beside it. */}
      <div className="hidden shrink-0 items-center gap-1 group-hover:flex group-focus-within:flex [@media(pointer:coarse)]:flex">
        {onTogglePin && !pinned && (
          <button
            type="button"
            onClick={onTogglePin}
            aria-pressed={false}
            {...labelled(`Pin ${title} to the top`)}
            className="icon-btn h-8 w-8 text-[0.8125rem]"
          >
            <Star />
          </button>
        )}
        {onShare && (
          <button type="button" onClick={onShare} {...labelled(`Share ${title}`)} className="icon-btn h-8 w-8 text-[0.8125rem]">
            <Share />
          </button>
        )}
        {onRename && (
          <button type="button" onClick={() => setEditing(true)} {...labelled(`Rename ${title}`)} className="icon-btn h-8 w-8 text-[0.8125rem]">
            <Pencil />
          </button>
        )}
        {onRemove && (
          <button type="button" onClick={onRemove} {...labelled(`Remove ${title}`)} className="icon-btn h-8 w-8 text-[0.9375rem]">
            <Trash />
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * A single liked/recently-played song: art, title, artist, and a heart to
 * like/unlike. Tapping the row plays the song on its own.
 */
function SongRow({
  song,
  liked,
  active,
  isPlaying,
  onPlay,
  onToggle,
  onToggleLike,
}: {
  song: SongEntry;
  liked: boolean;
  active?: boolean;
  isPlaying?: boolean;
  onPlay: () => void;
  onToggle?: () => void;
  onToggleLike: () => void;
}) {
  const art = songArt(song);
  return (
    <div
      className={`group flex items-center gap-2 rounded-2xl p-2 transition ${
        active ? 'bg-white/[0.08]' : 'hover:bg-white/[0.05]'
      }`}
    >
      <BlockedGate track={songTrack(song)} onAllowed={onPlay} className="min-w-0 flex-1">
      <button
        type="button"
        onClick={() => (active && onToggle ? onToggle() : onPlay())}
        className="flex min-w-0 w-full flex-1 items-center gap-3 text-left"
      >
        <span className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-white/[0.06]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={art} alt="" loading="lazy" className="h-full w-full object-cover" />
          {active && (
            <span className="absolute inset-0 grid place-items-center bg-ink-900/45 text-gold-400">
              {isPlaying ? <Pause className="text-[0.9rem]" /> : <Play className="text-[0.9rem]" />}
            </span>
          )}
        </span>
        <span className="min-w-0">
          <span className={`block truncate text-[0.84375rem] ${active ? 'text-gold-400' : 'text-cream-50'}`}>
            {song.t}
          </span>
          {song.a && (
            <span className="mt-0.5 block truncate text-[0.71875rem] text-cream-600">{song.a}</span>
          )}
        </span>
      </button>
      </BlockedGate>
      <button
        type="button"
        onClick={onToggleLike}
        aria-pressed={liked}
        {...labelled(liked ? `Remove ${song.t} from Liked Songs` : `Add ${song.t} to Liked Songs`)}
        className={`icon-btn h-8 w-8 shrink-0 text-[0.9375rem] focus-visible:opacity-100 group-hover:opacity-100 [@media(pointer:coarse)]:opacity-100 ${
          liked ? 'text-gold-400 opacity-100' : 'opacity-0'
        }`}
      >
        <Heart className={liked ? 'fill-current' : ''} />
      </button>
      <RowMenu track={songTrack(song)} />
    </div>
  );
}
