'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { tourMayStart } from '@/lib/firstRun';
import { usePlayer } from '@/store/player';
import { useBackgroundVideoSuspended } from '@/lib/backgroundVideo';
import { skipAudioAd } from '@/lib/actions';
import {
  adLink, creativesFor, emptyAdsConfig, hasWords, mediaCandidates, placementMatches, popupAllowed,
  type AdItem, type AdsConfig,
} from '@/lib/adsConfig';
import {
  announceDismissed, cachedAdsConfig, dismissAnnounce, markPopupShown,
  popupLastShownAt, trackAd, watchAds,
} from '@/lib/ads';

/**
 * The NirmaanAI promo surfaces on the website — the same document, the same
 * formats and the same rules as the Android app.
 *
 * Every component here renders `null` when its format is off, its page is not
 * ticked, or the config could not be read. Not an empty box, not a spacer:
 * nothing, so with the master switch off (the shipped default) the pages are
 * exactly what they were, down to the layout shift that never happens.
 */

const AdsContext = createContext<AdsConfig>(emptyAdsConfig());

export function useAds(): AdsConfig {
  return useContext(AdsContext);
}

/** Subscribes once, high in the tree, and hands the config down. */
export function AdsProvider({ children }: { children: React.ReactNode }) {
  const [cfg, setCfg] = useState<AdsConfig>(emptyAdsConfig());

  useEffect(() => {
    // The cached copy paints first so an ad does not pop in late…
    setCfg(cachedAdsConfig());
    // …then the live document takes over for as long as the page is open.
    return watchAds(setCfg);
  }, []);

  return <AdsContext.Provider value={cfg}>{children}</AdsContext.Provider>;
}

/** Opens a link the way every outbound link on this site does. */
function open(href: string): void {
  if (!href) return;
  window.open(href, '_blank', 'noopener,noreferrer');
}

