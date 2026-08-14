'use client';

import { useEffect, useRef, useState } from 'react';
import { usePlayer } from '@/store/player';
import { caps } from '@/lib/device';
import { thumbUrl } from '@/lib/format';
import { EMBED_TRACK_LIMIT } from '@/lib/yt';
import Sheet from '@/components/Sheet';

export default function Queue() {
  const open = usePlayer((s) => s.queueOpen);
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const listTitle = usePlayer((s) => s.listTitle);
  const truncated = usePlayer((s) => s.truncated);
  const playing = usePlayer((s) => s.playing);
  const playAt = usePlayer((s) => s.playAt);
  const moveTrack = usePlayer((s) => s.moveTrack);
  const set = usePlayer((s) => s.set);
  const current = useRef<HTMLButtonElement>(null);

  // Index being dragged, and the row it is hovering over.
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);

  const drop = (to: number) => {
    if (dragging !== null && dragging !== to) moveTrack(dragging, to);
    setDragging(null);
    setOver(null);
  };

  // Keep the playing row in view whenever the pane opens or the track changes.
  useEffect(() => {
    if (open) current.current?.scrollIntoView({ block: 'center' });
  }, [open, index]);

  return (
    <Sheet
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
      <ol className="space-y-0.5">
        {tracks.map((t, i) => {
          const active = i === index;
          return (
            <li
              key={`${t.id}-${i}`}
              draggable
              onDragStart={(e) => {
                setDragging(i);
                // Firefox refuses to start a drag without data set.
                e.dataTransfer.setData('text/plain', String(i));
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                e.preventDefault(); // required, or the drop never fires
                if (over !== i) setOver(i);
              }}
              onDrop={(e) => {
                e.preventDefault();
                drop(i);
              }}
              onDragEnd={() => {
                setDragging(null);
                setOver(null);
              }}
              className={`group relative rounded-2xl transition ${
                over === i && dragging !== i ? 'ring-1 ring-gold-400/60' : ''
              } ${dragging === i ? 'opacity-40' : ''}`}
            >
              <button
                ref={active ? current : undefined}
                type="button"
                onClick={() => playAt(i)}
                aria-current={active ? 'true' : undefined}
                className={`flex w-full items-center gap-3 rounded-2xl p-2 pr-16 text-left transition ${
                  active ? 'bg-white/[0.08]' : 'hover:bg-white/[0.05]'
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
                      className={`text-[11px] tabular-nums ${active ? 'text-gold-400' : 'text-cream-600'}`}
                    >
                      {i + 1}
                    </span>
                  )}
                </span>

                {t.id ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={thumbUrl(t.id, caps().slowNetwork)}
                    alt=""
                    width={56}
                    height={38}
                    loading="lazy"
                    decoding="async"
                    className="h-[38px] w-[56px] shrink-0 rounded-lg object-cover ring-1 ring-white/10"
                  />
                ) : (
                  // Imported from Spotify and not matched to a video yet.
                  <span className="h-[38px] w-[56px] shrink-0 rounded-lg bg-white/[0.05] ring-1 ring-white/10" />
                )}

                <span className="min-w-0 flex-1">
                  <span
                    className={`block truncate text-[13.5px] leading-snug ${
                      active ? 'text-cream-50' : 'text-cream-200'
                    }`}
                  >
                    {t.title ?? t.id ?? 'Unknown track'}
                  </span>
                  <span className="mt-0.5 block truncate text-[11.5px] text-cream-600">
                    {t.missing ? 'Could not find this song' : (t.artist ?? '—')}
                  </span>
                </span>
              </button>

              {/*
                Dragging is impossible with a keyboard and awkward on a
                touchscreen, so every row also has plain move buttons. They sit
                on top of the row button rather than inside it, because a button
                cannot be nested in another button.
              */}
              <span className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100 [@media(pointer:coarse)]:opacity-100">
                <button
                  type="button"
                  onClick={() => moveTrack(i, i - 1)}
                  disabled={i === 0}
                  aria-label={`Move ${t.title ?? 'track'} up`}
                  className="icon-btn h-7 w-7 text-[13px]"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden>
                    <path d="M12 19V5M6 11l6-6 6 6" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => moveTrack(i, i + 1)}
                  disabled={i === tracks.length - 1}
                  aria-label={`Move ${t.title ?? 'track'} down`}
                  className="icon-btn h-7 w-7 text-[13px]"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden>
                    <path d="M12 5v14M6 13l6 6 6-6" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                </button>
              </span>
            </li>
          );
        })}
      </ol>

      {!tracks.length && (
        <p className="px-3 py-10 text-center text-[13px] leading-relaxed text-cream-600">
          Load a playlist and every track lands here.
        </p>
      )}

      {truncated && (
        <p className="mt-4 rounded-2xl bg-white/[0.04] px-4 py-3 text-[11.5px] leading-relaxed text-cream-400">
          Long playlists are limited to the first {EMBED_TRACK_LIMIT} songs, so this is everything
          Mehfil can show for this one.
        </p>
      )}
    </Sheet>
  );
}
