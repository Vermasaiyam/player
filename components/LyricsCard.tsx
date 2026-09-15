'use client';

import { useEffect, useRef, useState } from 'react';
import { usePlayer } from '@/store/player';
import { activeLine, fetchLyrics, type LyricsResult } from '@/lib/lyrics';
import { useArtAccent } from '@/lib/artColor';
import { thumbUrl } from '@/lib/format';
import { Share } from '@/components/icons';

/**
 * The lyrics under the player's controls, on the artwork's colour.
 *
 * THE WHOLE SONG, not a glimpse of it. This used to show five lines and keep
 * the rest behind a tap; the words are the reason the card exists, so they are
 * all here and the page scrolls through them. The line being sung is bright and
 * the rest sit dimmed, exactly as in the full-screen lyrics — which a tap
 * anywhere (or FULL SCREEN) opens, where a line can be clicked to jump to it.
 *
 * STILL LOOKING, and NOTHING FOUND, both say so. A song nobody has written
 * lyrics for is the commonest case there is, and showing nothing at all for it
 * read as the lyrics having failed, or as the feature being missing here.
 */
export default function LyricsCard() {
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const listArt = usePlayer((s) => s.listArt);
  const duration = usePlayer((s) => s.duration);
  const position = usePlayer((s) => s.position);
  const set = usePlayer((s) => s.set);
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const [looking, setLooking] = useState(true);
  // The lyrics scroll INSIDE the card, not down the page: a page long enough to
  // hold a whole song buries the player and moves every control below it.
  const boxRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef<HTMLParagraphElement | null>(null);

  const track = tracks[index];
  const title = track?.title;
  const cover = track?.art ?? (track?.id ? thumbUrl(track.id) : listArt) ?? null;
  const tone = useArtAccent(cover);

  useEffect(() => {
    if (!title) return;
    const controller = new AbortController();
    setLyrics(null);
    setLooking(true);
    const seconds = track?.seconds && track.seconds > 0 ? track.seconds : duration;
    void fetchLyrics(title, track?.artist ?? '', seconds, controller.signal)
      .then((r) => {
        if (controller.signal.aborted) return;
        setLyrics(r);
        setLooking(false);
      })
      .catch(() => !controller.signal.aborted && setLooking(false));
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, track?.artist]);

  const has = Boolean(lyrics?.lines.some((l) => l.text.trim()));
  const active = lyrics?.synced ? activeLine(lyrics.lines, position + 0.25) : -1;

  // Follow the song inside the panel only — scrollIntoView would take the page
  // with it, and the page is where the player is.
  useEffect(() => {
    const box = boxRef.current;
    const line = activeRef.current;
    if (!box || !line) return;
    box.scrollTo({ top: line.offsetTop - box.clientHeight * 0.35, behavior: 'smooth' });
    // `active` only — on every position tick this would scroll several times a
    // second and fight anyone reading ahead.
  }, [active]);

  if (!title) return null;

  if (looking || !has) {
    return (
      <div className="mx-auto mt-6 w-full max-w-md rounded-2xl px-4 pb-3.5 pt-3.5 text-left" style={{ background: tone }}>
        <p className="text-[0.625rem] font-bold uppercase tracking-[0.24em] text-cream-50/80">Lyrics</p>
        <p className="mt-2.5 text-[0.9375rem] font-bold leading-snug text-cream-50/90">
          {looking ? 'Looking for the lyrics…' : 'No lyrics for this song yet.'}
        </p>
        {!looking && (
          <p className="mt-1 text-[0.78125rem] leading-relaxed text-cream-50/60">
            Lyrics are written by listeners, so covers, remixes and very new songs often have none.
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => set({ lyricsOpen: true })}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && set({ lyricsOpen: true })}
      className="mx-auto mt-6 w-full max-w-md cursor-pointer rounded-2xl px-4 pb-3 pt-3.5 text-left"
      style={{ background: tone }}
    >
      <div className="flex items-center justify-between">
        <p className="text-[0.625rem] font-bold uppercase tracking-[0.24em] text-cream-50/80">Lyrics</p>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            set({ lyricsOpen: true });
          }}
          className="inline-flex items-center gap-1.5 rounded-full border border-cream-50/70 px-3 py-1 text-[0.625rem] font-bold tracking-[0.14em] text-cream-50"
        >
          FULL SCREEN
        </button>
      </div>
      <div
        ref={boxRef}
        className="relative mt-3 max-h-[min(42vh,420px)] space-y-1.5 overflow-y-auto"
      >
        {lyrics!.lines.map((l, i) => (
          <p
            key={`${l.at}-${i}`}
            ref={i === active ? activeRef : undefined}
            className={`text-[1.0625rem] font-bold leading-snug ${
              active < 0 ? 'text-cream-50/80' : i === active ? 'text-cream-50' : 'text-cream-50/55'
            }`}
          >
            {l.text.trim() ? l.text : '♪'}
          </p>
        ))}
      </div>
      <div className="mt-3 flex justify-end">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            set({ lyricsOpen: true, lyricsSelect: true });
          }}
          className="inline-flex items-center gap-1.5 rounded-full border border-cream-50/70 px-3 py-1 text-[0.625rem] font-bold tracking-[0.14em] text-cream-50"
        >
          <Share className="text-[0.75rem]" />
          SHARE
        </button>
      </div>
    </div>
  );
}
