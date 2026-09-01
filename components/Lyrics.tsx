'use client';

import { useEffect, useRef, useState } from 'react';
import { usePlayer } from '@/store/player';
import { activeLine, fetchLyrics, type LyricsResult } from '@/lib/lyrics';
import Sheet from '@/components/Sheet';

/**
 * Lyrics panel. Synced lyrics follow playback line by line and are clickable to
 * seek; unsynced lyrics render as plain text. Nothing is cached to disk and no
 * key is needed — LRCLIB is free and open.
 */
export default function Lyrics() {
  const open = usePlayer((s) => s.lyricsOpen);
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const duration = usePlayer((s) => s.duration);
  const position = usePlayer((s) => s.position);
  const seek = usePlayer((s) => s.seek);
  const set = usePlayer((s) => s.set);

  const [state, setState] = useState<'idle' | 'loading' | 'done'>('idle');
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement | null>(null);

  const track = tracks[index];
  const title = track?.title;

  // Only fetch once the panel is actually open — nobody pays for lyrics they
  // did not ask to read.
  useEffect(() => {
    if (!open || !title) return;
    const controller = new AbortController();
    setState('loading');
    setLyrics(null);
    // Prefer the track's OWN length (stable, arrives with its metadata) over the
    // live `duration`, which settles a beat after the track changes — LRCLIB
    // matches the right-timed recording only when given a correct length, and
    // the fetch is cached by title+artist, so the first call must carry it.
    const seconds = track?.seconds && track.seconds > 0 ? track.seconds : duration;
    void fetchLyrics(title, track?.artist ?? '', seconds, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setLyrics(result);
        setState('done');
      })
      .catch(() => setState('done'));
    return () => controller.abort();
    // Duration is deliberately excluded: it settles a beat after the track
    // changes and would trigger a second, identical fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, title, track?.artist]);

  const current = lyrics?.synced ? activeLine(lyrics.lines, position + 0.25) : -1;

  // Keep the current line centred, without fighting a user who is scrolling.
  useEffect(() => {
    if (!open || current < 0) return;
    activeRef.current?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
  }, [current, open]);

  return (
    <Sheet
      // opens on the line being sung, so it must not be reset to the top underneath that.
      managesScroll
      tourTarget="lyrics-open"
      open={open}
      onClose={() => set({ lyricsOpen: false })}
      title="Lyrics"
      subtitle={
        lyrics
          ? lyrics.synced
            ? 'Following along · tap a line to jump'
            : 'Unsynced · from LRCLIB'
          : title
            ? undefined
            : 'Nothing playing'
      }
    >
      <div ref={list} className="px-3 pb-4">
        {state === 'loading' && (
          <p className="py-10 text-center text-[0.8125rem] text-cream-600">Looking for lyrics…</p>
        )}

        {state === 'done' && !lyrics && (
          <p className="py-10 text-center text-[0.8125rem] leading-relaxed text-cream-600">
            No lyrics found for this track.
            <br />
            <span className="text-[0.71875rem]">
              LRCLIB is community-contributed, so covers and lyric videos often
              have none.
            </span>
          </p>
        )}

        {lyrics?.lines.map((line, i) => {
          const isCurrent = i === current;
          const seekable = lyrics.synced && line.at >= 0;
          return (
            <button
              key={`${line.at}-${i}`}
              ref={isCurrent ? activeRef : undefined}
              type="button"
              disabled={!seekable}
              onClick={() => seekable && seek(line.at)}
              className={`block w-full rounded-lg px-2 py-1.5 text-left text-[0.9375rem] leading-relaxed transition-colors duration-200 ${
                isCurrent
                  ? 'font-medium text-cream-50'
                  : lyrics.synced
                    ? 'text-cream-600 hover:text-cream-200'
                    : 'text-cream-200'
              } ${seekable ? 'cursor-pointer' : 'cursor-default'}`}
            >
              {line.text || '·'}
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}
