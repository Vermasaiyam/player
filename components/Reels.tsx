'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAds } from '@/components/Ads';
import { trackAd } from '@/lib/ads';
import { adLink, creativesFor, mediaCandidates, reelMediaUrl, type AdItem } from '@/lib/adsConfig';
import { useBackgroundVideoSuspended } from '@/lib/backgroundVideo';
import { usePlayer } from '@/store/player';

/**
 * THE SPOTLIGHT FEED — the website twin of the app's fourth tab.
 *
 * Every other promo format on this site meets the visitor somewhere they went
 * for something else, so all of them are small, muted and easy to ignore. This
 * one is the opposite: the visitor came HERE, so a reel gets the whole
 * viewport and may have sound — once they ask for it.
 *
 * Three rules, the same three the app's feed is built on:
 *  * **Only the reel on screen plays.** An IntersectionObserver pauses every
 *    other one, so a feed left open is never four videos playing at once.
 *  * **Instagram's audio flow.** Opening this page pauses the song; reels play
 *    with their own sound (falling back to muted if the browser refuses), and
 *    the speaker button mutes the reels only. Leaving gives the song back, but
 *    only if this page is what stopped it.
 *  * **Nothing here is hardcoded.** Reels, words, links and the feed's own
 *    name come from `config/ads`. With the format off, or empty, this page
 *    says so and the site is exactly what it was.
 */
export default function Reels() {
  const cfg = useAds();
  const items = creativesFor(cfg, 'reels');
  const [muted, setMuted] = useState(false);
  const [current, setCurrent] = useState(0);
  const scroller = useRef<HTMLElement | null>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const n = items.length;
  // ENDLESS, like Instagram: three copies of the list, with the scroll position
  // quietly moved back to the middle copy whenever it settles on an outer one,
  // so past the last reel comes the first again. One reel has nothing to wrap to.
  const copies = n > 1 ? 3 : 1;

  const playing = usePlayer((s) => s.playing);
  const toggle = usePlayer((s) => s.toggle);
  // Whether THIS page is what paused the music. Only then does it restart it:
  // a visitor who paused the song themselves would not thank us for undoing it.
  const pausedMusic = useRef(false);

  useEffect(() => setMuted(cfg.reels.startMuted), [cfg.reels.startMuted]);

  const restoreMusic = useCallback(() => {
    if (!pausedMusic.current) return;
    pausedMusic.current = false;
    toggle();
  }, [toggle]);

  // Leaving the page is the same as muting: the reel stops making a sound, so
  // the song comes back.
  useEffect(() => restoreMusic, [restoreMusic]);

  // INSTAGRAM'S FLOW: being on this page pauses the song; the speaker button
  // mutes the reels only. Leaving gives the song back (see restoreMusic).
  useEffect(() => {
    if (playing && !pausedMusic.current && items.length) {
      pausedMusic.current = true;
      toggle();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length]);

  const toggleMute = () => setMuted((m) => !m);

  const h = () => scroller.current?.clientHeight ?? 0;
  useEffect(() => {
    if (n > 1 && scroller.current) scroller.current.scrollTop = h() * n; // start on the middle copy
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n]);
  const onScroll = () => {
    if (n < 2) return;
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      const el = scroller.current;
      if (!el || !h()) return;
      const idx = Math.round(el.scrollTop / h());
      if (idx < n) el.scrollTop += h() * n;
      else if (idx >= 2 * n) el.scrollTop -= h() * n;
    }, 120);
  };

  if (!items.length) {
    return (
      <main className="flex min-h-[70vh] items-center justify-center px-6">
        <p className="text-center text-sm text-cream-400">Nothing here yet.</p>
      </main>
    );
  }

  const step = (d: number) => scroller.current?.scrollBy({ top: d * h(), behavior: 'smooth' });
  const arrow = 'hidden h-12 w-12 place-items-center rounded-full bg-white/10 text-xl text-white hover:bg-white/20 md:grid';

  return (
    <>
    <main
      ref={scroller}
      onScroll={onScroll}
      className="fixed inset-0 z-40 snap-y snap-mandatory overflow-y-scroll bg-black"
      aria-label={cfg.reels.label}
    >
      {Array.from({ length: n * copies }, (_, i) => (
        <Reel
          key={`${items[i % n].url}-${i}`}
          item={items[i % n]}
          index={i}
          slot={i % n}
          label={cfg.reels.label}
          muted={muted}
          onToggleMute={toggleMute}
          onVisible={setCurrent}
          active={current === i}
          href={adLink(cfg, items[i % n], 'reels')}
        />
      ))}
    </main>
    <div className="fixed right-6 top-1/2 z-50 flex -translate-y-1/2 flex-col gap-3">
      <button type="button" aria-label="Previous" onClick={() => step(-1)} className={arrow}>
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 15l6-6 6 6" /></svg>
      </button>
      <button type="button" aria-label="Next" onClick={() => step(1)} className={arrow}>
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 9l6 6 6-6" /></svg>
      </button>
    </div>
    </>
  );
}

