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
import { fromExtension, isNoise, reportId, shapeReport, shouldSend, type ErrorDoc, type ErrorKind } from '@/lib/errorReport';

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

/**
 * Fire-and-forget: tells `/api/admin-alert` a report just landed, so the
 * admin's phone/browser gets pinged. Never awaited by its callers, never
 * throws — same "must never be a second failure" rule as the rest of this file.
 */
function pingAdmin(kind: 'error' | 'review'): void {
  if (typeof fetch === 'undefined') return;
  fetch('/api/admin-alert', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ kind }),
  }).catch(() => {});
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
    // An extension's own crash is not this app's, and a chatty one would
    // crowd out the reports that are. See fromExtension.
    if (fromExtension(doc.stack)) return;
    // Nor is a failure nobody can act on worth a document. See isNoise.
    if (isNoise(doc)) return;
    if (!shouldSend(doc, seen)) return;
    track('exception', { description: doc.message.slice(0, 100), fatal: kind === 'boundary' });
    void (async () => {
      const { mod, db } = await firestore();
      await mod.addDoc(mod.collection(db, 'errors'), { ...doc, at: mod.serverTimestamp() });
      pingAdmin('error');
    })().catch(() => {
      /* offline, or rules said no — the report is a bonus */
    });
  } catch {
    /* reporting must never be a second failure */
  }
}

/**
 * Files a report the LISTENER asked for, from the player.
 *
 * Everything but the one tap is collected here: the song, the player's own
 * state, the connection, the browser, the build, and the flight recorder's
 * tail — which for "it keeps stopping" is the part that actually explains it.
 *
 * EXACTLY ONCE, ENFORCED BY THE SERVER. The document id is derived from the
 * report rather than generated (see reportId), and the rules allow `create`
 * but not `update` — so a double tap, or a retry after the network dropped,
 * computes the same id and the second write is refused by Firestore. The
 * local `seen` set is only there to keep the UI honest; the guarantee is the id.
 *
 * Returns true when the report is now recorded — including when it was already
 * recorded, because from the listener's side those are the same thing.
 */
export async function reportProblem(input: {
  issue: string;
  song: string;
  detail: Record<string, unknown>;
}): Promise<boolean> {
  if (!firebaseEnabled || typeof window === 'undefined') return false;
  try {
    const doc = shapeReport({
      kind: 'report',
      error: `${input.issue}: ${input.song || 'nothing playing'}`,
      url: window.location.href,
      ua: navigator.userAgent,
      deploy: `${process.env.NEXT_PUBLIC_DEPLOY_TAG ?? 'local'} ${process.env.NEXT_PUBLIC_DEPLOY_SHA ?? ''}`.trim(),
      trace: diagnosticsReport().trace.slice(-40),
      issue: input.issue,
      song: input.song,
    });
    // The auto-captured context rides in `stack`, which is the one generous
    // field a report has no real use for — a button press has no stack trace.
    doc.stack = JSON.stringify(input.detail).slice(0, 4000);
    const id = reportId({
      issue: input.issue,
      song: input.song,
      installId: installId(),
      now: Date.now(),
    });
    if (sentReports.has(id)) return true; // this session already filed it
    const { mod, db } = await firestore();
    try {
      await mod.setDoc(mod.doc(db, 'errors', id), { ...doc, at: mod.serverTimestamp() });
      pingAdmin('review'); // only on a genuine new write, not a refused duplicate
    } catch {
      // `create` denied almost always means the document is already there —
      // the rules forbid `update`, which is exactly the duplicate we wanted
      // refused. Either way there is nothing for the listener to do again.
    }
    sentReports.add(id);
    track('problem_reported', { description: input.issue });
    return true;
  } catch {
    return false;
  }
}

/** Report ids this page has already filed — keeps the UI from re-sending. */
const sentReports = new Set<string>();

/**
 * A stable id for this browser, so two listeners reporting the same song do not
 * collapse into one document. Random, stored once, and never sent anywhere
 * except inside a report's id — it names a browser, not a person.
 */
function installId(): string {
  const KEY = 'mehfil.installId';
  try {
    const found = localStorage.getItem(KEY);
    if (found) return found;
    const made = Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem(KEY, made);
    return made;
  } catch {
    // Storage blocked: fall back to something stable for this page only, which
    // still folds a double tap into one document.
    return 'no-storage';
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
        issue: str('issue'),
        song: str('song'),
        at: typeof at?.toMillis === 'function' ? at.toMillis() : 0,
      };
    });
  } catch {
    return [];
  }
}

/**
 * Delete one report. Admin-only, enforced by `firestore.rules`.
 *
 * Deleting is the ONLY thing an admin may do to a report: the rules keep
 * `update` shut even for them, because a report that can be edited is evidence
 * that can be altered, and this collection exists to be evidence. Clearing one
 * is honest; rewriting one is not.
 */
export async function deleteError(id: string): Promise<boolean> {
  if (!firebaseEnabled || !id) return false;
  try {
    const { mod, db } = await firestore();
    await mod.deleteDoc(mod.doc(db, 'errors', id));
    return true;
  } catch {
    return false;
  }
}


/** Delete many reports for good, in batches (a batch holds at most 500 writes).
 *  Returns the ids that actually went, so the list can drop exactly those. */
export async function deleteManyErrors(ids: string[]): Promise<string[]> {
  if (!firebaseEnabled || !ids.length) return [];
  const gone: string[] = [];
  try {
    const { mod, db } = await firestore();
    for (let i = 0; i < ids.length; i += 400) {
      const chunk = ids.slice(i, i + 400);
      const batch = mod.writeBatch(db);
      for (const id of chunk) batch.delete(mod.doc(db, 'errors', id));
      await batch.commit();
      gone.push(...chunk);
    }
  } catch {
    /* whatever already committed is in `gone`; the rest stays on the list */
  }
  return gone;
}

export { errorText, reportGroup, type ReportGroup } from '@/lib/errorReport';
