'use client';

import { usePlayer } from '@/store/player';
import Artwork from '@/components/Artwork';
import BlockedGate from '@/components/BlockedGate';
import { List, Pause, Play } from '@/components/icons';
import { labelled } from '@/lib/labelled';
import { SHOWN, windowStart } from '@/lib/nowPlayingWindow';

/**
 * The playing playlist, open, at the top of home.
 *
 * Home used to be reachable only by stopping the music, and once it was
 * reachable the playing list was still just a highlighted tile among the
 * others — you could see WHICH list was running but not what was in it without
 * leaving again. This is that list already open: what is playing, what is next,
 * and a tap to jump anywhere in it.
 *
 * Deliberately not the Queue panel's rows. Those carry drag-to-reorder and the
 * state that goes with it, and lifting them out to share here would put the
 * reordering at risk for a read-only list. This is the short, flat version.
 */


export default function NowPlayingShelf({
  /**
   * Every track, not the six-row window.
   *
   * Home is a page of shelves and a long queue would bury them, so there it
   * stays a window onto where you are. Under the player there is nothing to
   * bury and the question is a different one — "what did I just paste?" — which
   * only the whole list answers.
   *
   * ponytail: no virtualisation. A few hundred rows of lazy-loaded thumbnails
   * is fine; reach for a windowing library only if a real queue makes it slow.
   */
  full = false,
}: { full?: boolean } = {}) {
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const playing = usePlayer((s) => s.playing);
  const listTitle = usePlayer((s) => s.listTitle);
  const listArt = usePlayer((s) => s.listArt);
  const playAt = usePlayer((s) => s.playAt);
  const toggle = usePlayer((s) => s.toggle);
  const set = usePlayer((s) => s.set);

  if (!tracks.length) return null;

  // Starts at the song playing, not at track one — see windowStart.
  const from = full ? 0 : windowStart(index, tracks.length);
  const window = full ? tracks : tracks.slice(from, from + SHOWN);
  const rest = tracks.length - (from + window.length);

  return (
    <section className="mx-auto mt-10 w-full max-w-3xl px-1 text-left">
      <h2 className="mb-3 flex items-center gap-1.5 px-1 text-[0.8125rem] font-medium uppercase tracking-[0.16em] text-cream-400">
        <span className="eq flex h-[11px] items-end gap-[2px]" aria-hidden>
          <span />
          <span />
          <span />
        </span>
        {full ? 'This playlist' : 'Now playing'}
      </h2>

      <div className="rounded-3xl bg-white/[0.03] p-2 ring-1 ring-white/10">
        {/*
          No `data-nowplaying` here, unlike the full player. The bar is wanted
          for the whole of home, and under the player this list can run the
          height of the page — a mark on either would keep the bar away exactly
          where it is most useful. <NowPlaying/> carries the mark; that card
          scrolling off is the handover.
        */}
        <div className="flex items-center gap-2 px-2 pb-1 pt-1">
          <p className="min-w-0 flex-1 truncate text-[0.8125rem] text-cream-200">
            {listTitle || 'This queue'}
            <span className="text-cream-600"> · {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}</span>
          </p>
          <button
            type="button"
            onClick={toggle}
            {...labelled(playing ? 'Pause' : 'Play')}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-cream-50 text-[0.75rem] text-ink-900 transition hover:bg-white active:scale-95"
          >
            {playing ? <Pause /> : <Play />}
          </button>
        </div>

        <ol className="space-y-0.5">
          {window.map((t, i) => {
            const at = from + i;
            const active = at === index;
            return (
              <li key={`${t.id}-${at}`}>
                <BlockedGate track={t} onAllowed={() => playAt(at)}>
                <button
                  type="button"
                  onClick={() => playAt(at)}
                  aria-current={active ? 'true' : undefined}
                  className={`flex w-full items-center gap-3 rounded-2xl p-2 text-left transition ${
                    active ? 'bg-white/[0.08]' : 'hover:bg-white/[0.05]'
                  } ${t.missing ? 'opacity-45' : ''}`}
                >
                  <span className="grid w-6 shrink-0 place-items-center">
                    {active && playing ? (
                      // The same three bars the queue uses, so "this one" reads
                      // the same wherever you happen to be looking.
                      <span className="eq flex h-[14px] items-end gap-[2px]" aria-label="Now playing">
                        <span />
                        <span />
                        <span />
                      </span>
                    ) : (
                      <span className={`text-[0.6875rem] tabular-nums ${active ? 'text-gold-400' : 'text-cream-600'}`}>
                        {at + 1}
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

                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-[0.8125rem] ${active ? 'text-gold-400' : 'text-cream-100'}`}>
                      {t.title ?? t.query ?? 'Loading…'}
                    </span>
                    {t.artist && (
                      <span className="block truncate text-[0.6875rem] text-cream-600">{t.artist}</span>
                    )}
                  </span>
                </button>
                </BlockedGate>
              </li>
            );
          })}
        </ol>

        {rest > 0 && (
          <button
            type="button"
            onClick={() => set({ queueOpen: true })}
            className="mt-1 w-full rounded-2xl px-3 py-2 text-left text-[0.75rem] text-cream-400 transition hover:bg-white/[0.05] hover:text-cream-200"
          >
            <List className="mr-1.5 inline text-[0.8125rem] text-gold-400" />
            {rest} more · see the whole queue
          </button>
        )}
      </div>
    </section>
  );
}
