'use client';

import { useEffect, useRef } from 'react';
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
  const set = usePlayer((s) => s.set);
  const current = useRef<HTMLButtonElement>(null);

  // Keep the playing row in view whenever the pane opens or the track changes.
  useEffect(() => {
    if (open) current.current?.scrollIntoView({ block: 'center' });
  }, [open, index]);

  return (
    <Sheet
      open={open}
      onClose={() => set({ queueOpen: false })}
      title="Up next"
      subtitle={
        tracks.length
          ? `${listTitle || 'Playlist'} · ${tracks.length} tracks`
          : 'Nothing loaded yet'
      }
    >
      <ol className="space-y-0.5">
        {tracks.map((t, i) => {
          const active = i === index;
          return (
            <li key={`${t.id}-${i}`}>
              <button
                ref={active ? current : undefined}
                type="button"
                onClick={() => playAt(i)}
                aria-current={active ? 'true' : undefined}
                className={`flex w-full items-center gap-3 rounded-2xl p-2 text-left transition ${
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
                    {t.missing ? 'No match on YouTube' : (t.artist ?? '—')}
                  </span>
                </span>
              </button>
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
          YouTube&apos;s embedded player caps a list at {EMBED_TRACK_LIMIT} tracks, so that is
          everything it will hand over for this playlist.
        </p>
      )}
    </Sheet>
  );
}
