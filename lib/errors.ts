/**
 * Client-side error reporting for the website — the web's answer to the app's
 * Crashlytics (which has no web SDK).
 *
 * Every uncaught exception, unhandled promise rejection and error-boundary
 * catch becomes ONE small document in Firestore's `errors` collection: what
 * broke, where, on which build and browser, plus the tail of the playback
 * flight recorder (lib/diagnostics) so a playback fault comes with the state
 * that led to it, not a bare stack. Admins read it in the Feedback section's
 * "Errors" panel; the rules refuse the read to everyone else.
 *
 * It also fires an Analytics `exception` event, so counts and spikes show in
 * Firebase → Analytics next to the listening events.
 *
 * Fails silently in the same way as the rest of Firebase here: no config or no
 * network and nothing happens — reporting must never be a second failure on
 * top of the first.
 */

import { firebaseApp, firebaseEnabled, track } from '@/lib/firebase';
import { report as diagnosticsReport } from '@/lib/diagnostics';
import { shapeReport, shouldSend, type ErrorDoc, type ErrorKind } from '@/lib/errorReport';

export type ErrorRecord = ErrorDoc & { id: string; at: number };

const seen = new Set<string>();

type Db = Awaited<ReturnType<typeof import('firebase/firestore')['getFirestore']>>;
let dbPromise: Promise<{ mod: typeof import('firebase/firestore'); db: Db }> | null = null;
async function firestore() {
  if (!dbPromise) {
    dbPromise = (async () => {
      const mod = await import('firebase/firestore');
      return { mod, db: mod.getFirestore(await firebaseApp()) };
    })();
  }
  return dbPromise;
}

/** Files one report. Never throws, never blocks the caller. */
export function reportError(kind: ErrorKind, error: unknown): void {
  if (!firebaseEnabled || typeof window === 'undefined') return;
  try {
    const doc = shapeReport({
      kind,
      error,
      url: window.location.href,
      ua: navigator.userAgent,
      deploy: `${process.env.NEXT_PUBLIC_DEPLOY_TAG ?? 'local'} ${process.env.NEXT_PUBLIC_DEPLOY_SHA ?? ''}`.trim(),
      trace: diagnosticsReport().trace.slice(-40),
    });
    if (!shouldSend(doc, seen)) return;
    track('exception', { description: doc.message.slice(0, 100), fatal: kind === 'boundary' });
    void (async () => {
      const { mod, db } = await firestore();
      await mod.addDoc(mod.collection(db, 'errors'), { ...doc, at: mod.serverTimestamp() });
    })().catch(() => {
      /* offline, or rules said no — the report is a bonus */
    });
  } catch {
    /* reporting must never be a second failure */
  }
}

/** Hooks the page's uncaught errors and unhandled rejections. Call once at boot. */
export function installErrorReporting(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('error', (e) => reportError('error', e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => reportError('rejection', e.reason));
}

/** The most recent reports, newest first. Empty for anyone who is not an admin. */
export async function fetchErrors(max = 50): Promise<ErrorRecord[]> {
  if (!firebaseEnabled) return [];
  try {
    const { mod, db } = await firestore();
    const snap = await mod.getDocs(
      mod.query(mod.collection(db, 'errors'), mod.orderBy('at', 'desc'), mod.limit(max)),
    );
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const str = (k: string) => (typeof data[k] === 'string' ? (data[k] as string) : '');
      const at = data.at as { toMillis?: () => number } | undefined;
      return {
        id: d.id,
        kind: (str('kind') || 'error') as ErrorKind,
        message: str('message'),
        stack: str('stack'),
        url: str('url'),
        ua: str('ua'),
        deploy: str('deploy'),
        trace: str('trace'),
        at: typeof at?.toMillis === 'function' ? at.toMillis() : 0,
      };
    });
  } catch {
    return [];
  }
}
