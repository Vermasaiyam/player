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
} from '@/lib/insights';
import { Close } from '@/components/icons';

/**
 * MEHFIL Recap — a Spotify-Wrapped-style story of your listening, built from the
 * same local Insights data. Bold gradient cards you scroll through, and it plays
 * your #1 song in the background while you look. Nothing invented.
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

  const top = data.plays?.topSongs ?? [];

  // Whether WE started the soundtrack, so closing only stops playback we began
  // — not the user's own music when the recap had nothing to play.
  const startedRef = useRef(false);

  // Play the #1 song in the background — the soundtrack. Started once, only when
  // there is a real recap to show, and keyed on the resolved data so a signed-in
  // listener plays the COMBINED #1 (once the account view lands) rather than this
  // device's. Reset on close, so reopening plays again.
  useEffect(() => {
    if (open && !startedRef.current && recapReady(data) && top[0]?.videoId) {
      openSong({ id: top[0].videoId, title: top[0].title ?? '', list: '' });
      startedRef.current = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, data]);

  // The soundtrack ends with the recap: leaving it playing hijacked whatever the
  // listener had going, so closing pauses the song we started.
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

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const thumb = (id?: string) => (id ? thumbUrl(id, caps().slowNetwork) : '');
  const p = data.plays;

  return (
    <div className="fixed inset-0 z-[60] bg-black">
      <button
        onClick={() => set({ recapOpen: false })}
        aria-label="Close recap"
        className="absolute right-4 top-4 z-10 grid h-10 w-10 place-items-center rounded-full bg-black/40 text-white"
      >
        <Close />
      </button>

      {!recapReady(data) ? (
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
        <div className="flex h-full flex-col snap-y snap-mandatory overflow-y-auto">
          {/* Intro */}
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
            <p className="mt-auto text-sm text-white/70">Scroll →</p>
          </Card>

          {/* Top songs */}
          {p && p.topSongs.length > 0 && (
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
          )}

          {/* Top artists */}
          {p && p.topArtists.length > 0 && (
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
          )}

          {/* Finale */}
          <Card className="from-[#6A00F4] to-[#FFDE00]">
            {top[0] && (
              <div className="grid flex-1 place-items-center text-center">
                <div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumb(top[0].videoId)} alt="" width={180} height={180}
                    className="mx-auto h-44 w-44 rounded-xl object-cover" />
                  <p className="mt-5 font-semibold text-black">My Top Song</p>
                  <p className="font-display text-2xl font-black text-black">{top[0].title ?? 'Unknown'}</p>
                  <p className="text-black">{top[0].artist ?? ''}</p>
                  <p className="mt-2 text-sm text-black/70">{top[0].count} plays · now playing</p>
                </div>
              </div>
            )}
            <p className="text-center font-display text-xl font-black tracking-widest text-black">MEHFIL</p>
          </Card>
        </div>
      )}
    </div>
  );
}

function Card({ children, className }: { children: React.ReactNode; className: string }) {
  return (
    <section
      className={`flex h-full w-full shrink-0 snap-center flex-col bg-gradient-to-br px-7 pb-10 pt-16 ${className}`}
    >
      {children}
    </section>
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
