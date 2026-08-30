'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePlayer } from '@/store/player';
import { readStats } from '@/lib/stats';
import { readPlayLog } from '@/lib/playLog';
import { fetchCombinedInsights } from '@/lib/sync';
import { openSong } from '@/lib/actions';
import { caps } from '@/lib/device';
import { thumbUrl, cleanTitle } from '@/lib/format';
import {
  computeInsights,
  humanTime,
  recapReady,
  type InsightsStats,
  type PlayEvent,
  type PlayStat,
  type PlayStats,
} from '@/lib/insights';
import { Close, Share } from '@/components/icons';
import { toast } from '@/lib/toast';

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
  // Settled = the account fetch finished, with data OR with nothing. A miss and
  // an error both resolve to null, so without this a signed-in user offline (or
  // hit by a rules/quota error) was stuck on "Loading your recap…" forever.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!open || !user) {
      setCombined(null);
      setSettled(false);
      return;
    }
    let live = true;
    setSettled(false);
    void fetchCombinedInsights().then((c) => {
      if (live) {
        setCombined(c);
        setSettled(true);
      }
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

  // Signed in, the account view hasn't landed yet: hold the recap on a loading
  // card rather than building it from THIS browser's local figures — otherwise
  // the intro's "you listened for …" shows the local total and then jumps to the
  // (larger) account total the moment the fetch resolves.
  const loadingAccount = !!user && !settled;

  // The cards, each paired with the ONE song that soundtracks it.
  const slides = useMemo(
    () => (ready && !loadingAccount ? buildSlides(data) : []),
    [ready, loadingAccount, data],
  );

  const [index, setIndex] = useState(0);
  // Whether WE started the soundtrack, so closing only stops playback we began
  // — not the user's own music when the recap had nothing to play.
  const startedRef = useRef(false);
  const playedRef = useRef<string | null>(null);

  // Reset to the first slide each time the recap opens — including paused/muted,
  // which persist because the component stays mounted (it only renders null when
  // closed). Without this, pausing a story then reopening the recap landed on a
  // frozen first card with no music until you found the Play button.
  useEffect(() => {
    if (open) {
      setIndex(0);
      playedRef.current = null;
      setPaused(false);
      setMuted(false);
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

  // Hold-to-pause, like a status/story: pressing and holding freezes the story
  // (and its progress bar); releasing resumes. Also a Pause button (below).
  const [paused, setPaused] = useState(false);
  // Each card holds ~9s; the timer is pausable, so it keeps the remaining time
  // across a pause instead of restarting the full 9s on resume.
  const remainingRef = useRef(9000);
  useEffect(() => {
    remainingRef.current = 9000; // a fresh card starts its full hold
  }, [index]);

  // Auto-advance. On the last (summary) card it doesn't advance — the soundtrack
  // stops when the hold elapses, so the recap ends rather than looping a song
  // forever. Paused → no timer runs, and the cleanup banks the time already
  // spent so resuming picks up where it left off.
  useEffect(() => {
    if (!open || !ready || paused) return;
    const last = index >= slides.length - 1;
    const start = Date.now();
    const t = setTimeout(() => {
      if (last) {
        const st = usePlayer.getState();
        try {
          st.player?.pauseVideo();
        } catch {
          /* no live player */
        }
        st.set({ playing: false, intent: 'pause' });
        startedRef.current = false;
      } else {
        setIndex((i) => i + 1);
      }
    }, remainingRef.current);
    return () => {
      clearTimeout(t);
      remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - start));
    };
  }, [open, ready, index, slides.length, paused]);

  // Pausing the story pauses its soundtrack too, and resuming plays it again —
  // the way a status holds its video when you press it.
  useEffect(() => {
    if (!open || !ready) return;
    const p = usePlayer.getState().player;
    try {
      if (paused) p?.pauseVideo();
      else p?.playVideo();
    } catch {
      /* no live player */
    }
  }, [paused, open, ready]);

  // Mute toggle for the soundtrack (the YouTube player's own mute).
  const [muted, setMuted] = useState(false);
  const toggleMute = () => {
    const p = usePlayer.getState().player;
    try {
      if (muted) p?.unMute();
      else p?.mute();
    } catch {
      /* no live player yet */
    }
    setMuted((m) => !m);
  };

  // Press-and-hold to pause (like a status). A short press is a tap — prev/next
  // via the zones below — so pausing only kicks in after a brief hold, and a
  // release that FOLLOWED a hold resumes rather than advancing.
  const holdTimer = useRef<number | undefined>(undefined);
  const held = useRef(false);
  const startHold = () => {
    held.current = false;
    holdTimer.current = window.setTimeout(() => {
      held.current = true;
      setPaused(true);
    }, 180);
  };
  const endHold = (dir: 1 | -1) => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    if (held.current) {
      held.current = false;
      setPaused(false);
      return; // it was a hold-pause, not a tap — don't move
    }
    go(dir);
  };
  const cancelHold = () => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    if (held.current) {
      held.current = false;
      setPaused(false);
    }
  };

  if (!open) return null;

  return (
    // A dimmed, blurred backdrop that CENTRES a phone-shaped story frame, so on a
    // laptop/tablet the recap is the same tall phone layout (not stretched across
    // the screen) with the rest of the app dimmed behind it. Clicking the
    // backdrop (outside the frame) closes it. On a phone the frame fills the
    // screen. Everything below is positioned relative to the frame, not the page.
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 sm:p-4 sm:backdrop-blur-sm"
      onClick={close}
    >
      <div
        className="relative h-full w-full overflow-hidden bg-black sm:h-[min(100%,880px)] sm:w-[min(100%,430px)] sm:rounded-3xl sm:shadow-2xl sm:ring-1 sm:ring-white/10"
        onClick={(e) => e.stopPropagation()}
      >
      <div className="absolute right-3 top-10 z-30 flex items-center gap-1">
        {ready && !loadingAccount && (
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? 'Play' : 'Pause'}
            className="grid h-10 w-10 place-items-center rounded-full bg-black/40 text-white"
          >
            {paused ? (
              <svg viewBox="0 0 24 24" className="h-4 w-4 translate-x-[1px]" fill="currentColor" aria-hidden>
                <path d="M8 5v14l11-7z" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
                <path d="M8 5h3v14H8zM13 5h3v14h-3z" />
              </svg>
            )}
          </button>
        )}
        {ready && (
          <button
            onClick={toggleMute}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="grid h-10 w-10 place-items-center rounded-full bg-black/40 text-white text-lg"
          >
            {muted ? '🔇' : '🔊'}
          </button>
        )}
        <button
          onClick={close}
          aria-label="Close recap"
          className="grid h-10 w-10 place-items-center rounded-full bg-black/40 text-white"
        >
          <Close />
        </button>
      </div>

      {loadingAccount ? (
        <div className="grid h-full place-items-center px-8 text-center">
          <div>
            <p className="font-display text-2xl font-black text-white">Loading your recap…</p>
            <p className="mt-2 text-sm text-white/70">Adding up your listening across every device.</p>
          </div>
        </div>
      ) : !ready ? (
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

          {/* Story-style zones: left third = previous, right two-thirds = next —
              a quick tap moves, a press-and-hold pauses (released → resumes). */}
          <button
            type="button"
            aria-label="Previous"
            onPointerDown={startHold}
            onPointerUp={() => endHold(-1)}
            onPointerLeave={cancelHold}
            className="absolute inset-y-0 left-0 z-10 w-1/3"
          />
          <button
            type="button"
            aria-label="Next"
            onPointerDown={startHold}
            onPointerUp={() => endHold(1)}
            onPointerLeave={cancelHold}
            className="absolute inset-y-0 right-0 z-10 w-2/3"
          />

          {/* Segmented story progress: filled behind, the current one animating
              its fill over the ~6s hold, empty ahead. */}
          <div className="absolute left-3 right-3 top-4 z-20 flex gap-1">
            {slides.map((s, i) => (
              <span key={i} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/25">
                {i < index ? (
                  <span className="block h-full w-full bg-white" />
                ) : i === index ? (
                  <span
                    key={index}
                    className="block h-full bg-white"
                    style={{
                      animation: 'recapfill 9s linear forwards',
                      animationPlayState: paused ? 'paused' : 'running',
                    }}
                  />
                ) : null}
              </span>
            ))}
          </div>

          {/* "Share this story", bottom-centre — the same place Spotify puts it. */}
          <button
            type="button"
            onClick={() => shareStory(slides[index]?.share ?? 'My Mehfil Recap 🎶')}
            className="absolute bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-extrabold text-black transition hover:brightness-95 active:scale-95"
          >
            <Share className="text-[0.9rem]" />
            Share this story
          </button>
        </>
      )}
      </div>
    </div>
  );
}

