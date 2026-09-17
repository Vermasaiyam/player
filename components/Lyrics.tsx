'use client';

import { useEffect, useRef, useState } from 'react';
import { usePlayer } from '@/store/player';
import { activeLine, fetchLyrics, type LyricsResult } from '@/lib/lyrics';
import { useArtAccent } from '@/lib/artColor';
import { renderLyricsCard } from '@/lib/shareCard';
import { copy, shareCardImage, songShareUrl } from '@/lib/shareClient';
import { thumbUrl } from '@/lib/format';
import { toast } from '@/lib/toast';
import { labelled } from '@/lib/labelled';
import { Heart, Share, Spinner } from '@/components/icons';
import Sheet from '@/components/Sheet';
import { isLikedSong } from '@/lib/ownLists';

/**
 * LYRICS, THE WAY SPOTIFY DOES THEM — painted in the artwork's own colour.
 *
 * Synced lyrics follow playback: the line being sung is white and bold, the
 * rest sit dimmed, and the panel scrolls to keep the sung line in view; a click
 * jumps there. Unsynced lyrics read as plain text. The share button turns the
 * panel into SELECT LYRICS: pick up to five lines, then SHARE sends them as a
 * card image (the cover, the song, the lines) with the song's link, or copies
 * the text where the browser cannot share files.
 */
const MAX_PICK = 5;

