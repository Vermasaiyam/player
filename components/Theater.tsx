'use client';

import { usePlayer } from '@/store/player';
import { Close, Headphones, List } from '@/components/icons';
import {
  BufferingBadge,
  ProgressRow,
  TransportRow,
  VolumeControl,
} from '@/components/Transport';

/**
 * Theater-mode chrome. The embed itself is sized by <PlayerHost/> (its wrapper
 * only changes CSS, so the iframe is never re-parented and playback continues
 * through the switch); this is the layer of controls drawn over it.
 */
export default function Theater() {
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const listTitle = usePlayer((s) => s.listTitle);
  const toggleVideoMode = usePlayer((s) => s.toggleVideoMode);
  const set = usePlayer((s) => s.set);

  const track = tracks[index];

  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex flex-col justify-between p-4 sm:p-6">
      {/* top row */}
      <div className="pointer-events-auto flex items-start justify-between gap-3">
        <div className="min-w-0 max-w-[70%]">
          <p className="truncate font-display text-[19px] leading-tight text-cream-50 sm:text-[23px]">
            {track?.title ?? 'Loading…'}
          </p>
          <p className="mt-1 truncate text-[11px] uppercase tracking-[0.2em] text-cream-400">
            {track?.artist || listTitle || 'Now playing'}
            {tracks.length > 1 && ` · ${index + 1}/${tracks.length}`}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button type="button" className="pill" onClick={() => set({ queueOpen: true })}>
            <List className="text-[15px] text-gold-400" />
            <span className="hidden sm:inline">Queue</span>
          </button>
          <button type="button" className="pill" onClick={toggleVideoMode}>
            <Headphones className="text-[15px] text-gold-400" />
            <span className="hidden sm:inline">Just listen</span>
          </button>
          <button
            type="button"
            onClick={toggleVideoMode}
            aria-label="Leave theater mode"
            className="icon-btn h-9 w-9 bg-white/5 text-[17px]"
          >
            <Close />
          </button>
        </div>
      </div>

      {/* bottom controls */}
      <div className="pointer-events-auto mx-auto w-full max-w-3xl">
        <div className="glass-strong rounded-3xl px-4 py-4 shadow-lift sm:px-6">
          <ProgressRow compact />
          <div className="mt-3">
            <TransportRow size="sm" />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <VolumeControl />
            <BufferingBadge />
          </div>
        </div>
      </div>
    </div>
  );
}
