'use client';

import { useEffect, useState } from 'react';
import { usePlayer } from '@/store/player';
import { activeLine, fetchLyrics, type LyricsResult } from '@/lib/lyrics';
import { useArtAccent } from '@/lib/artColor';
import { thumbUrl } from '@/lib/format';
import { Share } from '@/components/icons';

/**
 * The lyrics card under the player's controls — Spotify's: the line being sung
 * and the next few, live, on the artwork's colour. Tap it to open the full
 * lyrics; SHARE opens them straight into Select Lyrics. Nothing at all when the
 * song has no lyrics, so the screen never carries an empty box.
 */
export default function LyricsCard() {
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const listArt = usePlayer((s) => s.listArt);
  const duration = usePlayer((s) => s.duration);
  const position = usePlayer((s) => s.position);
  const set = usePlayer((s) => s.set);
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);

  const track = tracks[index];
  const title = track?.title;
  const cover = track?.art ?? (track?.id ? thumbUrl(track.id) : listArt) ?? null;
  const tone = useArtAccent(cover);

  useEffect(() => {
    if (!title) return;
    const controller = new AbortController();
    setLyrics(null);
    const seconds = track?.seconds && track.seconds > 0 ? track.seconds : duration;
    void fetchLyrics(title, track?.artist ?? '', seconds, controller.signal)
      .then((r) => !controller.signal.aborted && setLyrics(r))
      .catch(() => undefined);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, track?.artist]);

  if (!lyrics || !lyrics.lines.some((l) => l.text.trim())) return null;

  // The sung line and the four after it (♪ markers skipped); the opening
  // lines before the first is sung, so the card is never blank over an intro.
  const sung = lyrics.lines.filter((l) => l.text.trim());
  const active = lyrics.synced ? activeLine(lyrics.lines, position + 0.25) : -1;
  const start = active < 0 ? 0 : Math.max(0, sung.indexOf(lyrics.lines[active]));
  const shown = sung.slice(start, start + 5);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => set({ lyricsOpen: true })}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && set({ lyricsOpen: true })}
      className="mx-auto mt-6 w-full max-w-md cursor-pointer rounded-2xl px-4 pb-3 pt-3.5 text-left"
      style={{ background: tone }}
    >
      <p className="text-[0.625rem] font-bold uppercase tracking-[0.24em] text-cream-50/80">Lyrics</p>
      <div className="mt-2.5 space-y-1">
        {shown.map((l, i) => (
          <p
            key={`${l.at}-${i}`}
            className={`line-clamp-2 text-[1.0625rem] font-bold leading-snug ${
              i === 0 && active >= 0 ? 'text-cream-50' : 'text-cream-50/70'
            }`}
          >
            {l.text}
          </p>
        ))}
      </div>
      <div className="mt-2.5 flex justify-end">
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
