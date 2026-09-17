'use client';

import { useEffect, useMemo, useState } from 'react';
import Sheet from '@/components/Sheet';
import Artwork from '@/components/Artwork';
import { usePlayer } from '@/store/player';
import { readStats } from '@/lib/stats';
import { readPlayLog } from '@/lib/playLog';
import { fetchCombinedInsights } from '@/lib/sync';
import { songTrack } from '@/lib/ownLists';
import {
  computeInsights,
  humanTime,
  RANGES,
  RANGE_LABEL,
  recapReady,
  type InsightsRange,
  type InsightsStats,
  type PlayEvent,
  type PlayStats,
} from '@/lib/insights';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'am' : 'pm'}`;
/** "Sat, 23 Aug" for the biggest listening day. */
const dayLabel = (ms: number) => {
  const d = new Date(ms);
  return `${DAYS[(d.getDay() + 6) % 7]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
};

/**
 * MEHFIL Insights — your listening, any day. The web twin of the app's
 * InsightsScreen, sharing lib/insights so the two show the same figures.
 * Everything is read from this browser; nothing is invented (see lib/insights).
 */
export default function Insights() {
  const open = usePlayer((s) => s.insightsOpen);
  const songs = usePlayer((s) => s.songs);
  const listArt = usePlayer((s) => s.listArt);
  const user = usePlayer((s) => s.user);
  const set = usePlayer((s) => s.set);
  const [range, setRange] = useState<InsightsRange>('all');

  // Signed in: the ACCOUNT view — every device's listening summed and their play
  // logs unioned (see lib/sync fetchCombinedInsights). Until it lands, and for a
  // guest, this browser's own figures show — so the panel is never blank while
  // the account reads. Re-fetched each open; a couple of doc reads, well inside
  // the free tier.
  const [combined, setCombined] = useState<{ stats: InsightsStats; events: PlayEvent[] } | null>(
    null,
  );
  // Whether the account fetch has finished (with data OR with nothing). A miss
  // and an error both resolve to null, so `combined === null` alone can't tell
  // "still loading" from "loaded, nothing to add" — which left a signed-in user
  // who was offline (or hit a rules/quota error) stuck on the placeholder
  // forever. Once settled, fall back to this browser's own figures.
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
        range,
        // eslint-disable-next-line no-restricted-syntax -- a real clock is correct for "today"
        new Date(),
        combined?.events ?? readPlayLog(),
      ),
    [songs, range, open, combined],
  );

  // The Recap is ALWAYS all-time (Recap.tsx ignores the chip), so gate its card
  // on all-time readiness — otherwise narrowing the range to "Today" hid an
  // available Recap. Reuse `data` when the chip already is all time.
  const recapAvailable = useMemo(
    () =>
      recapReady(
        range === 'all'
          ? data
          : computeInsights(
              Object.values(songs),
              combined?.stats ?? readStats(),
              'all',
              // eslint-disable-next-line no-restricted-syntax -- all-time ignores the clock
              new Date(),
              combined?.events ?? readPlayLog(),
            ),
      ),
    [data, range, songs, combined],
  );

  const label = RANGE_LABEL[range];

  // Signed in, the account totals haven't landed yet: show a placeholder for the
  // headline rather than this browser's local number, which would otherwise flash
  // and then jump to the (larger) account total the moment the fetch resolves.
  const loadingAccount = open && !!user && !settled;

  return (
    <Sheet open={open} onClose={() => set({ insightsOpen: false })} title="Insights">
      {/* Hidden until there is a real top-five to show — a one-song "recap" reads
          as broken. Appears on its own once you have listened enough. */}
      {recapAvailable && (
        <button
          onClick={() => set({ insightsOpen: false, recapOpen: true })}
          className="mb-4 flex w-full items-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF2D55] to-[#6A00F4] px-4 py-3 text-left text-[0.9375rem] font-extrabold text-white transition hover:brightness-110"
        >
          <span aria-hidden>▶</span>
          Play your Recap
          <span aria-hidden className="ml-auto">
            →
          </span>
        </button>
      )}

      {/* Range selector */}
      <div className="no-scrollbar -mx-1 mb-5 flex gap-1.5 overflow-x-auto pb-1">
        {RANGES.map((r) => (
          <button
            key={r}
            onClick={() => setRange(r)}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              range === r ? 'bg-cream-50 text-ink-900' : 'glass text-cream-400'
            }`}
          >
            {RANGE_LABEL[r]}
          </button>
        ))}
      </div>

      {data.isEmpty ? (
        <div className="mt-16 text-center">
          <p className="font-display text-lg text-cream-50">Nothing to show yet</p>
          <p className="mt-2 text-sm text-cream-400">
            Play a few songs and your listening will gather here.
          </p>
        </div>
      ) : (
        <>
          {/* Headline */}
          <p className="text-sm text-cream-400">You have listened for</p>
          <p className="font-display text-4xl font-extrabold leading-tight text-cream-50">
            {loadingAccount ? '· · ·' : humanTime(data.allTimeSeconds)}
          </p>
          <p className="mt-0.5 text-[0.8125rem] text-cream-600">
            {loadingAccount
              ? 'Adding up every device…'
              : `${data.allTimeSongs} songs · ${data.activeDays} days with Mehfil`}
          </p>

          {/* Range overview */}
          <div className="mt-5 grid grid-cols-3 gap-2">
            {[
              [data.songsInRange, 'songs played'],
              [data.uniqueArtists, 'artists'],
              [data.likedCount, 'liked'],
            ].map(([value, l]) => (
              <div key={l} className="glass rounded-2xl px-2 py-3 text-center">
                <div className="font-display text-xl font-bold text-cream-50">{value}</div>
                <div className="text-[0.6875rem] text-cream-400">{l}</div>
                <div className="text-[0.625rem] text-cream-600">
                  {range === 'all' ? 'all time' : label.toLowerCase()}
                </div>
              </div>
            ))}
          </div>

          {data.plays?.hasData && (
            <>
              <PatternCard p={data.plays} allTimeSeconds={data.allTimeSeconds} />
              {data.plays.topSongs.length > 0 && (
                <Section title="Top songs" range={label}>
                  {data.plays.topSongs.slice(0, 10).map((s, i) => (
                    <div key={s.videoId} className="flex items-center gap-3 py-1.5">
                      <span
                        className={`w-6 text-right font-display text-base font-extrabold ${
                          i < 3 ? 'text-cream-50' : 'text-cream-600'
                        }`}
                      >
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[0.9rem] font-semibold text-cream-50">
                          {s.title ?? 'Unknown'}
                        </div>
                        {s.artist && (
                          <div className="truncate text-xs text-cream-400">{s.artist}</div>
                        )}
                      </div>
                      <span className="text-xs text-cream-400">
                        {s.count} {s.count === 1 ? 'play' : 'plays'}
                      </span>
                    </div>
                  ))}
                </Section>
              )}
              <Section title="When you listen" range={label}>
                <HoursChart hourly={data.plays.hourly} />
              </Section>
            </>
          )}

          {data.topArtists.length > 0 && (
            <Section title="Top artists" range={label}>
              {data.topArtists.slice(0, 10).map((a, i) => (
                <div key={a.artist} className="flex items-center gap-3 py-1.5">
                  <span
                    className={`w-6 text-right font-display text-base font-extrabold ${
                      i < 3 ? 'text-cream-50' : 'text-cream-600'
                    }`}
                  >
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[0.9375rem] font-semibold text-cream-50">
                    {a.artist}
                  </span>
                  <span className="text-xs text-cream-400">
                    {a.songs} {a.songs === 1 ? 'song' : 'songs'}
                  </span>
                </div>
              ))}
            </Section>
          )}

          {data.recentlyPlayed.length > 0 && (
            <Section title="Recently played" range={label}>
              {data.recentlyPlayed.slice(0, 10).map((s) => (
                <SongRow key={s.v} s={s} listArt={listArt} />
              ))}
            </Section>
          )}

          {data.mostRecentLiked.length > 0 && (
            <Section title="Recently liked" range={label}>
              {data.mostRecentLiked.slice(0, 10).map((s) => (
                <SongRow key={s.v} s={s} listArt={listArt} />
              ))}
            </Section>
          )}

          <p className="mt-6 text-[0.6875rem] leading-relaxed text-cream-600">
            Counted on this device from your listening. Top artists are ranked by how many of their
            songs you have played.
          </p>
        </>
      )}
    </Sheet>
  );
}

/**
 * `allTimeSeconds` is the MEASURED listening total — the big number at the top
 * of this sheet. Everything in this card is an ESTIMATE, worked out from the
 * gaps between plays (see insights.ts), so on a short history it can overshoot
 * the measured total and the card then contradicted the number right above it
 * ("you have listened for 22 min" over "your biggest day: 26 min"). Nothing
 * here can be longer than everything ever listened to.
 */
function PatternCard({ p, allTimeSeconds }: { p: PlayStats; allTimeSeconds: number }) {
  const capMin = Math.floor(allTimeSeconds / 60);
  const dayMin = Math.min(p.longestDayMinutes, capMin);
  const sessionMin = Math.min(p.longestSessionMin, capMin);
  const chips: [string, string][] = [
    [String(p.plays), 'plays'],
    [String(p.sessions), p.sessions === 1 ? 'session' : 'sessions'],
    ...(sessionMin > 0 ? ([[`${sessionMin}m`, 'longest']] as [string, string][]) : []),
    ...(p.discoveries > 0 ? ([[String(p.discoveries), 'new songs']] as [string, string][]) : []),
  ];
  return (
    <div className="glass mt-7 rounded-2xl p-4">
      <p className="text-[0.9rem] font-semibold text-cream-50">
        You listen most on {DAYS[p.favoriteWeekday]}s, around {hourLabel(p.favoriteHour)}.
      </p>
      {p.longestDayMs > 0 && dayMin > 0 && (
        <p className="mt-1.5 text-[0.8125rem] font-semibold text-cream-200">
          📅 Your biggest day: {dayLabel(p.longestDayMs)} · {dayMin} min of music
        </p>
      )}
      {p.topByMinutes[0] && p.topByMinutes[0].seconds >= 60 && capMin > 0 && (
        <p className="mt-1.5 truncate text-[0.8125rem] font-semibold text-cream-200">
          🎧 Most time on one song: “{p.topByMinutes[0].title ?? 'a song'}” ·{' '}
          {Math.min(Math.round(p.topByMinutes[0].seconds / 60), capMin)} min
        </p>
      )}
      {p.currentStreak > 0 && (
        <p className="mt-1.5 text-[0.8125rem] font-semibold text-gold-400">
          🔥 {p.currentStreak}-day listening streak
          {p.longestStreak > p.currentStreak ? ` · best ${p.longestStreak}` : ''}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
        {chips.map(([v, l]) => (
          <div key={l}>
            <div className="font-display text-xl font-extrabold text-cream-50">{v}</div>
            <div className="text-[0.6875rem] text-cream-400">{l}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function HoursChart({ hourly }: { hourly: number[] }) {
  const peak = Math.max(1, ...hourly);
  return (
    <div>
      <div className="flex h-20 items-end gap-[2px]">
        {hourly.map((v, h) => (
          <div
            key={h}
            className={`flex-1 rounded-sm ${v > 0 ? 'bg-cream-50' : 'bg-white/5'}`}
            style={{ height: `${Math.max(4, (v / peak) * 100)}%` }}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[0.625rem] text-cream-600">
        {['12am', '6am', '12pm', '6pm', '11pm'].map((l) => (
          <span key={l}>{l}</span>
        ))}
      </div>
    </div>
  );
}

function Section({
  title,
  range,
  children,
}: {
  title: string;
  range: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-7">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="font-display text-lg font-bold text-cream-50">{title}</h3>
        <span className="text-xs text-cream-600">{range}</span>
      </div>
      {children}
    </section>
  );
}

function SongRow({
  s,
  listArt,
}: {
  s: { v: string; t?: string; a?: string; u?: string };
  listArt: string | null;
}) {
  return (
    <div className="flex items-center gap-3 py-1.5">
      <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg">
        <Artwork
          track={songTrack({ ...s, t: s.t ?? '' }) as never}
          listArt={listArt}
          className="h-full w-full object-cover"
          width={44}
          height={44}
          fallback={<div className="h-full w-full bg-ink-600" />}
        />
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[0.9rem] font-semibold text-cream-50">{s.t}</div>
        {s.a && <div className="truncate text-xs text-cream-400">{s.a}</div>}
      </div>
    </div>
  );
}