/** One creative: the built-in card, an image, or a muted looping video. */
export function AdCreative({
  item, format, className = '', heightClass = 'h-[72px]', compact = false,
  showSponsored = true, showCtaInside = true, stacked = false, onActivate, withSound = false,
}: {
  item: AdItem;
  format: string;
  className?: string;
  heightClass?: string;
  compact?: boolean;
  /** Off only where the surrounding UI already says what this is — the mini
   *  player's ad row says "Advertisement" in words right beside it. */
  showSponsored?: boolean;
  /** Draw the creative's own button. Off where the frame around it already
   *  has one — the popup's full-width button — so there are not two. */
  showCtaInside?: boolean;
  /** A tall, narrow frame: the card stacks instead of running across. */
  stacked?: boolean;
  onActivate?: () => void;
  /** A video plays WITH sound (the enlarged corner reel) with a mute button;
   *  the song pauses meanwhile and returns on close. */
  withSound?: boolean;
}) {
  const cfg = useAds();
  const href = adLink(cfg, item, format as Parameters<typeof adLink>[2]);
  const ref = useRef<HTMLVideoElement | null>(null);
  const [muted, setMuted] = useState(false);
  const [ready, setReady] = useState(false);
  const [slow, setSlow] = useState(false);
  // Until the clip has frames: a plain dark frame, not the default card, which
  // flashed for a few seconds. A clip still silent after 10 s gets the card.
  // The small reel too: it used to show the card while it loaded.
  useEffect(() => {
    if (item.kind !== 'video') return;
    setSlow(false);
    const t = setTimeout(() => setSlow(true), 10000);
    return () => clearTimeout(t);
  }, [item.url, item.kind]);

  // The primary URL, then each fallback in order — one dead host falls through
  // to the next rather than sitting on a broken image/clip.
  const candidates = mediaCandidates(item);
  const [srcIdx, setSrcIdx] = useState(0);
  useEffect(() => setSrcIdx(0), [item]);
  const src = candidates[srcIdx] ?? item.url;
  const onMediaError = () => {
    if (srcIdx + 1 < candidates.length) setSrcIdx((i) => i + 1);
  };
  const playing = usePlayer((s) => s.playing);
  const toggleSong = usePlayer((s) => s.toggle);
  const pausedMusic = useRef(false);
  useEffect(() => {
    if (!withSound || item.kind !== 'video') return;
    if (playing && !pausedMusic.current) {
      pausedMusic.current = true;
      toggleSong();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [withSound]);
  useEffect(
    () => () => {
      if (pausedMusic.current) {
        pausedMusic.current = false;
        usePlayer.getState().toggle();
      }
    },
    [],
  );

  // Off-screen videos pause: a muted promo has no business spending battery
  // while it is scrolled away.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) void el.play().catch(() => {});
        else el.pause();
      },
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [item.url]);

  const body = (
    <div className={`relative overflow-hidden rounded-xl ${heightClass} ${className}`}>
      {item.kind === 'image' && (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={srcIdx} src={src} alt="" onError={onMediaError} className="h-full w-full object-cover" loading="lazy" />
      )}
      {item.kind === 'video' && (
        <>
          {/* Behind the clip: a video that has not loaded — or never will, on
              a slow or filtered network — would otherwise leave a hole in the
              layout. The built-in card stands in, the same one the app falls
              back to, so an ad that cannot load still reads as an ad and not
              as an empty coloured box. */}
          <span className="absolute inset-0 bg-neutral-800">
            {slow && (
              <HouseCard item={item} compact={compact} showCta={showCtaInside} stacked={stacked} />
            )}
          </span>
          <video
            ref={ref}
            key={srcIdx}
            src={src}
            onError={onMediaError}
            className="relative h-full w-full object-cover"
            muted={!withSound || muted}
            loop
            playsInline
            autoPlay={withSound}
            preload={withSound ? 'auto' : 'none'}
            onLoadedData={() => setReady(true)}
          />
          {withSound && ready && (
            <button
              type="button"
              aria-label={muted ? 'Unmute' : 'Mute'}
              onClick={(e) => {
                e.stopPropagation();
                setMuted((m) => !m);
              }}
              className="absolute bottom-2 right-2 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white"
            >
              {muted ? '🔇' : '🔊'}
            </button>
          )}
        </>
      )}
      {item.kind === 'builtin' && (
        <HouseCard item={item} compact={compact} showCta={showCtaInside} stacked={stacked} />
      )}
      {/* An admin's own picture AND the wording: the words go over the media
          under a scrim, so they stay readable on any artwork. Clearing the
          text, or turning the overlay off, leaves the picture bare. */}
      {item.kind !== 'builtin' && item.overlay !== false && hasWords(item) && (
        <>
          <span
            className="absolute inset-0 bg-gradient-to-r from-black/70 to-black/10"
            aria-hidden
          />
          <span className="absolute inset-0">
            <HouseCard item={item} compact={compact} transparent showCta={showCtaInside} stacked={stacked} />
          </span>
        </>
      )}
      {/* An ad must be tellable from content — the same label the app shows. */}
      {showSponsored && (
        <span className="absolute left-1.5 top-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[9px] font-bold text-white">
          Sponsored
        </span>
      )}
    </div>
  );

  if (!href && !onActivate) return body;
  return (
    <button
      type="button"
      className="block w-full text-left"
      onClick={() => {
        trackAd('promo_click', format);
        if (onActivate) onActivate();
        else open(href);
      }}
    >
      {body}
    </button>
  );
}

const HOUSE_TITLE = 'Want your own app?';
const HOUSE_SUB = 'Build it in 10 minutes with Nirmaan AI';