/** Share the current story as text — the Web Share sheet, or clipboard as a fallback. */
async function shareStory(text: string): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && navigator.share) {
      await navigator.share({ text, title: 'My Mehfil Recap' });
    } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      toast('Recap copied to clipboard', 'ok');
    }
  } catch {
    /* the user dismissed the share sheet — nothing to do */
  }
}

type Slide = { node: React.ReactNode; song: PlayStat | null; share: string };

function buildSlides(data: ReturnType<typeof computeInsights>): Slide[] {
  const p = data.plays;
  const top = p?.topSongs ?? [];
  const topSong = top[0] ?? null;
  const slides: Slide[] = [];
  const thumb = (id?: string) => (id ? thumbUrl(id, caps().slowNetwork) : '');
  const nowOf = (s?: PlayStat | null) => s?.title ?? undefined;

  // Intro
  slides.push({
    song: topSong,
    share: `My Mehfil Recap 🎶 — ${humanTime(data.allTimeSeconds)} of listening, ${data.allTimeSongs} songs, ${data.uniqueArtists} artists.`,
    node: (
      <StoryCard grad="from-[#3A2352] to-[#0C0A12]" now={nowOf(topSong)}>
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
        <p className="mt-5 text-sm text-white/60">Tap to continue →</p>
      </StoryCard>
    ),
  });

  // Listener level
  const lvl = levelOf(data.allTimeSeconds);
  slides.push({
    song: topSong,
    share: `I'm in the ${lvl.pct} of Mehfil listeners — a ${lvl.tier} with ${humanTime(data.allTimeSeconds)} of listening. 🎶`,
    node: (
      <StoryCard grad={lvl.grad} now={nowOf(topSong)}>
        <p className="text-xl font-semibold text-white/90">You&rsquo;re in the</p>
        <p className="font-display text-7xl font-black leading-none text-white">{lvl.pct}</p>
        <p className="text-xl font-semibold text-white/90">of Mehfil listeners</p>
        <p className="mt-5 inline-flex w-fit rounded-full bg-white/20 px-4 py-2 text-sm font-bold text-white">
          {lvl.tier} · {humanTime(data.allTimeSeconds)}
        </p>
      </StoryCard>
    ),
  });

  // Top songs
  if (p && p.topSongs.length > 0) {
    slides.push({
      song: p.topSongs[0],
      share: `My top song on Mehfil: ${p.topSongs[0].title ?? 'Unknown'}${p.topSongs[0].artist ? ` — ${p.topSongs[0].artist}` : ''}. 🎶`,
      node: (
        <StoryCard grad="from-[#8E2438] to-[#1A0A10]" now={nowOf(p.topSongs[0])}>
          <h2 className="font-display text-2xl font-black text-white">My Top Songs</h2>
          <ol className="mt-5 space-y-2">
            {p.topSongs.slice(0, 5).map((s, i) => (
              <Rank key={s.videoId} n={i + 1} img={thumb(s.videoId)} title={s.title ?? 'Unknown'}
                sub={`${s.artist ?? ''} · ${s.count} plays`} />
            ))}
          </ol>
        </StoryCard>
      ),
    });
  }

  // Top artists
  if (p && p.topArtists.length > 0) {
    slides.push({
      song: artistSong(p) ?? topSong,
      share: `My top artist on Mehfil: ${p.topArtists[0].artist}. 🎶`,
      node: (
        <StoryCard grad="from-[#1E4E6E] to-[#0A1016]" now={nowOf(artistSong(p) ?? topSong)}>
          <h2 className="font-display text-2xl font-black text-white">My Top Artists</h2>
          <ol className="mt-5 space-y-2">
            {p.topArtists.slice(0, 5).map((a, i) => (
              // No artist photos exist, so use one of their songs' covers, in a
              // circle (Spotify shows artists as circles), with a letter fallback.
              <Rank key={a.artist} n={i + 1} title={a.artist} img={thumb(artistVideoId(p, a.artist))} circle
                sub={`${a.songs} ${a.songs === 1 ? 'play' : 'plays'}`} />
            ))}
          </ol>
        </StoryCard>
      ),
    });
  }

  // Biggest listening day — its own hero card (was crowded onto one "habits"
  // slide with everything else).
  if (p && p.longestDayMs > 0) {
    slides.push({
      song: topSong,
      share: `My biggest Mehfil day: ${dayLabel(p.longestDayMs)} — ${p.longestDayMinutes} minutes of music. 🎶`,
      node: (
        <StoryCard grad="from-[#244E7A] to-[#0A0F16]" now={nowOf(topSong)}>
          <p className="text-lg text-white/85">Your biggest day</p>
          <p className="font-display text-5xl font-black leading-none text-white">
            {dayLabel(p.longestDayMs)}
          </p>
          <p className="mt-4 text-lg text-white/85">
            {p.longestDayMinutes} minutes of music, all in one day
          </p>
        </StoryCard>
      ),
    });
  }

  // The song you spent the MOST TIME on — a picture-led card with its cover.
  const mostMin = p?.topByMinutes[0];
  if (mostMin && mostMin.seconds >= 60) {
    const mtTitle = cleanTitle(mostMin.title ?? 'One song');
    slides.push({
      song: mostMin,
      share: `The song I couldn't stop playing on Mehfil: ${mtTitle} — ${Math.round(mostMin.seconds / 60)} minutes. 🎶`,
      node: (
        <StoryCard grad="from-[#8E2438] to-[#1A0A10]" now={nowOf(mostMin)}>
          <p className="text-lg text-white/85">You couldn&rsquo;t stop playing</p>
          <div className="mt-5">
            <Cover img={thumb(mostMin.videoId)} label={mtTitle} size={168} />
          </div>
          <p className="mt-5 font-display text-2xl font-black leading-tight text-white">{mtTitle}</p>
          {mostMin.artist && <p className="mt-1 text-white/80">{mostMin.artist}</p>}
          <p className="mt-3 inline-flex w-fit rounded-full bg-white/20 px-4 py-2 text-sm font-bold text-white">
            {Math.round(mostMin.seconds / 60)} minutes · most time on one song
          </p>
        </StoryCard>
      ),
    });
  }

  // When (and how much) you listen — hours, day, and how many artists.
  if (p && p.hasData) {
    slides.push({
      song: topSong,
      share: `On Mehfil I listen most at ${p.hourly.length ? hourLabel(p.favoriteHour) : ''}${p.weekday.length ? `, usually a ${WEEKDAYS[p.favoriteWeekday]}` : ''}${data.uniqueArtists ? ` — ${data.uniqueArtists} artists explored` : ''}. 🎶`,
      node: (
        <StoryCard grad="from-[#1E5E44] to-[#0A1610]" now={nowOf(topSong)}>
          <h2 className="font-display text-2xl font-black text-white">When you listen</h2>
          <div className="mt-4 space-y-6">
            {p.hourly.length > 0 && <Stat big={hourLabel(p.favoriteHour)} label="is when you press play the most" />}
            {p.weekday.length > 0 && <Stat big={WEEKDAYS[p.favoriteWeekday]} label="is your usual listening day" />}
            {data.uniqueArtists > 0 && (
              <Stat big={`${data.uniqueArtists} artists`} label="you listened to" />
            )}
          </div>
        </StoryCard>
      ),
    });
  }

  // Your run — discoveries and the longest streak, on their own card.
  if (p && (p.discoveries > 0 || p.longestStreak > 0)) {
    slides.push({
      song: topSong,
      share: `My Mehfil run 🎶 — ${p.discoveries} new songs discovered${p.longestStreak > 0 ? `, a ${p.longestStreak}-day streak` : ''}.`,
      node: (
        <StoryCard grad="from-[#6E2A55] to-[#150A12]" now={nowOf(topSong)}>
          <h2 className="font-display text-2xl font-black text-white">Your run</h2>
          <div className="mt-4 space-y-6">
            {p.discoveries > 0 && <Stat big={`${p.discoveries} new songs`} label="you discovered" />}
            {p.longestStreak > 0 && <Stat big={`${p.longestStreak}-day streak`} label="your longest run of listening" />}
          </div>
        </StoryCard>
      ),
    });
  }

  // Summary — a Spotify-Wrapped-style card with EVERYTHING in two columns (Top
  // Artists | Top Songs) over Minutes + level. The last card, and the one most
  // worth sharing. Matches the app exactly.
  const topArtists = p?.topArtists ?? [];
  const topSongs = p?.topSongs ?? [];
  slides.push({
    song: topSong,
    share: `My Mehfil Recap 🎶 — ${humanTime(data.allTimeSeconds)}${topSong ? `, top song ${topSong.title ?? 'Unknown'}` : ''}${topArtists[0] ? `, top artist ${topArtists[0].artist}` : ''}.`,
    node: (
      <StoryCard grad="from-[#4A2A6E] to-[#140A1E]" now={nowOf(topSong)}>
        <h2 className="font-display text-2xl font-black text-white">Your Recap</h2>
        {topSongs.length > 0 && (
          // The #1 song, given a real cover — the picture most worth seeing on
          // the finale.
          <div className="mt-4 flex items-center gap-3.5">
            <Cover img={thumb(topSongs[0].videoId)} label={topSongs[0].title ?? ''} size={68} />
            <div className="min-w-0">
              <div className="text-[0.6875rem] font-bold uppercase tracking-[0.15em] text-white/70">My Top Song</div>
              <div className="mt-0.5 truncate text-lg font-black text-white">{topSongs[0].title ?? 'Unknown'}</div>
              {topSongs[0].artist && <div className="truncate text-sm text-white/80">{topSongs[0].artist}</div>}
            </div>
          </div>
        )}
        <div className="mt-5 flex gap-4">
          <RankColumn title="Top Artists" items={topArtists.slice(0, 5).map((a) => a.artist)} />
          <RankColumn title="Top Songs" items={topSongs.slice(0, 5).map((s) => s.title ?? 'Unknown')} />
        </div>
        <div className="mt-6 flex gap-4">
          <BigStat label="Minutes Listened" value={humanTime(data.allTimeSeconds)} />
          <BigStat label="Listener Level" value={`${lvl.pct} · ${lvl.tier}`} />
        </div>
      </StoryCard>
    ),
  });

  return slides;
}

