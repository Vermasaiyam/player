/**
 * Carrying a listener's things between their devices.
 *
 * THE RULE THIS FILE EXISTS UNDER: local storage is the source of truth for the
 * running session, and Firestore is a replica. Nothing here may sit between
 * pressing play and hearing sound, and every function below is allowed to fail
 * silently — a listener whose sync is broken should notice nothing except that
 * their other laptop is out of date.
 *
 * Writes are the scarce thing, not reads: the free tier allows 20,000 writes a
 * day against 50,000 reads, so totals go up ONCE per session and on tab-close,
 * never on a timer. See DESIGN-ACCOUNTS.md §3.
 */

import { firebaseApp, firebaseEnabled } from '@/lib/firebase';
import { readStats, type Stats } from '@/lib/stats';
import { usePlayer, type SavedList } from '@/store/player';
import { mergeLibraries, mergeTotals } from '@/lib/syncMerge';
import { toast } from '@/lib/toast';

/**
 * A Firestore document id cannot contain `/`, and an imported list's key is a
 * URL. Encoded on the way in, decoded on the way out — and `encodeURIComponent`
 * is not enough on its own, because it leaves `.` alone and a document may not
 * be named `.` or `..`.
 */
const toDocId = (key: string): string => encodeURIComponent(key).replace(/\./g, '%2E');
const fromDocId = (id: string): string => decodeURIComponent(id);

type Db = Awaited<ReturnType<typeof import('firebase/firestore')['getFirestore']>>;

let dbPromise: Promise<{ mod: typeof import('firebase/firestore'); db: Db }> | null = null;

async function firestore() {
  if (!dbPromise) {
    dbPromise = (async () => {
      const mod = await import('firebase/firestore');
      const app = await firebaseApp();
      /**
       * Offline persistence, so a read is served from the device and the
       * network is only touched to reconcile. `initializeFirestore` throws if
       * Firestore has already been started (the stations fetch may have got
       * there first), in which case the plain instance is correct.
       */
      let db: Db;
      try {
        db = mod.initializeFirestore(app, {
          localCache: mod.persistentLocalCache({ tabManager: mod.persistentMultipleTabManager() }),
        });
      } catch {
        db = mod.getFirestore(app);
      }
      return { mod, db };
    })();
  }
  return dbPromise;
}

const uid = (): string | null => usePlayer.getState().user?.uid ?? null;

/**
 * Pushes everything this device knows up to the account, merging rather than
 * replacing.
 *
 * Run once when somebody signs in. A first sign-in on a device that has been
 * used as a guest for months is exactly the case that must not lose anything —
 * so playlists are merged by key, keeping whichever copy was played most
 * recently, and the listener's own names always win over a source's title.
 */
export async function pushEverything(): Promise<void> {
  const id = uid();
  if (!firebaseEnabled || !id) return;

  try {
    const { mod, db } = await firestore();
    const { library } = usePlayer.getState();
    const stats = readStats();

    /**
     * Batched: one round trip per 500 operations rather than one per playlist.
     * A library of sixty is a single batch.
     */
    const batch = mod.writeBatch(db);

    batch.set(
      mod.doc(db, 'users', id),
      {
        profile: {
          name: usePlayer.getState().user?.name ?? '',
          email: usePlayer.getState().user?.email ?? '',
          lastSeenAt: mod.serverTimestamp(),
        },
        totals: stats,
      },
      { merge: true },
    );

    for (const entry of library) {
      batch.set(mod.doc(db, 'users', id, 'playlists', toDocId(entry.list)), entry, { merge: true });
    }

    await batch.commit();
  } catch {
    /* a failed sync is invisible by design — the device copy is untouched */
  }
}

/**
 * Reads the account back and folds it into what is already on this device.
 *
 * Read ONCE per session with `getDocs`, never a live listener: a library does
 * not change while you are looking at it, and a listener would be a read every
 * time any device touched it.
 */
export async function pullEverything(): Promise<{ playlists: number } | null> {
  const id = uid();
  if (!firebaseEnabled || !id) return null;

  try {
    const { mod, db } = await firestore();

    const [userSnap, listSnap] = await Promise.all([
      mod.getDoc(mod.doc(db, 'users', id)),
      mod.getDocs(mod.collection(db, 'users', id, 'playlists')),
    ]);

    const remote: SavedList[] = listSnap.docs.map((d) => ({
      ...(d.data() as SavedList),
      list: fromDocId(d.id),
    }));

    const state = usePlayer.getState();
    state.set({ library: mergeLibraries(state.library, remote) });

    /**
     * Totals are taken as the HIGHER of the two, per field, rather than the
     * remote winning. Two devices both counting is not a conflict to resolve —
     * whichever has heard more has the truer number, and overwriting a bigger
     * local figure with a smaller remote one would make a listener's stats go
     * backwards for no reason they could see.
     */
    const remoteTotals = (userSnap.data()?.totals ?? null) as Stats | null;
    if (remoteTotals) writeTotals(mergeTotals(readStats(), remoteTotals));

    return { playlists: remote.length };
  } catch {
    return null;
  }
}

/** Stats live in localStorage; `lib/stats.ts` owns the key and the shape. */
function writeTotals(merged: Stats): void {
  try {
    localStorage.setItem('mehfil.stats.v1', JSON.stringify(merged));
  } catch {
    /* storage is full or unavailable; the session is unaffected */
  }
}

/**
 * Everything that happens when somebody signs in: take what is here, take what
 * is theirs, and tell them what arrived.
 */
export async function syncOnSignIn(): Promise<void> {
  await pushEverything();
  const pulled = await pullEverything();
  if (pulled && pulled.playlists > 0) {
    toast(
      `${pulled.playlists} playlist${pulled.playlists === 1 ? '' : 's'} restored from your account.`,
      'ok',
      4500,
    );
  }
}

/**
 * The one write per session, on the way out.
 *
 * `visibilitychange` rather than `beforeunload`: on a phone a tab is very often
 * never "unloaded" at all, it is backgrounded and then killed, and `beforeunload`
 * simply does not fire. Hiding is the last moment anything is guaranteed to run.
 */
export function syncOnLeave(): () => void {
  const onHide = () => {
    if (document.visibilityState !== 'hidden') return;
    void pushEverything();
  };
  document.addEventListener('visibilitychange', onHide);
  return () => document.removeEventListener('visibilitychange', onHide);
}

/**
 * Signing out has to clear the device copy.
 *
 * Otherwise the next person to open this browser inherits the last one's
 * playlists and listening history — on a shared laptop that is somebody else's
 * private data sitting in plain sight.
 */
export function clearLocalAfterSignOut(): void {
  usePlayer.getState().set({ library: [] });
  try {
    localStorage.removeItem('mehfil.stats.v1');
    localStorage.removeItem('mehfil.songs.v1');
  } catch {
    /* nothing to do */
  }
}