function HouseCard({
  item, compact, transparent = false, showCta = true, stacked = false,
}: {
  item: AdItem; compact: boolean; transparent?: boolean; showCta?: boolean; stacked?: boolean;
}) {
  // `transparent` lays the same card over an admin's own picture: no
  // background, no icon tile, and the words exactly as typed — no house
  // wording filling the gaps, because this is their creative, not ours.
  // `stacked` is the tall, narrow frame (the corner reel): a row would clip
  // every word, so the same card goes down the page instead of across.
  return (
    <div
      className={`flex h-full w-full ${
        stacked
          ? 'flex-col items-center justify-center gap-1.5 px-2 text-center'
          : 'items-center gap-3 px-4'
      } ${transparent ? '' : 'bg-[#4F46E5]'}`}
    >
      {!transparent && (
        <span
          className={`grid shrink-0 place-items-center rounded-xl bg-white/20 ${
            stacked ? 'h-8 w-8 text-base' : 'h-10 w-10 text-xl'
          }`}
        >
          ⚡
        </span>
      )}
      <span className={stacked ? 'w-full min-w-0' : 'min-w-0 flex-1'}>
        <span
          className={`block font-extrabold text-white ${
            stacked ? 'text-[11px] leading-tight' : 'truncate text-sm'
          }`}
        >
          {transparent ? item.title : item.title || HOUSE_TITLE}
        </span>
        <span
          className={`block font-medium text-white/90 ${
            stacked ? 'text-[9.5px] leading-tight' : 'truncate text-[11.5px]'
          }`}
        >
          {transparent ? item.subtitle : item.subtitle || HOUSE_SUB}
        </span>
      </span>
      {showCta && item.showCta !== false && (stacked || !compact) && (!transparent || item.cta) && (
        <span
          className={`shrink-0 rounded-full bg-white font-extrabold text-[#4F46E5] ${
            stacked ? 'px-2 py-1 text-[9.5px]' : 'px-2.5 py-1.5 text-[11px]'
          }`}
        >
          {item.cta || 'Get started'}
        </span>
      )}
    </div>
  );
}

/** Rotates a format's creatives, one at a time. */
function useRotation(items: AdItem[], seconds: number, format: string): AdItem | null {
  const [i, setI] = useState(0);
  useEffect(() => {
    setI(0);
  }, [items.length]);
  useEffect(() => {
    if (items.length) trackAd('promo_impression', format, i);
  }, [items.length, i, format]);
  useEffect(() => {
    if (items.length < 2) return;
    const t = setInterval(() => setI((n) => (n + 1) % items.length), Math.max(3, seconds) * 1000);
    return () => clearInterval(t);
  }, [items.length, seconds]);
  return items.length ? items[i % items.length] : null;
}

/** The inline banner. Draws nothing unless this page is ticked. */
export function AdBanner({ where = 'bottom' }: { where?: 'top' | 'bottom' }) {
  const cfg = useAds();
  const path = usePathname() ?? '/';
  const items = creativesFor(cfg, 'banner');
  const on =
    items.length > 0 &&
    cfg.banner.position === where &&
    placementMatches(cfg.banner.webPages, path);
  const item = useRotation(on ? items : [], cfg.banner.rotateSeconds, 'banner');
  if (!on || !item) return null;
  return (
    <div className="mx-auto my-3 w-full max-w-[320px] md:max-w-[728px]">
      <AdCreative item={item} format="banner" heightClass="h-[50px] md:h-[90px]" compact />
    </div>
  );
}

/** A sponsored row between list rows: `<AdListCard row={i} />`. */
export function AdListCard({ row }: { row: number }) {
  const cfg = useAds();
  const path = usePathname() ?? '/';
  const items = creativesFor(cfg, 'listCard');
  const every = cfg.listCard.everyRows;
  if (!items.length || !placementMatches(cfg.listCard.webPages, path)) return null;
  if (every <= 0 || (row + 1) % every !== 0) return null;
  const item = items[(Math.floor((row + 1) / every) - 1) % items.length];
  return (
    <div className="my-2">
      <AdCreative item={item} format="list" heightClass="h-[72px]" />
    </div>
  );
}