export default function Lyrics() {
  const open = usePlayer((s) => s.lyricsOpen);
  const selectAsked = usePlayer((s) => s.lyricsSelect);
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const listArt = usePlayer((s) => s.listArt);
  const duration = usePlayer((s) => s.duration);
  const position = usePlayer((s) => s.position);
  const seek = usePlayer((s) => s.seek);
  const set = usePlayer((s) => s.set);
  const toggleLikeSong = usePlayer((s) => s.toggleLikeSong);

  const [state, setState] = useState<'idle' | 'loading' | 'done'>('idle');
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [hintSeen, setHintSeen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const activeRef = useRef<HTMLButtonElement | null>(null);

  const track = tracks[index];
  const title = track?.title;
  const liked = usePlayer((st) => isLikedSong(st.songs, track));
  const cover = track?.art ?? (track?.id ? thumbUrl(track.id) : listArt) ?? null;
  const tone = useArtAccent(cover);

  // Only fetch once the panel is actually open — nobody pays for lyrics they
  // did not ask to read (the card on the player fetches for its own reasons).
  useEffect(() => {
    if (!open || !title) return;
    const controller = new AbortController();
    setState('loading');
    setLyrics(null);
    setPicked([]);
    const seconds = track?.seconds && track.seconds > 0 ? track.seconds : duration;
    void fetchLyrics(title, track?.artist ?? '', seconds, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setLyrics(result);
        setState('done');
      })
      .catch(() => setState('done'));
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, title, track?.artist]);

  // The card's SHARE opens straight into selecting; closing leaves select mode.
  useEffect(() => {
    if (open && selectAsked) {
      setSelecting(true);
      set({ lyricsSelect: false });
    }
    if (!open) {
      setSelecting(false);
      setPicked([]);
    }
  }, [open, selectAsked, set]);

  const synced = Boolean(lyrics?.synced);
  const current = synced && !selecting ? activeLine(lyrics!.lines, position + 0.25) : -1;

  // Keep the current line centred, without fighting a user who is scrolling.
  useEffect(() => {
    if (!open || current < 0) return;
    activeRef.current?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
  }, [current, open]);

  const togglePick = (i: number) => {
    setHintSeen(true);
    setPicked((cur) => {
      if (cur.includes(i)) return cur.filter((x) => x !== i);
      if (cur.length >= MAX_PICK) {
        toast('Five lines is the most a card can hold — tap one to unpick it.');
        return cur;
      }
      return [...cur, i];
    });
  };

  const pickedLines = () =>
    [...picked]
      .sort((a, b) => a - b)
      .map((i) => lyrics?.lines[i]?.text.trim() ?? '')
      .filter(Boolean);

  const shareText = () => {
    const who = track?.artist ? ` — ${track.artist}` : '';
    return `${pickedLines().join('\n')}\n\n${title ?? ''}${who}`;
  };

  const share = async () => {
    if (!track || sharing || !picked.length) return;
    setSharing(true);
    try {
      const card = await renderLyricsCard({
        title: title ?? 'Lyrics',
        artist: track.artist,
        cover,
        lines: pickedLines(),
      });
      const payload = { title: title ?? 'Mehfil', text: `${shareText()}\nListen on Mehfil`, url: songShareUrl(track.id) };
      if (card) await shareCardImage(card.blob, payload, 'lyrics');
      else await copy(`${payload.text}\n${payload.url}`);
    } finally {
      setSharing(false);
    }
  };

  const copyText = async () => {
    await copy(shareText());
    toast('Lyrics copied.');
  };

  const subtitle = selecting
    ? `${picked.length} / ${MAX_PICK} lines selected`
    : lyrics
      ? synced
        ? 'Following along · tap a line to jump'
        : 'Unsynced lyrics'
      : title
        ? undefined
        : 'Nothing playing';

  const hasLines = Boolean(lyrics?.lines.some((l) => l.text.trim()));

  return (
    <Sheet
      managesScroll
      tourTarget="lyrics-open"
      open={open}
      onClose={() => set({ lyricsOpen: false })}
      title={selecting ? 'Select Lyrics' : 'Lyrics'}
      subtitle={subtitle}
      tone={tone}
      headerRight={
        <div className="flex items-center gap-1">
          {/* LIKE, where the song is: reading the words is exactly when someone
              decides they love it, and the only heart was behind a close. */}
          {track?.id && (
            <button
              type="button"
              onClick={() => toggleLikeSong(track)}
              aria-pressed={liked}
              {...labelled(liked ? 'Remove from liked' : 'Add to liked')}
              className={`icon-btn h-9 w-9 text-[1rem] ${liked ? 'text-gold-400' : ''}`}
            >
              <Heart className={liked ? 'fill-current' : ''} />
            </button>
          )}
          {hasLines && (
            <button
              type="button"
              onClick={() => {
                setSelecting((v) => !v);
                setPicked([]);
              }}
              aria-pressed={selecting}
              {...labelled(selecting ? 'Stop selecting' : 'Share lyrics')}
              className={`icon-btn h-9 w-9 text-[1rem] ${selecting ? 'text-cream-50' : ''}`}
            >
              <Share />
            </button>
          )}
        </div>
      }
    >
      <div className="px-2 pb-4">
        {selecting && !hintSeen && (
          <p className="mb-3 rounded-xl bg-cream-50 px-3.5 py-2.5 text-[0.75rem] leading-snug text-ink-900">
            Tap to select up to 5 lines to share. Tap again to change your selection.
          </p>
        )}

        {state === 'loading' && (
          <p className="py-10 text-center text-[0.8125rem] text-cream-50/60">Looking for lyrics…</p>
        )}

        {/* Nothing found — including an entry that came back with only blank
            lines, which reads to a listener exactly like nothing found. */}
        {state === 'done' && !hasLines && (
          <p className="py-10 text-center text-[0.8125rem] leading-relaxed text-cream-50/60">
            No lyrics found for this song.
            <br />
            <span className="text-[0.71875rem]">Lyrics are community-contributed, so covers and remixes often have none.</span>
          </p>
        )}

        {lyrics?.lines.map((line, i) => {
          const blank = !line.text.trim();
          const isPicked = picked.includes(i);
          const lit = selecting ? isPicked : synced ? i === current : true;
          const seekable = synced && line.at >= 0 && !selecting;
          return (
            <button
              key={`${line.at}-${i}`}
              ref={!selecting && i === current ? activeRef : undefined}
              type="button"
              disabled={blank || (!seekable && !selecting)}
              aria-pressed={selecting ? isPicked : undefined}
              onClick={() => (selecting ? togglePick(i) : seekable && seek(line.at))}
              className={`block w-full rounded-lg px-2 py-1.5 text-left font-extrabold leading-tight tracking-[-0.01em] transition-colors duration-200 ${
                blank ? 'text-[1.125rem]' : 'text-[1.5rem]'
              } ${lit ? 'text-cream-50' : 'text-cream-50/55 hover:text-cream-50/80'} ${
                seekable || selecting ? 'cursor-pointer' : 'cursor-default'
              }`}
            >
              {blank ? '♪' : line.text}
            </button>
          );
        })}

        {selecting && (
          <div className="sticky bottom-0 -mx-2 mt-4 flex gap-2 px-2 pb-1 pt-3" style={{ background: tone }}>
            <button
              type="button"
              disabled={!picked.length || sharing}
              onClick={() => void share()}
              className="flex flex-1 items-center justify-center gap-2 rounded-full bg-cream-50 py-3 text-[0.8125rem] font-extrabold tracking-[0.12em] text-ink-900 transition disabled:opacity-40"
            >
              {sharing ? <Spinner /> : null}
              SHARE
            </button>
            <button
              type="button"
              disabled={!picked.length}
              onClick={() => void copyText()}
              className="rounded-full border border-cream-50/40 px-4 py-3 text-[0.75rem] font-semibold text-cream-50 transition disabled:opacity-40"
            >
              Copy
            </button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
