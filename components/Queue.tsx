'use client';

import { useEffect, useRef, useState } from 'react';
import { usePlayer } from '@/store/player';
import { truncationNote } from '@/lib/limits';
import { playRecommended, recommendedList } from '@/lib/actions';
import { thumbUrl } from '@/lib/format';
import { caps } from '@/lib/device';
import AddToQueue from '@/components/AddToQueue';
import Artwork from '@/components/Artwork';
import BlockedGate from '@/components/BlockedGate';
import Sheet from '@/components/Sheet';
import TasteShelf from '@/components/TasteShelf';
import { labelled } from '@/lib/labelled';
import { Pause, Play } from '@/components/icons';

export default function Queue() {
  const open = usePlayer((s) => s.queueOpen);
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const listTitle = usePlayer((s) => s.listTitle);
  const listArt = usePlayer((s) => s.listArt);
  const truncated = usePlayer((s) => s.truncated);
  const signedIn = usePlayer((s) => Boolean(s.user));
  const playing = usePlayer((s) => s.playing);
  const playAt = usePlayer((s) => s.playAt);
  const toggle = usePlayer((s) => s.toggle);
  const moveTrack = usePlayer((s) => s.moveTrack);
  const set = usePlayer((s) => s.set);
  const current = useRef<HTMLButtonElement>(null);

  // Index being dragged, and the row it is hovering over.
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const list = useRef<HTMLOListElement>(null);

  /**
   * POINTER EVENTS, NOT HTML5 DRAG-AND-DROP.
   *
   * `draggable` plus dragstart/dragover simply does not fire on a touchscreen —
   * it is a mouse-only API. On a phone the rows could not be dragged at all,
   * which is why this previously needed arrow buttons to be usable.
   *
   * Pointer events are one API for mouse, touch and pen, so the same code works
   * everywhere. The row under the finger is found by hit-testing against each
   * row's box rather than `elementFromPoint`, because the dragged row is lifted
   * and would otherwise keep hit-testing itself.
   */
  const rowUnderPointer = (clientY: number): number | null => {
    const rows = list.current?.querySelectorAll<HTMLElement>('[data-row]');
    if (!rows) return null;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i].getBoundingClientRect();
      if (clientY >= r.top && clientY <= r.bottom) return i;
    }
    return null;
  };

  const startDrag = (index: number) => (e: React.PointerEvent) => {
    // Ignore right-clicks and any secondary button.
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    setDragging(index);
    setOver(index);

    const handle = e.currentTarget as HTMLElement;
    // Capture, so the gesture keeps working even once the pointer leaves the
    // handle — which it immediately does, because the row moves out from under
    // it as the list reorders.
    handle.setPointerCapture(e.pointerId);

    const move = (ev: PointerEvent) => {
      const target = rowUnderPointer(ev.clientY);
      if (target !== null) setOver(target);
    };

    const finish = (ev: PointerEvent) => {
      handle.releasePointerCapture?.(ev.pointerId);
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', finish);
      handle.removeEventListener('pointercancel', finish);

      const target = rowUnderPointer(ev.clientY);
      setDragging((from) => {
        if (from !== null && target !== null && target !== from) moveTrack(from, target);
        return null;
      });
      setOver(null);
    };

    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', finish);
    handle.addEventListener('pointercancel', finish);
  };

  // Keep the playing row in view whenever the pane opens or the track changes.
  useEffect(() => {
    if (open) current.current?.scrollIntoView({ block: 'center', inline: 'nearest' });
  }, [open, index]);

  return (
    <Sheet
      // opens on the song playing, so it must not be reset to the top underneath that.
      managesScroll
      open={open}
      onClose={() => set({ queueOpen: false })}
      tourTarget="queue-open"
      title="Up next"
      subtitle={
        tracks.length
          ? `${listTitle || 'Playlist'} · ${tracks.length} songs · drag to reorder`
          : 'Nothing loaded yet'
      }
    >
      {tracks.length > 0 && (
        <div className="mb-2 flex items-center gap-3 px-1">
          {/* Play/pause the queue: pause when playing, resume when paused, else
              start from the current song (the 1st if nothing is active yet). */}
          <button
            type="button"
            onClick={() => toggle()}
            {...labelled(playing ? 'Pause' : 'Play')}
            className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gold-400 text-ink-900 transition hover:brightness-105"
          >
            {playing ? <Pause className="text-[1.25rem]" /> : <Play className="text-[1.25rem]" />}
          </button>
          <span className="min-w-0 flex-1 truncate text-[0.8125rem] text-cream-400">
            {playing ? 'Playing' : 'Paused'}
            {tracks[index]?.title ? ` · ${tracks[index].title}` : ''}
          </span>
        </div>
      )}

      {tracks.length > 0 && <AddToQueue />}

      <ol ref={list} className="space-y-0.5">
        {tracks.map((t, i) => {
          const active = i === index;
          return (
            <li
              key={`${t.id}-${i}`}
              data-row
              className={`group relative rounded-2xl transition ${
                over === i && dragging !== i ? 'ring-1 ring-gold-400/70' : ''
              } ${dragging === i ? 'scale-[0.98] opacity-50' : ''}`}
            >
              <BlockedGate track={t} onAllowed={() => playAt(i)}>
              <button
                ref={active ? current : undefined}
                type="button"
                onClick={() => playAt(i)}
                aria-current={active ? 'true' : undefined}
                className={`flex w-full items-center gap-3 rounded-2xl p-2 pr-12 text-left transition ${
                  active ? 'bg-gold-400/15 ring-1 ring-gold-400/45' : 'hover:bg-white/[0.05]'
                } ${t.missing ? 'opacity-45' : ''}`}
              >
                <span className="grid w-6 shrink-0 place-items-center">
                  {active && playing ? (
                    <span className="eq flex h-[14px] items-end gap-[2px]" aria-label="Now playing">
                      <span />
                      <span />
                      <span />
                    </span>
                  ) : (
                    <span
                      className={`text-[0.6875rem] tabular-nums ${active ? 'text-gold-400' : 'text-cream-600'}`}
                    >
                      {i + 1}
                    </span>
                  )}
                </span>

                <Artwork
                  track={t}
                  listArt={listArt}
                  width={56}
                  height={38}
                  className="h-[38px] w-[56px] shrink-0 rounded-lg object-cover ring-1 ring-white/10"
                  fallback={
                    <span className="h-[38px] w-[56px] shrink-0 rounded-lg bg-white/[0.05] ring-1 ring-white/10" />
                  }
                />

                {/*
                  A row still being matched shows the SHAPE of what is coming —
                  two sweeping bars — instead of a raw video id and a dash,
                  which read as the song's actual name and artist.
                */}
                <span className="min-w-0 flex-1">
                  {t.title ? (
                    <span
                      className={`block truncate text-[0.84375rem] leading-snug ${
                        active ? 'text-cream-50' : 'text-cream-200'
                      }`}
                    >
                      {t.title}
                    </span>
                  ) : (
                    <span className="shimmer block h-[0.95rem] w-[70%] rounded-md" aria-label="Finding this song" />
                  )}
                  {t.title || t.missing ? (
                    <span className="mt-0.5 block truncate text-[0.71875rem] text-cream-600">
                      {t.missing ? 'Could not find this song' : (t.artist ?? '—')}
                    </span>
                  ) : (
                    <span className="shimmer mt-1.5 block h-[0.7rem] w-[40%] rounded-md" aria-hidden />
                  )}
                </span>
              </button>
              </BlockedGate>

              {/*
                The drag handle. `touch-none` is required: without it the browser
                claims the gesture for scrolling and the drag never starts on a
                phone.

                It stays keyboard-operable — focus it and use the arrow keys.
                Dragging is a mouse-and-touch gesture with no keyboard
                equivalent, so removing that would make reordering impossible
                for anyone using a keyboard or a screen reader.
              */}
              <button
                type="button"
                onPointerDown={startDrag(i)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    moveTrack(i, i - 1);
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    moveTrack(i, i + 1);
                  }
                }}
                {...labelled('Reorder — drag, or use the arrow keys')}
                className="icon-btn absolute right-1.5 top-1/2 h-9 w-9 -translate-y-1/2 cursor-grab touch-none text-cream-500 opacity-60 transition group-hover:opacity-100 focus-visible:opacity-100 active:cursor-grabbing [@media(pointer:coarse)]:opacity-100"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
                  <circle cx="9" cy="6" r="1.5" />
                  <circle cx="15" cy="6" r="1.5" />
                  <circle cx="9" cy="12" r="1.5" />
                  <circle cx="15" cy="12" r="1.5" />
                  <circle cx="9" cy="18" r="1.5" />
                  <circle cx="15" cy="18" r="1.5" />
                </svg>
              </button>
            </li>
          );
        })}
      </ol>

      {!tracks.length && <EmptyQueue />}

      {truncated && (
        <div className="mt-4 rounded-2xl bg-white/[0.04] px-4 py-3">
          <p className="text-[0.71875rem] leading-relaxed text-cream-400">{truncationNote(signedIn)}</p>
          {!signedIn && (
            <button
              type="button"
              onClick={() => set({ authOpen: true, queueOpen: false })}
              className="pill mt-2.5 !py-1.5 !text-[0.71875rem]"
            >
              Sign in
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
}

/**
 * With nothing loaded, "Up next" offers your On Repeat mix — the songs you play
 * the most — so there is always something one tap away instead of a dead end.
 * Falls back to a hint when there is too little listening to build one.
 */
function EmptyQueue() {
  usePlayer((s) => s.recEvents); // re-render once the cross-device log warms in
  const recs = recommendedList();
  if (recs.length < 4) {
    // Not enough play history for On Repeat yet — fill the empty queue with
    // taste/popular recommendations so it's never a dead end. The shelf hides
    // when it has nothing; the hint stays below.
    return (
      <div>
        <TasteShelf />
        <p className="px-3 py-8 text-center text-[0.8125rem] leading-relaxed text-cream-600">
          Load a playlist and every track lands here.
        </p>
      </div>
    );
  }
  const slow = caps().slowNetwork;
  return (
    <div>
      <p className="mb-2 px-1 text-[0.6875rem] font-medium uppercase tracking-[0.16em] text-cream-400">
        On Repeat · your most played
      </p>
      <ol className="space-y-0.5">
        {recs.slice(0, 30).map((r, i) => (
          <li key={`${r.id}-${i}`}>
            <button
              type="button"
              onClick={() => playRecommended(i)}
              className="flex w-full items-center gap-3 rounded-2xl p-2 text-left transition hover:bg-white/[0.05]"
            >
              <span className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-ink-600">
                {r.id && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={r.art ?? thumbUrl(r.id, slow)}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.9rem] font-semibold text-cream-50">
                  {r.title ?? 'Unknown'}
                </span>
                {r.artist && (
                  <span className="block truncate text-xs text-cream-400">{r.artist}</span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