/** The strip under the player's artwork. */
export function AdPlayerStrip() {
  const cfg = useAds();
  const items = creativesFor(cfg, 'playerStrip');
  const item = useRotation(items, cfg.banner.rotateSeconds, 'player');
  if (!item) return null;
  return (
    <div className="mt-3">
      <AdCreative item={item} format="player" heightClass="h-[44px]" compact />
    </div>
  );
}

/** The promo on an empty search. */
export function AdSearchEmpty() {
  const cfg = useAds();
  const items = creativesFor(cfg, 'searchEmpty');
  const item = useRotation(items, cfg.banner.rotateSeconds, 'search');
  if (!item) return null;
  return (
    <div className="my-3">
      <AdCreative item={item} format="search" heightClass="h-[84px]" />
    </div>
  );
}

/** The dismissible announcement bar across the top of the site. */
export function AdAnnounce() {
  const cfg = useAds();
  const items = creativesFor(cfg, 'announce');
  const item = items[0];
  const key = item ? `${item.title}|${item.subtitle}` : '';
  const [gone, setGone] = useState(true);

  useEffect(() => {
    setGone(!key || announceDismissed(key));
  }, [key]);

  if (!item || gone) return null;
  const href = adLink(cfg, item, 'announce');
  return (
    <div className="flex items-center gap-3 bg-[#4F46E5] px-4 py-2 text-white">
      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">
        {item.title || HOUSE_TITLE}
        <span className="ml-2 font-normal text-white/85">{item.subtitle || HOUSE_SUB}</span>
      </span>
      {href && (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => trackAd('promo_click', 'announce')}
          className="shrink-0 rounded-full bg-white px-3 py-1 text-[11px] font-extrabold text-[#4F46E5]"
        >
          {item.cta || 'Get started'}
        </a>
      )}
      <button
        type="button"
        aria-label="Dismiss"
        className="grid h-11 w-11 shrink-0 place-items-center text-white/90"
        onClick={() => {
          dismissAnnounce(key);
          setGone(true);
        }}
      >
        ✕
      </button>
    </div>
  );
}

/** The floating corner reel, above everything, never over the player bar. */
export function AdCorner() {
  const cfg = useAds();
  const [closed, setClosed] = useState(false);
  const [big, setBig] = useState(false);
  const items = creativesFor(cfg, 'corner');
  const item = items[0];
  if (!item || closed) return null;
  const side = cfg.corner.side === 'left' ? 'left-3' : 'right-3';
  return (
    <>
      <div className={`fixed bottom-28 z-40 ${side} w-24`}>
        <div className="relative">
          <AdCreative
            item={item}
            format="corner"
            heightClass="h-[170px]"
            compact
            stacked
            onActivate={() => setBig(true)}
          />
          <button
            type="button"
            aria-label="Close"
            onClick={() => setClosed(true)}
            className="absolute -right-3 -top-3 grid h-11 w-11 place-items-center"
          >
            <span className="grid h-6 w-6 place-items-center rounded-full bg-black/85 text-xs text-white">✕</span>
          </button>
        </div>
      </div>
      {big && <AdModal item={item} format="corner" onClose={() => setBig(false)} />}
    </>
  );
}

