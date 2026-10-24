import {
  audioAdDue,
  audioCreatives,
  HOUSE_ADS,
  HOUSE_ADS_BY_ID,
  type AdsConfig,
  type AudioAdConfig,
  type AdItem,
} from '@/lib/adsConfig';

/**
 * The audio spot between songs, on the website.
 *
 * The same contract as the app's: it starts only at a track boundary, it never
 * cuts a song, it is never added to the queue, the history or the play log,
 * and every rule about WHEN comes from the one pure function both platforms
 * share (`audioAdDue`). The counting lives here, in one session object, so the
 * player only has to ask one question.
 */

const BUILTIN_CLIP = '/ads/nirmaan_spot.m4a';
const LOG_KEY = 'mehfil.ads.audio.log.v1';
const IX_KEY = 'mehfil.ads.audio.ix.v1'; // which spot plays next

/**
 * Which spot plays this time, and move the pointer on. Kept in storage so the
 * rotation survives a reload — otherwise every visit would open with the same
 * spot and the later ones would hardly ever be heard.
 */
function takeAudioSlot(count: number): number {
  if (count <= 1) return 0;
  try {
    const at = (Number(window.localStorage.getItem(IX_KEY)) || 0) % count;
    window.localStorage.setItem(IX_KEY, String((at + 1) % count));
    return at < 0 ? 0 : at;
  } catch {
    return 0; // storage disabled — always the first spot, still a spot
  }
}

type Session = {
  songsThisSession: number;
  songsSinceAd: number;
  lastAdAt: number;
  startedAt: number;
};

const session: Session = {
  songsThisSession: 0,
  songsSinceAd: 0,
  lastAdAt: 0,
  startedAt: Date.now(),
};

/** A song started. Counted here and nowhere else — an ad is invisible to the
 * stats, the history and the song counters. */
export function noteSongStarted(): void {
  session.songsThisSession += 1;
  session.songsSinceAd += 1;
}

export function resetAudioAdSession(): void {
  session.songsThisSession = 0;
  session.songsSinceAd = 0;
  session.lastAdAt = 0;
  session.startedAt = Date.now();
}

function log(): number[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(LOG_KEY) ?? '[]');
    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    return Array.isArray(raw) ? raw.filter((t) => typeof t === 'number' && t > dayAgo) : [];
  } catch {
    return [];
  }
}

function noteAdPlayed(): void {
  try {
    window.localStorage.setItem(LOG_KEY, JSON.stringify([...log(), Date.now()]));
  } catch {
    /* storage is a convenience */
  }
}

export type AudioAdSpec = {
  src: string;
  item: AdItem;
  skipAfterSeconds: number;
  maxSeconds: number;
};

/**
 * What should play at this boundary, or null for "not this time". [blocked] is
 * the caller's veto: a jam, the first-run tour, a video the listener is
 * watching — anything where an ad would be wrong whatever the numbers say.
 */
export function nextAudioAd(cfg: AdsConfig, blocked: boolean): AudioAdSpec | null {
  const a: AudioAdConfig = cfg.audio;
  const now = Date.now();
  const entries = typeof window === 'undefined' ? [] : log();
  const hourAgo = now - 60 * 60 * 1000;
  const due = audioAdDue({
    cfg: a,
    songsThisSession: session.songsThisSession,
    songsSinceAd: session.songsSinceAd,
    // Never played one: there is no gap to wait out.
    minutesSinceAd: session.lastAdAt === 0 ? Number.MAX_SAFE_INTEGER : (now - session.lastAdAt) / 60000,
    minutesSinceStart: (now - session.startedAt) / 60000,
    adsThisHour: entries.filter((t) => t > hourAgo).length,
    adsToday: entries.length,
    // `web` is the platform switch: a spot an admin turned on for the app
    // only never sounds here.
    blocked: blocked || !cfg.enabled || !a.web,
  });
  if (!due) return null;
  // The spots, in rotation order. Turning every one of them off is a real
  // answer: no sound plays, and the music simply goes on.
  const spots = audioCreatives(cfg);
  if (!spots.length) return null;
  const spot = spots[takeAudioSlot(spots.length)];
  session.songsSinceAd = 0;
  session.lastAdAt = now;
  noteAdPlayed();
  const house =
    cfg.houseAds.map((id) => HOUSE_ADS_BY_ID[id]).filter(Boolean)[0] ?? HOUSE_ADS[0];
  return {
    // No clip of its own means the bundled one: a card an admin wrote without
    // uploading a file is still a usable spot, not silence.
    src: spot.clipUrl || BUILTIN_CLIP,
    // Nothing to show and nothing to say: fall back to a built-in the admin
    // actually kept, not whichever one happens to be first in the code.
    item:
      spot.title || spot.subtitle || spot.cta || spot.kind !== 'builtin' ? spot : house,
    skipAfterSeconds: a.skipAfterSeconds,
    maxSeconds: a.maxSeconds,
  };
}

/**
 * Play one spot and resolve when it is over — ended, skipped, capped, or
 * failed. Its own `<audio>` element, so the music player keeps its loaded
 * source and the next song starts as fast as it always did.
 *
 * Resolves rather than rejects on every failure: the worst case of this whole
 * feature is that no ad plays.
 */
export function playAudioAd(
  spec: AudioAdSpec,
  onTick?: (secondsLeft: number, skippable: boolean) => void,
): { done: Promise<void>; skip: () => void } {
  const el = new Audio(spec.src);
  el.preload = 'auto';
  let finished = false;
  let resolveDone: () => void = () => {};
  const done = new Promise<void>((res) => {
    resolveDone = res;
  });

  const stop = () => {
    if (finished) return;
    finished = true;
    clearInterval(timer);
    clearTimeout(cap);
    try {
      el.pause();
      el.src = '';
    } catch {
      /* nothing to clean up */
    }
    resolveDone();
  };

  const cap = setTimeout(stop, Math.max(1, spec.maxSeconds) * 1000);
  const timer = setInterval(() => {
    const total = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : spec.maxSeconds;
    const left = Math.max(0, Math.ceil(total - el.currentTime));
    const skippable = spec.skipAfterSeconds > 0 && el.currentTime >= spec.skipAfterSeconds;
    onTick?.(left, skippable);
  }, 500);

  el.addEventListener('ended', stop);
  el.addEventListener('error', stop);
  void el.play().catch(stop);

  return { done, skip: stop };
}
