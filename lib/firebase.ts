/**
 * Firebase, lazily. Everything here is a no-op unless the NEXT_PUBLIC_FIREBASE_*
 * env vars are set, so the app runs identically with zero Firebase config.
 *
 * - Analytics  → listening events (play, skip, playlist_add, …)
 * - Performance→ automatic page traces + custom traces for playlist resolve
 * - Firestore  → optional `stations` collection: curated playlists you can edit
 *                straight from the Firebase console, read-only for the client.
 *
 * SDK modules are dynamically imported *after* first paint so a low-end phone
 * never pays for them before the player is usable.
 */

import type { FirebaseApp } from 'firebase/app';

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

export const firebaseEnabled = Boolean(config.apiKey && config.projectId && config.appId);

let appPromise: Promise<FirebaseApp> | null = null;

/** The shared app instance. Exported so auth can use the same one. */
export function firebaseApp(): Promise<FirebaseApp> {
  return app();
}

function app(): Promise<FirebaseApp> {
  if (!appPromise) {
    appPromise = import('firebase/app').then(({ getApps, initializeApp }) =>
      getApps()[0] ?? initializeApp(config as Record<string, string>),
    );
  }
  return appPromise;
}

type AnalyticsInstance = Awaited<ReturnType<typeof import('firebase/analytics')['getAnalytics']>>;
let analyticsPromise: Promise<AnalyticsInstance | null> | null = null;

function analytics(): Promise<AnalyticsInstance | null> {
  if (!analyticsPromise) {
    analyticsPromise = (async () => {
      const mod = await import('firebase/analytics');
      if (!(await mod.isSupported())) return null;
      return mod.getAnalytics(await app());
    })().catch(() => null);
  }
  return analyticsPromise;
}

/** Fire-and-forget event. Never throws, never blocks the caller. */
export function track(name: string, params: Record<string, unknown> = {}): void {
  if (!firebaseEnabled || typeof window === 'undefined') return;
  void (async () => {
    try {
      const a = await analytics();
      if (!a) return;
      const { logEvent } = await import('firebase/analytics');
      logEvent(a, name, params as never);
    } catch {
      /* analytics must never break playback */
    }
  })();
}

/** Mark this visit (`web_opened`), and — the first ever visit on this browser —
 *  a one-time `web_first_visit`, so install/first-use funnels have a clean
 *  marker instead of leaning on session_start alone. Fire-and-forget. */
export function markOpen(): void {
  track('web_opened');
  try {
    if (typeof localStorage === 'undefined') return;
    if (localStorage.getItem('mehfil.firstVisit') === 'done') return;
    localStorage.setItem('mehfil.firstVisit', 'done');
    track('web_first_visit');
  } catch {
    /* private mode / blocked storage — the marker is a bonus */
  }
}

/** Tag every event with whether this visitor has an account, so Analytics can
 *  tell guest listeners from signed-in ones. Fire-and-forget, never throws. */
export function setSignedIn(signedIn: boolean): void {
  if (!firebaseEnabled || typeof window === 'undefined') return;
  void (async () => {
    try {
      const a = await analytics();
      if (!a) return;
      const { setUserProperties } = await import('firebase/analytics');
      setUserProperties(a, { signed_in: signedIn ? 'yes' : 'no' });
    } catch {
      /* analytics must never break playback */
    }
  })();
}

/** Boots Performance Monitoring (automatic page/network traces). */
export function initPerformance(): void {
  if (!firebaseEnabled || typeof window === 'undefined') return;
  void (async () => {
    try {
      const { getPerformance } = await import('firebase/performance');
      getPerformance(await app());
    } catch {
      /* ignore */
    }
  })();
}

/**
 * Custom trace around an async step. Returns the wrapped promise untouched, so
 * it is safe to drop in front of anything: `await trace('meta_fetch', fn)`.
 */
export async function trace<T>(name: string, fn: () => Promise<T>): Promise<T> {
  if (!firebaseEnabled || typeof window === 'undefined') return fn();
  let stop: (() => void) | undefined;
  try {
    const { getPerformance, trace: mkTrace } = await import('firebase/performance');
    const t = mkTrace(getPerformance(await app()), name);
    t.start();
    stop = () => t.stop();
  } catch {
    /* ignore */
  }
  try {
    return await fn();
  } finally {
    stop?.();
  }
}

export type Station = { list: string; title: string; subtitle?: string; order?: number };

/**
 * Curated stations from Firestore (`stations` collection). Add/edit/remove rows
 * in the console and every client picks them up on next load — no deploy.
 * Returns [] when Firebase is off or the collection is missing.
 */
export async function fetchStations(): Promise<Station[]> {
  if (!firebaseEnabled) return [];
  try {
    const { getFirestore, collection, getDocs, query, orderBy, limit } = await import(
      'firebase/firestore'
    );
    const snap = await getDocs(
      query(collection(getFirestore(await app()), 'stations'), orderBy('order', 'asc'), limit(50)),
    );
    return snap.docs
      .map((d) => d.data() as Station)
      .filter((s) => typeof s.list === 'string' && s.list.length > 0);
  } catch {
    return [];
  }
}