/** The popup and the enlarged reel share this frame. */
function AdModal({
  item, format, onClose, closeAfterSeconds = 0,
}: {
  item: AdItem;
  format: string;
  onClose: () => void;
  closeAfterSeconds?: number;
}) {
  const cfg = useAds();
  const [closable, setClosable] = useState(closeAfterSeconds <= 0);
  const href = adLink(cfg, item, format as Parameters<typeof adLink>[2]);

  useEffect(() => {
    trackAd('promo_impression', format);
  }, [format]);

  // Corner's modal has its OWN sound and is opened on top of pages that can
  // already have one playing without touching the song — Spotlight's reel.
  // Suspend it for as long as this modal is up; Reels.tsx reads the same flag.
  useEffect(() => {
    if (format !== 'corner') return;
    useBackgroundVideoSuspended.getState().setSuspended(true);
    return () => useBackgroundVideoSuspended.getState().setSuspended(false);
  }, [format]);

  useEffect(() => {
    if (closable) return;
    const t = setTimeout(() => setClosable(true), closeAfterSeconds * 1000);
    return () => clearTimeout(t);
  }, [closable, closeAfterSeconds]);

  // Esc closes it, the way every dialog on this site does.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-6"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="glass-strong w-full max-w-sm overflow-hidden rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative">
          {/* A popup is a poster, so the creative gets a poster's shape: the
              4:5 the admin screen asks for (1080x1350). The built-in card
              scales to fill it and an admin's picture covers it, so a default
              and a custom creative are the same size. The dialog's own button
              below is the call to action, so the card does not draw one too. */}
          <AdCreative
            item={item}
            format={format}
            heightClass="aspect-[4/5] h-auto w-full"
            showCtaInside={false}
            withSound={format === 'corner'}
          />
          {closable && (
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="absolute right-1 top-1 grid h-11 w-11 place-items-center"
            >
              <span className="grid h-7 w-7 place-items-center rounded-full bg-black/85 text-sm text-white">✕</span>
            </button>
          )}
        </div>
        {href && (
          <div className="p-4">
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackAd('promo_click', format)}
              className="block w-full rounded-xl bg-[#4F46E5] py-2.5 text-center text-sm font-bold text-white"
            >
              {item.cta || 'Get started'}
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The opening popup. [blocked] is the caller's veto — the first-run tour, the
 * genre wizard, anything that owns the screen already.
 */
export function AdPopup({ blocked = false }: { blocked?: boolean }) {
  const cfg = useAds();
  // The same gate the tour uses, for the same reason: a promo must never land
  // on top of the genre wizard, the sign-in nudge or the tour.
  const firstRunBusy = usePlayer(
    (s) => !tourMayStart(s) || s.tourOpen,
  );
  const [show, setShow] = useState(false);
  const shown = useRef(false);
  const items = creativesFor(cfg, 'popup');
  const item = items[0];

  const allowed = useMemo(
    () =>
      !!item &&
      !blocked &&
      !firstRunBusy &&
      popupAllowed({
        frequency: cfg.popup.frequency,
        everyHours: cfg.popup.everyHours,
        shownThisSession: shown.current,
        lastShownAt: popupLastShownAt(),
        now: Date.now(),
      }),
    [item, blocked, firstRunBusy, cfg.popup.frequency, cfg.popup.everyHours],
  );

  useEffect(() => {
    if (!allowed || shown.current) return;
    const t = setTimeout(() => {
      shown.current = true;
      markPopupShown();
      setShow(true);
    }, cfg.popup.delaySeconds * 1000);
    return () => clearTimeout(t);
  }, [allowed, cfg.popup.delaySeconds]);

  const close = useCallback(() => setShow(false), []);
  if (!show || !item) return null;
  return (
    <AdModal
      item={item}
      format="popup"
      onClose={close}
      closeAfterSeconds={cfg.popup.closeAfterSeconds}
    />
  );
}

/**
 * THE SPOT BECOMES THE TRACK.
 *
 * While an audio ad is sounding it is the thing playing, so the player shows
 * it the way it shows a song: the creative where the artwork goes, the ad's
 * words where the title goes, and a bar that runs the ad's own length. There
 * is no next and no previous, because there is nothing on either side of it.
 * Same shape as the app's AdPlayerTakeover.
 */
export function AdNowPlaying() {
  const cfg = useAds();
  const playing = usePlayer((s) => s.adPlaying);
  const left = usePlayer((s) => s.adSecondsLeft);
  const total = usePlayer((s) => s.adTotalSeconds);
  const skippable = usePlayer((s) => s.adSkippable);
  const stored = usePlayer((s) => s.adItem);
  if (!playing) return null;
  const base = stored ?? cfg.audio.item;
  const item =
    base.title || base.subtitle ? base : { ...base, title: HOUSE_TITLE, subtitle: HOUSE_SUB };
  const href = adLink(cfg, item, 'audio');
  const done = total > 0 ? Math.min(1, (total - left) / total) : 0;
  const fmt = (n: number) => `${Math.floor(n / 60)}:${String(Math.max(0, n) % 60).padStart(2, '0')}`;

  return (
    <div className="mx-auto w-full max-w-[420px] text-left">
      <div className="mx-auto aspect-square w-full overflow-hidden rounded-[26px]">
        <AdCreative item={item} format="audio" heightClass="h-full" />
      </div>

      <h1 className="mt-8 text-balance font-display text-[1.875rem] leading-[1.12] tracking-tight text-cream-50 sm:text-[2.375rem]">
        {item.title || HOUSE_TITLE}
      </h1>
      {/* Where the artist's name goes, in the plainest word there is. */}
      <p className="mt-1 text-[0.8125rem] font-semibold tracking-[0.14em] text-cream-500">
        ADVERTISEMENT
      </p>

      <div className="mt-7">
        <div className="h-[3px] w-full overflow-hidden rounded-full bg-[#4F46E5]/30">
          <div
            className="h-full rounded-full bg-[#4F46E5] transition-[width] duration-200"
            style={{ width: `${done * 100}%` }}
          />
        </div>
        <div className="mt-1.5 flex justify-between text-[11px] text-cream-600">
          <span>{fmt(Math.max(0, total - left))}</span>
          <span>{fmt(total)}</span>
        </div>
      </div>

      {skippable && (
        <div className="mt-5 flex justify-center">
          <button type="button" onClick={() => skipAudioAd()} className="pill !py-2">
            Skip ad
          </button>
        </div>
      )}

      {href && (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => trackAd('promo_click', 'audio')}
          className="mt-5 grid h-11 w-full place-items-center rounded-full bg-[#4F46E5] text-[0.875rem] font-bold text-white"
        >
          {item.cta || 'Get started'}
        </a>
      )}
    </div>
  );
}

/** The mini player's version: the spot in the song's row, no next, no like. */
export function AdMiniRow() {
  const cfg = useAds();
  const playing = usePlayer((s) => s.adPlaying);
  const left = usePlayer((s) => s.adSecondsLeft);
  const total = usePlayer((s) => s.adTotalSeconds);
  const skippable = usePlayer((s) => s.adSkippable);
  const stored = usePlayer((s) => s.adItem);
  if (!playing) return null;
  const base = stored ?? cfg.audio.item;
  const item =
    base.title || base.subtitle ? base : { ...base, title: HOUSE_TITLE, subtitle: HOUSE_SUB };
  const done = total > 0 ? Math.min(1, (total - left) / total) : 0;
  const secs = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  return (
    <div className="w-full">
      <div className="h-[2px] w-full overflow-hidden bg-white/10">
        <div className="h-full bg-[#4F46E5]" style={{ width: `${done * 100}%` }} />
      </div>
      <div className="flex items-center gap-3 px-2.5 py-1.5">
        <span className="h-10 w-10 shrink-0 overflow-hidden rounded-lg">
          <AdCreative item={item} format="audio" heightClass="h-10" compact showSponsored={false} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[0.84375rem] text-cream-50">
            {item.title || HOUSE_TITLE}
          </span>
          <span className="block truncate text-[0.71875rem] text-cream-400">
            Advertisement · {secs}
          </span>
        </span>
        {skippable && (
          <button
            type="button"
            onClick={() => skipAudioAd()}
            className="grid h-11 shrink-0 place-items-center px-2 text-[12px] font-bold text-cream-50"
          >
            Skip
          </button>
        )}
      </div>
    </div>
  );
}
