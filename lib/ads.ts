import { firebaseEnabled, track } from '@/lib/firebase';
import { firestore } from '@/lib/sync';
import { emptyAdsConfig, parseAdsConfig, type AdsConfig } from '@/lib/adsConfig';

/**
 * Reading and writing the NirmaanAI promo document, `config/ads`.
 *
 * The same three rules as the app's AdsService:
 *  * **Off is the default** — no document, no network, no Firebase, a parse
 *    failure or a rules rejection all leave the page exactly as it was.
 *  * **The last config wins over no config** — the raw document is cached in
 *    localStorage, so a slow load shows what the admin last published instead
 *    of flashing an ad in after the page settles.
 *  * **Testing never touches the live document** — an admin can set
 *    `localStorage.mehfil.ads.override` to a JSON config and this device uses
 *    it instead, with the live listener off. Nothing is written.
 *
 * The parsing itself lives in lib/adsConfig.ts, which is pure and tested.
 */

const CACHE_KEY = 'mehfil.ads.config.v1';
const OVERRIDE_KEY = 'mehfil.ads.override';
const POPUP_AT_KEY = 'mehfil.ads.popup.lastAt.v1';
const ANNOUNCE_KEY = 'mehfil.ads.announce.dismissed.v1';

function readLocal(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null; // private mode, blocked storage — not an error here
  }
}

function writeLocal(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* storage is a convenience; never a requirement */
  }
}

function parseJson(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** The dev-only override, if this device has one set. */
export function adsOverride(): AdsConfig | null {
  if (typeof window === 'undefined') return null;
  const raw = readLocal(OVERRIDE_KEY);
  if (!raw) return null;
  return parseAdsConfig(parseJson(raw));
}

/** What the last visit saw — rendered immediately, before Firestore answers. */
export function cachedAdsConfig(): AdsConfig {
  if (typeof window === 'undefined') return emptyAdsConfig();
  return adsOverride() ?? parseAdsConfig(parseJson(readLocal(CACHE_KEY)));
}

/**
 * Watch the document. Returns an unsubscribe. Calls back only with configs
 * that parsed — a broken document leaves the previous one in place rather
 * than blanking the page.
 */
export function watchAds(onConfig: (cfg: AdsConfig) => void): () => void {
  if (typeof window === 'undefined' || !firebaseEnabled) return () => {};
  if (adsOverride()) return () => {}; // overriding: the live doc is not read
  let stop: (() => void) | null = null;
  let cancelled = false;
  void (async () => {
    try {
      const { mod, db } = await firestore();
      if (cancelled) return;
      stop = mod.onSnapshot(
        mod.doc(db, 'config', 'ads'),
        (snap) => {
          const data = snap.data();
          writeLocal(CACHE_KEY, data ? JSON.stringify(data) : null);
          onConfig(parseAdsConfig(data ?? null));
        },
        () => {
          /* rules rejection or offline: keep whatever is already showing */
        },
      );
    } catch {
      /* Firestore unavailable — the cache (or nothing) stands */
    }
  })();
  return () => {
    cancelled = true;
    stop?.();
  };
}

/** Write the whole document. Admin-only by the rules; this is just the call. */
export async function saveAds(doc: unknown): Promise<boolean> {
  if (!firebaseEnabled) return false;
  try {
    const { mod, db } = await firestore();
    await mod.setDoc(mod.doc(db, 'config', 'ads'), doc as Record<string, unknown>);
    return true;
  } catch {
    return false;
  }
}

/** When the popup last showed on this device, and the note that it just did. */
export function popupLastShownAt(): number | null {
  const raw = readLocal(POPUP_AT_KEY);
  const n = raw ? Number(raw) : NaN;
  return Number.isFinite(n) ? n : null;
}

export function markPopupShown(): void {
  writeLocal(POPUP_AT_KEY, String(Date.now()));
}

/** The announcement bar remembers its ✕, keyed by what it said — a new
 * announcement is a new bar, and comes back. */
export function announceDismissed(key: string): boolean {
  return readLocal(ANNOUNCE_KEY) === key;
}

export function dismissAnnounce(key: string): void {
  writeLocal(ANNOUNCE_KEY, key);
}

/**
 * `promo_impression` / `promo_click`, format and index only — no identity.
 *
 * NOT `ad_impression` / `ad_click`: Firebase reserves both names for its own
 * ad SDKs. On the app that threw and crashed on every tap; here the event is
 * simply dropped, which is worse in its own way — the numbers looked fine and
 * were never recorded. The app uses these same two names.
 */
export function trackAd(event: 'promo_impression' | 'promo_click', format: string, item = 0): void {
  track(event, { format, item });
}
