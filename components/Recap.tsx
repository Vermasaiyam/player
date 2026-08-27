'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePlayer } from '@/store/player';
import { readStats } from '@/lib/stats';
import { readPlayLog } from '@/lib/playLog';
import { fetchCombinedInsights } from '@/lib/sync';
import { openSong } from '@/lib/actions';
import { caps } from '@/lib/device';
import { thumbUrl } from '@/lib/format';
import {
  computeInsights,
  humanTime,
  recapReady,
  type InsightsStats,
  type PlayEvent,
  type PlayStat,
  type PlayStats,
} from '@/lib/insights';
import { Close } from '@/components/icons';

/**
 * MEHFIL Recap — a Spotify-Wrapped-style story of your listening, built from the
 * same Insights data. Bold gradient cards you TAP through (right half = next,
 * left half = previous), and each card plays its OWN top song in the background
 * so the soundtrack changes with the slide. Nothing invented.
 */
export default function Recap() {
  const open = usePlayer((s) => s.recapOpen);
  const songs = usePlayer((s) => s.songs);
  const user = usePlayer((s) => s.user);
  const set = usePlayer((s) => s.set);

  // The ACCOUNT view when signed in — every device's listening combined (see
  // lib/sync). Falls back to this browser's own until it lands, or for a guest.
  const [combined, setCombined] = useState<{ stats: InsightsStats; events: PlayEvent[] } | null>(
    null,
  );
  useEffect(() => {
    if (!open || !user) {
      setCombined(null);
      return;
    }
    let live = true;
    void fetchCombinedInsights().then((c) => {
      if (live) setCombined(c);
    });
    return () => {
      live = false;
    };
  }, [open, user]);

  const data = useMemo(
    () =>
      computeInsights(
        Object.values(songs),
        combined?.stats ?? readStats(),
        'all',
        // eslint-disable-next-line no-restricted-syntax -- a real clock is correct here
        new Date(),
        combined?.events ?? readPlayLog(),
      ),
    [songs, open, combined],
  );

  const ready = recapReady(data);

  // The cards, each paired with the ONE song that soundtracks it.
  const slides = useMemo(() => (ready ? buildSlides(data) : []), [ready, data]);

  const [index, setIndex] = useState(0);
  // Whether WE started the soundtrack, so closing only stops playback we began
  // — not the user's own music when the recap had nothing to play.
  const startedRef = useRef(false);
  const playedRef = useRef<string | null>(null);

  // Reset to the first slide each time the recap opens.
  useEffect(() => {
    if (open) {
      setIndex(0);
      playedRef.current = null;
    }
  }, [open]);

  // Play the current slide's own top song — independently, so opening the recap
  // stops whatever was playing in the background and each slide swaps the song.
  // Skips the reload when the next slide's song is the same one already playing.
  useEffect(() => {
    if (!open || !ready) return;
    const song = slides[index]?.song;
    if (!song?.videoId || song.videoId === playedRef.current) return;
    playedRef.current = song.videoId;
    startedRef.current = true;
    openSong({ id: song.videoId, title: song.title ?? '', list: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, ready, index, slides]);

  // The soundtrack ends with the recap: closing pauses the song we started so it
  // does not hijack whatever the listener had going before.
  const close = () => {
    if (startedRef.current) {
      const st = usePlayer.getState();
      try {
        st.player?.pauseVideo();
      } catch {
        /* no live player — the store state below is enough */
      }
      st.set({ playing: false, intent: 'pause' });
      startedRef.current = false;
    }
    set({ recapOpen: false });
  };

  const go = (dir: 1 | -1) => {
    const next = index + dir;
    if (next < 0) return;
    if (next >= slides.length) {
      close();
      return;
    }
    setIndex(next);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, index, slides.length]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] bg-black">
      <button
        onClick={close}
        aria-label="Close recap"
        className="absolute right-4 top-4 z-30 grid h-10 w-10 place-items-center rounded-full bg-black/40 text-white"
      >
        <Close />
      </button>

      {!ready ? (
        <div className="grid h-full place-items-center px-8 text-center">
          <div>
            <p className="font-display text-2xl font-black text-white">Your recap is warming up</p>
            <p className="mt-2 text-sm text-white/70">
              Keep listening — your recap unlocks once you have a real top five, built from
              the songs you actually play.
            </p>
          </div>
        </div>
      ) : (
        <>
          {slides[index]?.node}

          {/* Story-style tap zones: left third = previous, right two-thirds = next. */}
          <button
            type="button"
            aria-label="Previous"
            onClick={() => go(-1)}
            className="absolute inset-y-0 left-0 z-10 w-1/3"
          />
          <button
            type="button"
            aria-label="Next"
            onClick={() => go(1)}
            className="absolute inset-y-0 right-0 z-10 w-2/3"
          />

          {/* Progress bars, one per slide, the one you're on filled. */}
          <div className="absolute left-3 right-14 top-4 z-20 flex gap-1">
            {slides.map((s, i) => (
              <span
                key={i}
                className={`h-[3px] flex-1 rounded-full ${i <= index ? 'bg-white' : 'bg-white/25'}`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

type Slide = { node: React.ReactNode; song: PlayStat | null };

function buildSlides(data: ReturnType<typeof computeInsights>): Slide[] {
  const p = data.plays;
  const top = p?.topSongs ?? [];
  const topSong = top[0] ?? null;
  const slides: Slide[] = [];
  const thumb = (id?: string) => (id ? thumbUrl(id, caps().slowNetwork) : '');

  // Intro
  slides.push({
    song: topSong,
    node: (
      <Card className="from-[#FF2D55] to-[#0A0A0F]">
        <h1 className="font-display text-4xl font-black leading-none text-white">
          YOUR
          <br />
          MEHFIL RECAP
        </h1>
        <p className="mt-7 text-white/85">You listened for</p>
        <p className="font-display text-5xl font-black text-white">{humanTime(data.allTimeSeconds)}</p>
        <p className="mt-2 text-sm text-white/85">
          {data.allTimeSongs} songs · {data.uniqueArtists} artists
          {(p?.currentStreak ?? 0) > 0 ? ` · 🔥 ${p!.currentStreak}-day streak` : ''}
        </p>
        <p className="mt-auto text-sm text-white/70">Tap to continue →</p>
      </Card>
    ),
  });

  // Listener level
  const lvl = levelOf(data.allTimeSeconds);
  slides.push({
    song: topSong,
    node: (
      <Card className={lvl.grad}>
        <div className="flex flex-1 flex-col justify-center">
          <p className="text-xl font-semibold text-white/90">You&rsquo;re in the</p>
          <p className="font-display text-7xl font-black leading-none text-white">{lvl.pct}</p>
          <p className="text-xl font-semibold text-white/90">of Mehfil listeners</p>
          <p className="mt-5 inline-flex w-fit rounded-full bg-white/20 px-4 py-2 text-sm font-bold text-white">
            {lvl.tier} · {humanTime(data.allTimeSeconds)}
          </p>
        </div>
        <p className="font-display text-lg font-black tracking-widest text-white">MEHFIL</p>
      </Card>
    ),
  });

  // Top songs
  if (p && p.topSongs.length > 0) {
    slides.push({
      song: p.topSongs[0],
      node: (
        <Card className="from-[#FF3B30] to-[#7A0010]">
          <h2 className="font-display text-2xl font-black text-white">My Top Songs</h2>
          <ol className="mt-5 space-y-2">
            {p.topSongs.slice(0, 5).map((s, i) => (
              <Rank key={s.videoId} n={i + 1} img={thumb(s.videoId)} title={s.title ?? 'Unknown'}
                sub={`${s.artist ?? ''} · ${s.count} plays`} />
            ))}
          </ol>
          <p className="mt-auto font-display text-lg font-black tracking-widest text-white">MEHFIL</p>
        </Card>
      ),
    });
  }

  // Top artists
  if (p && p.topArtists.length > 0) {
    slides.push({
      song: artistSong(p) ?? topSong,
      node: (
        <Card className="from-[#00C2FF] to-[#2A00B7]">
          <h2 className="font-display text-2xl font-black text-white">My Top Artists</h2>
          <ol className="mt-5 space-y-2">
            {p.topArtists.slice(0, 5).map((a, i) => (
              <Rank key={a.artist} n={i + 1} title={a.artist}
                sub={`${a.songs} ${a.songs === 1 ? 'play' : 'plays'}`} />
            ))}
          </ol>
          <p className="mt-auto font-display text-lg font-black tracking-widest text-white">MEHFIL</p>
        </Card>
      ),
    });
  }

  // Listening habits
  if (p && p.hasData) {
    slides.push({
      song: topSong,
      node: (
        <Card className="from-[#1DB954] to-[#07321C]">
          <h2 className="font-display text-2xl font-black text-white">Your Listening</h2>
          <div className="mt-3 space-y-4">
            {p.hourly.length > 0 && <Stat big={hourLabel(p.favoriteHour)} label="is when you press play the most" />}
            {p.weekday.length > 0 && <Stat big={WEEKDAYS[p.favoriteWeekday]} label="is your top listening day" />}
            {p.discoveries > 0 && <Stat big={`${p.discoveries} new songs`} label="you discovered" />}
            {p.longestStreak > 0 && <Stat big={`${p.longestStreak}-day streak`} label="your longest run of listening" />}
          </div>
          <p className="mt-auto font-display text-lg font-black tracking-widest text-white">MEHFIL</p>
        </Card>
      ),
    });
  }

  // Finale
  slides.push({
    song: topSong,
    node: (
      <Card className="from-[#6A00F4] to-[#FFDE00]">
        {topSong && (
          <div className="grid flex-1 place-items-center text-center">
            <div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumb(topSong.videoId)} alt="" width={180} height={180}
                className="mx-auto h-44 w-44 rounded-xl object-cover" />
              <p className="mt-5 font-semibold text-black">My Top Song</p>
              <p className="font-display text-2xl font-black text-black">{topSong.title ?? 'Unknown'}</p>
              <p className="text-black">{topSong.artist ?? ''}</p>
              <p className="mt-2 text-sm text-black/70">{topSong.count} plays · now playing</p>
            </div>
          </div>
        )}
        <p className="text-center font-display text-xl font-black tracking-widest text-black">MEHFIL</p>
      </Card>
    ),
  });

  return slides;
}

/**
 * A Spotify-Wrapped-style "top X%" tier. HEURISTIC from the listener's OWN
 * all-time minutes (thresholds below), not a live cross-user ranking — the app
 * has no global data — so the sub-line grounds it in their listening.
 */
function levelOf(seconds: number): { pct: string; tier: string; grad: string } {
  const min = seconds / 60;
  if (min >= 6000) return { pct: 'Top 1%', tier: 'Legend', grad: 'from-[#FFD86B] to-[#5A3A00]' };
  if (min >= 3000) return { pct: 'Top 5%', tier: 'Superfan', grad: 'from-[#FF6FD8] to-[#3B0A6B]' };
  if (min >= 1200) return { pct: 'Top 10%', tier: 'Devoted', grad: 'from-[#19E39A] to-[#063B2E]' };
  if (min >= 300) return { pct: 'Top 25%', tier: 'Regular', grad: 'from-[#37B6FF] to-[#0A1F5A]' };
  return { pct: 'Top 50%', tier: 'Explorer', grad: 'from-[#B98CFF] to-[#1C1030]' };
}

/** The top artist's own most-played song, so the Top Artists slide plays them. */
function artistSong(p: PlayStats): PlayStat | null {
  if (p.topArtists.length === 0 || p.topSongs.length === 0) return null;
  const artist = p.topArtists[0].artist.trim();
  return p.topSongs.find((s) => (s.artist ?? '').trim() === artist) ?? p.topSongs[0];
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function hourLabel(h: number): string {
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh} ${h < 12 ? 'AM' : 'PM'}`;
}

function Card({ children, className }: { children: React.ReactNode; className: string }) {
  return (
    <section
      className={`flex h-full w-full flex-col bg-gradient-to-br px-7 pb-10 pt-16 ${className}`}
    >
      {children}
    </section>
  );
}

function Stat({ big, label }: { big: string; label: string }) {
  return (
    <div>
      <div className="font-display text-3xl font-black leading-tight text-white">{big}</div>
      <div className="text-sm text-white/85">{label}</div>
    </div>
  );
}

function Rank({ n, img, title, sub }: { n: number; img?: string; title: string; sub: string }) {
  return (
    <li className="flex items-center gap-3">
      <span className="w-8 font-display text-2xl font-black text-white">{n}</span>
      {img !== undefined && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={img} alt="" width={46} height={46} className="h-11 w-11 rounded-md bg-white/20 object-cover" />
      )}
      <div className="min-w-0">
        <div className="truncate font-extrabold text-white">{title}</div>
        <div className="truncate text-sm text-white/80">{sub}</div>
      </div>
    </li>
  );
}