function Reel({
  item, index, slot, label, muted, onToggleMute, onVisible, active, href,
}: {
  item: AdItem;
  index: number;
  /** Position in the configured list — the number analytics wants, not the
   *  position among the repeated copies. */
  slot: number;
  label: string;
  muted: boolean;
  onToggleMute: () => void;
  onVisible: (i: number) => void;
  active: boolean;
  href: string;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  /** Paused BY THE VISITOR, which is not the same as paused for being off
   *  screen — scrolling past a reel you paused must not leave the next one
   *  paused too. */
  const [held, setHeld] = useState(false);
  const justHeld = useRef(false);
  // A reel that did not load, or was asked for with no connection. Not an
  // error screen: it says what happened and a tap (or the connection coming
  // back) tries again.
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [offline, setOffline] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The primary URL, then each fallback in order — one host going dark never
  // takes the creative with it. `srcIdx` is which one is on screen now; a
  // fresh item (a new reel scrolled into view) always starts over at 0.
  const candidates = mediaCandidates(item);
  const [srcIdx, setSrcIdx] = useState(0);
  useEffect(() => setSrcIdx(0), [item]);
  const src = candidates[srcIdx] ?? '';
  const onMediaError = () => {
    if (srcIdx + 1 < candidates.length) setSrcIdx((i) => i + 1);
    else setFailed(true);
  };

  // Which reel is on screen. Half of it visible is the whole of the decision:
  // snap scrolling never leaves two at 50%.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) onVisible(index);
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [index, onVisible]);

  // Make the element agree with what the page is doing. play() rejects when
  // the browser refuses (no gesture yet, sound on) — that is a refusal, not an
  // error, so it is swallowed rather than logged as a failure.
  // An overlay with its own sound (the corner ad's fullscreen modal) suspends
  // the on-screen reel for as long as it's open — otherwise its video keeps
  // making sound underneath, in parallel with whatever the overlay is playing.
  const suspended = useBackgroundVideoSuspended((s) => s.suspended);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    v.muted = muted;
    if (active && !held && !suspended) {
      // Browsers refuse sound before a gesture; like Instagram's web feed,
      // fall back to playing muted rather than not playing.
      void v.play().catch(() => {
        v.muted = true;
        if (!muted) onToggleMute();
        void v.play().catch(() => {});
      });
    } else {
      v.pause();
      if (!active) v.currentTime = 0; // coming back starts it over
    }
  }, [active, held, muted, suspended]);

  // A reel scrolled away from is no longer paused by the visitor, and one
  // brought on screen counts as one impression.
  useEffect(() => {
    if (!active) return;
    setHeld(false);
    trackAd('promo_impression', 'reels', slot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // Weak or metered: the light version. `saveData` is the visitor asking for
  // it outright; 2g/3g is the browser measuring it.
  const lite = () => {
    const c = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    return !!c && (c.saveData === true || /(^|-)(2g|3g)$/.test(c.effectiveType ?? ''));
  };

  // Offline when this reel goes to load → say so, and load by itself on return.
  useEffect(() => {
    if (item.kind !== 'video') return;
    const sync = () => {
      const off = !navigator.onLine;
      setOffline(off);
      if (!off) setAttempt((n) => n + (failed ? 1 : 0)); // back online: try again
      if (!off) setFailed(false);
    };
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.url]);

  /** Press and hold, as on Instagram: pause and hide every word and button. */
  const [holding, setHolding] = useState(false);
  const hold = (on: boolean) => {
    setHolding(on);
    if (on) justHeld.current = true;
    const v = video.current;
    if (!v) return;
    if (on) v.pause();
    else if (!held && active) void v.play().catch(() => {});
  };

  return (
    <div
      ref={box}
      className="relative flex h-[100dvh] w-full snap-start snap-always select-none items-center justify-center overflow-hidden bg-black"
      onPointerDown={() => {
        holdTimer.current = setTimeout(() => hold(true), 350);
      }}
      onPointerUp={() => {
        if (holdTimer.current) clearTimeout(holdTimer.current);
        if (holding) hold(false);
      }}
      onPointerLeave={() => {
        if (holdTimer.current) clearTimeout(holdTimer.current);
        if (holding) hold(false);
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* On a laptop or big screen the reel is a centred phone-shaped column,
          the way Instagram shows it; on a phone it fills the screen. */}
      <div className="relative h-full w-full overflow-hidden bg-black md:my-4 md:h-[calc(100%-2rem)] md:w-auto md:rounded-2xl md:aspect-[9/16]">
      {item.kind === 'video' ? (
        <video
          ref={video}
          key={`${attempt}-${srcIdx}`}
          src={offline ? undefined : reelMediaUrl(src, true, lite())}
          onError={onMediaError}
          className="h-full w-full object-cover"
          loop
          playsInline
          muted={muted}
          preload="metadata"
          onClick={() => {
            if (justHeld.current) { justHeld.current = false; return; }
            if (failed) { setFailed(false); setSrcIdx(0); setAttempt((n) => n + 1); return; }
            setHeld((h) => !h);
          }}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={srcIdx}
          src={reelMediaUrl(src, false, lite())}
          alt=""
          onError={onMediaError}
          onClick={() => {
            if (justHeld.current) { justHeld.current = false; return; }
            if (failed) { setFailed(false); setSrcIdx(0); setAttempt((n) => n + 1); }
          }}
          className="h-full w-full object-cover"
        />
      )}

      <div className={holding ? 'hidden' : ''}>
      {/* The words need a dark floor under them whatever the picture is. */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/75" />

      {(failed || (item.kind === 'video' && offline)) && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 px-8 text-center">
          <p className="text-sm leading-snug text-white/75">
            {offline ? "You're offline. It will load when you're back." : "Couldn't load this reel. Tap to try again."}
          </p>
        </div>
      )}

      {item.kind === 'video' && held && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <svg viewBox="0 0 24 24" className="h-20 w-20 fill-white/70" aria-hidden>
            <path d="M8 5v14l11-7z" />
          </svg>
        </div>
      )}

      {/* ── what this is ─────────────────────────────────────────────── */}
      <div className="absolute left-4 right-4 top-4 flex items-center gap-2">
        <span className="truncate text-[17px] font-bold text-white">{label}</span>
        {/* An ad must be tellable from content. */}
        <span className="rounded bg-black/55 px-1.5 py-0.5 text-[9px] font-bold text-white">
          Sponsored
        </span>
        <a href="/" aria-label="Close" className="ml-auto grid h-9 w-9 place-items-center rounded-full bg-black/45 text-lg leading-none text-white hover:bg-black/65">
          ×
        </a>
      </div>

      {/* ── the controls ─────────────────────────────────────────────── */}
      {item.kind === 'video' && (
      <div className="absolute bottom-28 right-3 flex flex-col gap-2.5">
        <Round
          label={muted ? 'Sound on' : 'Sound off'}
          onClick={onToggleMute}
          path={
            muted
              ? 'M16.5 12A4.5 4.5 0 0014 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63zM19 12c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.8 8.8 0 0021 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.94 8.94 0 003.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z'
              : 'M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0014 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z'
          }
        />
      </div>
      )}

      {/* ── the words ────────────────────────────────────────────────── */}
      <div className="absolute bottom-5 left-4 right-20 flex flex-col items-start">
        {item.title && (
          <p className="line-clamp-2 text-[18px] font-bold leading-tight text-white">
            {item.title}
          </p>
        )}
        {item.subtitle && (
          <p className="mt-1.5 line-clamp-3 text-[13.5px] leading-snug text-white/85">
            {item.subtitle}
          </p>
        )}
        {href && item.showCta !== false && (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => trackAd('promo_click', 'reels', slot)}
            className="mt-3 inline-block max-w-full truncate rounded-full bg-cream-200 px-5 py-2.5 text-sm font-bold text-ink-900 hover:bg-cream-50"
          >
            {item.cta || 'Learn more'}
          </a>
        )}
      </div>
      </div>
      </div>
    </div>
  );
}

function Round({
  label, onClick, path,
}: {
  label: string;
  onClick: () => void;
  path: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="grid h-11 w-11 place-items-center rounded-full bg-black/45 text-white hover:bg-black/65"
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden>
        <path d={path} />
      </svg>
    </button>
  );
}
