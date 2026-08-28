'use client';

import { useState } from 'react';
import { usePlayer, type OwnTrack } from '@/store/player';
import Sheet from '@/components/Sheet';
import { Check, List, Plus } from '@/components/icons';
import { ownHas, OWN_TRACK_MAX } from '@/lib/ownLists';
import { labelled } from '@/lib/labelled';
import { toast } from '@/lib/toast';

/**
 * Putting a song on a playlist of your own, from wherever you met it.
 *
 * One sheet for every entry point — the song playing, a row in the queue,
 * something in your history — because the decision is the same each time and a
 * second way of making it is a second thing to keep in step.
 *
 * Each row TOGGLES. A song already on a list shows a tick and tapping takes it
 * off again, which is the only way to remove one without a screen of its own,
 * and is what the tick already implies.
 */
export default function AddToPlaylist() {
  const song = usePlayer((s) => s.addingSong);
  const library = usePlayer((s) => s.library);
  const set = usePlayer((s) => s.set);
  const createOwnList = usePlayer((s) => s.createOwnList);
  const addToOwnList = usePlayer((s) => s.addToOwnList);
  const removeFromOwnList = usePlayer((s) => s.removeFromOwnList);

  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');

  const close = () => {
    set({ addingSong: null });
    setNaming(false);
    setName('');
  };

  // Every playlist, not only the ones you built — a link-formed list becomes
  // your own editable copy the moment you add a song to it.
  const lists = library;

  const put = (listId: string, listName: string, track: OwnTrack) => {
    const outcome = addToOwnList(listId, track);
    if (outcome === 'full') {
      toast(`“${listName}” is full — a playlist holds ${OWN_TRACK_MAX} songs.`, 'info', 4000);
      return;
    }
    toast(`Added to “${listName}”.`, 'ok', 2500);
  };

  const create = () => {
    const trimmed = name.trim();
    if (!trimmed || !song) return;
    const id = createOwnList(trimmed);
    put(id, trimmed, song);
    setNaming(false);
    setName('');
  };

  return (
    <Sheet
      open={Boolean(song)}
      onClose={close}
      title="Add to a playlist"
      subtitle={song?.title}
    >
      {!naming ? (
        <button
          type="button"
          onClick={() => setNaming(true)}
          className="flex w-full items-center gap-3 rounded-2xl p-3 text-left transition hover:bg-white/[0.05]"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[0.06] text-gold-400 ring-1 ring-white/10">
            <Plus className="text-[0.9375rem]" />
          </span>
          <span className="text-[0.84375rem] text-cream-100">New playlist</span>
        </button>
      ) : (
        <div className="flex items-center gap-2 p-2">
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') create();
              if (e.key === 'Escape') setNaming(false);
            }}
            maxLength={60}
            placeholder="Name it"
            {...labelled('Name for the new playlist')}
            className="min-w-0 flex-1 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-[0.8125rem] text-cream-100 placeholder:text-cream-600 focus:border-gold-400/40 focus:outline-none"
          />
          <button
            type="button"
            onClick={create}
            disabled={!name.trim()}
            className="pill shrink-0 !py-2 !text-[0.71875rem] disabled:opacity-40"
          >
            Create
          </button>
        </div>
      )}

      {lists.length > 0 && <div className="my-1 h-px hairline" />}

      <ul className="space-y-0.5">
        {lists.map((l) => {
          const has = song ? ownHas(l, song) : false;
          const label = l.name || l.title;
          return (
            <li key={l.list}>
              <button
                type="button"
                aria-pressed={has}
                onClick={() => {
                  if (!song) return;
                  if (has) {
                    removeFromOwnList(l.list, song);
                    toast(`Removed from “${label}”.`, 'info', 2500);
                  } else {
                    put(l.list, label, song);
                  }
                }}
                className="flex w-full items-center gap-3 rounded-2xl p-3 text-left transition hover:bg-white/[0.05]"
              >
                <span
                  className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ring-1 transition ${
                    has
                      ? 'bg-gold-400/15 text-gold-400 ring-gold-400/40'
                      : 'bg-white/[0.06] text-cream-400 ring-white/10'
                  }`}
                >
                  {has ? <Check className="text-[0.9375rem]" /> : <List className="text-[0.9375rem]" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-[0.84375rem] ${has ? 'text-gold-400' : 'text-cream-100'}`}>
                    {label}
                  </span>
                  <span className="block text-[0.6875rem] text-cream-600">
                    {has ? 'Added — tap to take it off' : `${l.count} ${l.count === 1 ? 'song' : 'songs'}`}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {!lists.length && !naming && (
        <p className="px-3 pb-2 pt-3 text-[0.75rem] leading-relaxed text-cream-600">
          You have not made a playlist yet. Make one and this song goes straight into it.
        </p>
      )}
    </Sheet>
  );
}