function RankColumn({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="text-sm font-bold text-white/85">{title}</div>
      <ol className="mt-2 space-y-1.5">
        {items.map((it, i) => (
          <li key={i} className="flex gap-1.5 text-[0.8125rem]">
            <span className="font-black text-white">{i + 1}</span>
            <span className="truncate font-semibold text-white">{it}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function BigStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="text-xs font-semibold text-white/75">{label}</div>
      <div className="mt-0.5 line-clamp-2 font-display text-lg font-black leading-tight text-white">{value}</div>
    </div>
  );
}

/**
 * A Spotify-Wrapped-style "top X%" tier. HEURISTIC from the listener's OWN
 * all-time minutes (thresholds below), not a live cross-user ranking — the app
 * has no global data — so the sub-line grounds it in their listening. Muted, not
 * neon, matching the app.
 */
function levelOf(seconds: number): { pct: string; tier: string; grad: string } {
  const min = seconds / 60;
  if (min >= 6000) return { pct: 'Top 1%', tier: 'Legend', grad: 'from-[#6E5A1E] to-[#14100A]' };
  if (min >= 3000) return { pct: 'Top 5%', tier: 'Superfan', grad: 'from-[#6E2A55] to-[#150A12]' };
  if (min >= 1200) return { pct: 'Top 10%', tier: 'Devoted', grad: 'from-[#1E6E52] to-[#0A1410]' };
  if (min >= 300) return { pct: 'Top 25%', tier: 'Regular', grad: 'from-[#244E7A] to-[#0A0F16]' };
  return { pct: 'Top 50%', tier: 'Explorer', grad: 'from-[#463A6E] to-[#100C18]' };
}

/** The top artist's own most-played song, so the Top Artists slide plays them. */
function artistSong(p: PlayStats): PlayStat | null {
  if (p.topArtists.length === 0 || p.topSongs.length === 0) return null;
  const artist = p.topArtists[0].artist.trim();
  return p.topSongs.find((s) => (s.artist ?? '').trim() === artist) ?? p.topSongs[0];
}

/** A cover to stand in for an artist: one of their songs' video ids, or ''. */
function artistVideoId(p: PlayStats, artist: string): string | undefined {
  const a = artist.trim().toLowerCase();
  return p.topSongs.find((s) => (s.artist ?? '').trim().toLowerCase() === a && s.videoId)?.videoId;
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function hourLabel(h: number): string {
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "Sat, 23 Aug" for the biggest listening day. */
function dayLabel(ms: number): string {
  const d = new Date(ms);
  return `${WEEKDAYS[(d.getDay() + 6) % 7].slice(0, 3)}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/**
 * The card scaffold: focal content vertically CENTRED so it fills the screen
 * (not crammed at the top), on a deep muted gradient (top→bottom), with a
 * now-playing line and the MEHFIL wordmark at the foot. Extra bottom padding
 * leaves room for the floating Share pill.
 */
function StoryCard({
  grad,
  now,
  children,
}: {
  grad: string;
  now?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`flex h-full w-full flex-col bg-gradient-to-b px-7 pb-24 pt-16 ${grad}`}>
      <div className="flex flex-1 flex-col justify-center overflow-y-auto">{children}</div>
      {now && (
        <p className="mt-4 flex items-center gap-2 truncate text-xs text-white/70">
          <span aria-hidden>▶</span>
          <span className="truncate">Now playing · {now}</span>
        </p>
      )}
      <p className="mt-3 font-display text-lg font-black tracking-widest text-white">MEHFIL</p>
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

function Rank({ n, img, title, sub, circle }: { n: number; img?: string; title: string; sub: string; circle?: boolean }) {
  return (
    <li className="flex items-center gap-3">
      <span className="w-8 font-display text-2xl font-black text-white">{n}</span>
      {img !== undefined && <Cover img={img} label={title} size={44} circle={circle} />}
      <div className="min-w-0">
        <div className="truncate font-extrabold text-white">{title}</div>
        <div className="truncate text-sm text-white/80">{sub}</div>
      </div>
    </li>
  );
}

/**
 * A cover with a graceful fallback: the image if it loads, else a letter tile —
 * so an artist with no matching song (or a broken thumbnail) is never a blank
 * grey box. Circular for artists, rounded-square for songs.
 */
function Cover({ img, label, size, circle }: { img?: string; label: string; size: number; circle?: boolean }) {
  const [ok, setOk] = useState(true);
  const ch = (label.trim()[0] ?? '♪').toUpperCase();
  return (
    <div
      className={`relative shrink-0 overflow-hidden ${circle ? 'rounded-full' : 'rounded-md'}`}
      style={{ width: size, height: size }}
    >
      <div
        className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-white/25 to-white/10 font-black text-white"
        style={{ fontSize: size * 0.42 }}
      >
        {ch}
      </div>
      {img && ok && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={img} alt="" className="absolute inset-0 h-full w-full object-cover" onError={() => setOk(false)} />
      )}
    </div>
  );
}
