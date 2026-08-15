'use client';

import { useEffect, useRef } from 'react';
import { usePlayer } from '@/store/player';
import { loadList } from '@/lib/actions';
import { fetchStations } from '@/lib/firebase';
import Sheet from '@/components/Sheet';
import PlaylistInput from '@/components/PlaylistInput';
import { Play, Trash } from '@/components/icons';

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
  const open = usePlayer((s) => s.libraryOpen);
  const library = usePlayer((s) => s.library);
  const stations = usePlayer((s) => s.stations);
  const listId = usePlayer((s) => s.listId);
  const remove = usePlayer((s) => s.removeFromLibrary);
  const set = usePlayer((s) => s.set);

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
    if (!open || fetched.current) return;
    fetched.current = true;
    void fetchStations().then((rows) => rows.length && usePlayer.getState().set({ stations: rows }));
  }, [open]);

  function play(list: string) {
    set({ unlocked: true });
    loadList(list, true);
  }

  return (
    <Sheet
      tourTarget="library-open"
      open={open}
      onClose={() => set({ libraryOpen: false })}
      title="Library"
      subtitle="Saved on this device"
    >
      <div className="px-2 pb-2">
        <PlaylistInput />
      </div>

      {stations.length > 0 && (
        <Section label="Stations">
          {stations.map((station) => (
            <Row
              key={station.list}
              title={station.title}
              meta={station.subtitle ?? 'Curated'}
              active={station.list === listId}
              onPlay={() => play(station.list)}
            />
          ))}
        </Section>
      )}

      <Section label={`Your playlists${library.length ? ` · ${library.length}` : ''}`}>
        {library.length ? (
          library.map((entry) => (
            <Row
              key={entry.list}
              title={entry.title}
              meta={`${entry.count} tracks`}
              active={entry.list === listId}
              onPlay={() => play(entry.list)}
              onRemove={() => remove(entry.list)}
            />
          ))
        ) : (
          <p className="px-3 py-6 text-[12.5px] leading-relaxed text-cream-600">
            Tap the heart while something is playing to keep it here.
          </p>
        )}
      </Section>

      <Section label="Shortcuts">
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 px-3 py-1">
          {SHORTCUTS.map(([key, action]) => (
            <div key={key} className="flex items-center gap-2">
              <dt className="rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10.5px] text-cream-200">
                {key}
              </dt>
              <dd className="truncate text-[11.5px] text-cream-600">{action}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </Sheet>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-cream-600">
        {label}
      </h3>
      {children}
    </section>
  );
}

function Row({
  title,
  meta,
  active,
  onPlay,
  onRemove,
}: {
  title: string;
  meta: string;
  active: boolean;
  onPlay: () => void;
  onRemove?: () => void;
}) {
  return (
    <div
      className={`group flex items-center gap-2 rounded-2xl p-2 transition ${
        active ? 'bg-white/[0.08]' : 'hover:bg-white/[0.05]'
      }`}
    >
      <button type="button" onClick={onPlay} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <span
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[12px] ${
            active ? 'bg-gold-400 text-ink-900' : 'bg-white/[0.06] text-cream-200'
          }`}
        >
          <Play />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[13.5px] text-cream-50">{title}</span>
          <span className="mt-0.5 block truncate text-[11.5px] text-cream-600">{meta}</span>
        </span>
      </button>

      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${title}`}
          className="icon-btn h-8 w-8 shrink-0 text-[15px] opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
        >
          <Trash />
        </button>
      )}
    </div>
  );
}
