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
import { usePlayer, type SavedList, type SongEntry } from '@/store/player';
import { mergeLibraries } from '@/lib/syncMerge';
import { blockedSignature } from '@/lib/blockedSync';
import {
  mergeDeviceStats,
  type Baseline,
  type DeviceDoc,
  type InsightsStats,
  type PlayEvent,
} from '@/lib/insights';
import { readPlayLog } from '@/lib/playLog';
import { getDeviceId } from '@/lib/deviceId';
import { EMPTY_PUSHED, fingerprintList, planPush, type PushedState } from '@/lib/syncPlan';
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

/**
 * Exported so `lib/jamRoom` shares this instance rather than starting a second
 * one — `initializeFirestore` throws on the second call, and the fallback path
 * would silently lose the offline cache for whichever got there second.
 */
export async function firestore() {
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
 * Drop `undefined` fields before a write. Firestore is not started with
 * `ignoreUndefinedProperties` (and the instance may be created by the stations
 * fetch first, so the setting can't be relied on), and it THROWS on any
 * `undefined` at any depth — so a song entry with no artist/art/like, or a
 * device doc with `since: undefined`, made the whole `setDoc` fail and the catch
 * swallowed it: liked/history/listening then silently never reached the account.
 * Plain data only — never pass a FieldValue sentinel (serverTimestamp) through
 * this; add those after.
 */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => stripUndefined(v)) as unknown as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, stripUndefined(v)]),
    ) as T;
  }
  return value;
}

/** What to do when the browser and the account both already hold playlists. */
export type MergeChoice = 'account' | 'device' | 'merge';

/**
 * A prompt the UI registers so sync can ASK, once, on a first sign-in where both
 * sides have a library — sync itself has no way to draw a dialog. Null (no UI
 * mounted, or a headless context) is treated as `merge`, the safe default that
 * never loses anything.
 */
let mergeChoicePrompt:
  | ((deviceCount: number, accountCount: number) => Promise<MergeChoice>)
  | null = null;

export function setMergeChoicePrompt(fn: typeof mergeChoicePrompt): void {
  mergeChoicePrompt = fn;
}

/**
 * What has already been sent up, per account, kept on the device.
 *
 * Per account on purpose: signing into a different account on the same browser
 * must not inherit the last one's idea of what the database already holds, or
 * the new account would never receive the playlists it is missing.
 */
const pushedKey = (id: string) => `mehfil.pushed.${id}`;

function readPushed(id: string): PushedState {
  try {
    const raw = localStorage.getItem(pushedKey(id));
    if (!raw) return EMPTY_PUSHED;
    const parsed = JSON.parse(raw) as PushedState;
    return parsed?.lists ? parsed : EMPTY_PUSHED;
  } catch {
    return EMPTY_PUSHED;
  }
}

function writePushed(id: string, state: PushedState): void {
  try {
    localStorage.setItem(pushedKey(id), JSON.stringify(state));
  } catch {
    /* storage full: the worst case is re-sending next time, not losing data */
  }
}

/**
 * Pushes everything this device knows up to the account, merging rather than
 * replacing.
 *
 * Run once when somebody signs in. A first sign-in on a device that has been
 * used as a guest for months is exactly the case that must not lose anything —
 * so playlists are merged by key, keeping whichever copy was played most
 * recently, and the listener's own names always win over a source's title.
 */
export async function pushEverything(force = false): Promise<number> {
  const id = uid();
  if (!firebaseEnabled || !id) return 0;

  const { library, deletedLists } = usePlayer.getState();
  const stats = readStats();
  const pushed = readPushed(id);
  const plan = planPush(
    library,
    stats as unknown as Record<string, unknown>,
    pushed,
    Date.now(),
    force,
    deletedLists,
  );

  /**
   * The whole point: no round trip at all when nothing moved. A tab hidden and
   * shown twenty times is one listener doing one thing, and the first version
   * of this rewrote the entire library each time.
   */
  if (plan.writes === 0) return 0;

  try {
    const { mod, db } = await firestore();
    const batch = mod.writeBatch(db);

    if (plan.totals) {
      batch.set(
        mod.doc(db, 'users', id),
        {
          profile: {
            name: usePlayer.getState().user?.name ?? '',
            email: usePlayer.getState().user?.email ?? '',
            lastSeenAt: mod.serverTimestamp(),
          },
          totals: plan.totals,
        },
        { merge: true },
      );
    }

    for (const entry of plan.lists) {
      batch.set(mod.doc(db, 'users', id, 'playlists', toDocId(entry.list)), entry, { merge: true });
    }

    for (const key of plan.remove) {
      batch.delete(mod.doc(db, 'users', id, 'playlists', toDocId(key)));
    }

    await batch.commit();
    // Only after it landed. Recording it first would mean a failed write was
    // never retried, and the account would silently fall behind for good.
    writePushed(id, plan.next);
    // Forget the tombstones now that the account no longer holds them.
    if (plan.remove.length) usePlayer.getState().clearDeletedLists(plan.remove);
    return plan.writes;
  } catch (error) {
    /**
     * Invisible to the listener by design — the device copy is untouched and
     * nothing they can do would help. Not invisible to us: swallowing this
     * completely is how a throw on the very first field hid a total sync
     * failure for days.
     */
    console.warn('[mehfil] could not send your library to your account', error);
    return 0;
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

    const pushed = readPushed(id);
    const state = usePlayer.getState();

    /**
     * THE ACCOUNT IS THE TRUTH — but only the first time it speaks on a device.
     *
     * Signing in for the first time here, into an account that already has a
     * library, means the account's copy replaces whatever this browser was
     * carrying as a guest. That is what makes signing in on a second phone show
     * the same shelf as the first, rather than the union of everything either
     * device has ever opened.
     *
     * On every later load it MERGES instead, and the difference matters: an
     * already signed-in listener who opens a playlist and closes the tab before
     * the next push is allowed to run would otherwise have it deleted by the
     * pull on their own next visit. Replacing is a first-contact rule, not a
     * standing one.
     */
    const firstContact = pushed.at === 0;
    const library = firstContact && remote.length > 0 ? remote : mergeLibraries(state.library, remote);
    state.set({ library });

    /**
     * What came back IS what the database holds, so record it as pushed —
     * otherwise the merge that follows a pull looks like sixty local changes
     * and sends the whole library straight back up again.
     */
    writePushed(id, {
      ...pushed,
      lists: Object.fromEntries(remote.map((e) => [e.list, fingerprintList(e)])),
      at: Date.now(),
    });

    // Totals are NO LONGER merged into local stats. Local stays this device's
    // own count; the account-wide figure is the frozen baseline plus every
    // device's slot (fetchCombinedInsights). Folding the account max back into
    // local here is exactly what would inflate this device's delta and
    // double-count on the next push — so it is deliberately gone.

    return { playlists: remote.length };
  } catch {
    return null;
  }
}

/** One read of what the account holds, WITHOUT touching the device copy. */
async function fetchRemote(): Promise<{ lists: SavedList[]; totals: Stats | null } | null> {
  const id = uid();
  if (!id) return null;
  try {
    const { mod, db } = await firestore();
    const [userSnap, listSnap] = await Promise.all([
      mod.getDoc(mod.doc(db, 'users', id)),
      mod.getDocs(mod.collection(db, 'users', id, 'playlists')),
    ]);
    const lists: SavedList[] = listSnap.docs.map((d) => ({
      ...(d.data() as SavedList),
      list: fromDocId(d.id),
    }));
    const totals = (userSnap.data()?.totals ?? null) as Stats | null;
    return { lists, totals };
  } catch {
    return null;
  }
}

/**
 * Record "this is exactly what the database holds", so the next push does not
 * mistake a freshly-adopted library for a stack of local changes and send it all
 * straight back up.
 */
function recordPushed(id: string, lists: SavedList[]): void {
  const pushed = readPushed(id);
  writePushed(id, {
    ...pushed,
    lists: Object.fromEntries(lists.map((e) => [e.list, fingerprintList(e)])),
    at: Date.now(),
  });
}

/** Delete the account's playlists — used only for an explicit "keep this device". */
async function deleteRemoteLists(id: string, lists: SavedList[]): Promise<void> {
  if (lists.length === 0) return;
  try {
    const { mod, db } = await firestore();
    const batch = mod.writeBatch(db);
    for (const entry of lists) {
      batch.delete(mod.doc(db, 'users', id, 'playlists', toDocId(entry.list)));
    }
    await batch.commit();
  } catch (error) {
    console.warn('[mehfil] could not clear account lists', error);
  }
}

/**
 * SONGS — play history + liked, synced as ONE document (`users/{uid}/data/songs`),
 * the exact shape and location the mobile app uses, so the two share a listening
 * history and Liked Songs across devices. Merging is a pure union (newest play
 * wins, a like on either device sticks — see the store's `mergeSongs`), so unlike
 * the library it needs no "account vs device" choice.
 */
const songsPushedKey = (id: string) => `mehfil.songs.pushed.${id}`;

/** The blocklist's share of the "has anything changed?" question. Without it
 *  a block made with no song played since would never reach the account. */
function blockedPrint(): string {
  return blockedSignature(usePlayer.getState().blockedLog);
}

function songsFingerprint(entries: SongEntry[]): string {
  // Includes r (the history-removal tombstone) so removing a song from history
  // changes the summary and the push isn't skipped as "unchanged".
  return entries
    .map((e) => `${e.v}:${e.p ?? 0}:${e.l ?? 0}:${e.r ?? 0}`)
    .sort()
    .join('|');
}

export async function pushSongs(force = false): Promise<boolean> {
  const id = uid();
  if (!firebaseEnabled || !id) return false;
  const print = `${songsFingerprint(Object.values(usePlayer.getState().songs))}|${blockedPrint()}`;
  try {
    if (!force && localStorage.getItem(songsPushedKey(id)) === print) return false; // unchanged
    const { mod, db } = await firestore();
    const ref = mod.doc(db, 'users', id, 'data', 'songs');
    // READ-MERGE-WRITE, never a blind overwrite. Another device may have written
    // a like or unlike we have not pulled yet; writing our local set straight
    // over the top would resurrect a song it just removed — the "unliked song
    // comes back after sync" bug. Fold the remote in first (same rule as
    // pullSongs and mergeSongs: newest play wins, latest like/unlike wins), so
    // the most recent action on either device survives no matter who writes last.
    // ponytail: a tiny read->write window remains; a runTransaction would close
    // it fully but also disables offline write queueing — upgrade only if a real
    // simultaneous two-device collision ever shows up.
    const snap = await mod.getDoc(ref);
    const data = snap.data();
    const remote = data?.entries;
    if (Array.isArray(remote)) usePlayer.getState().mergeSongs(remote as SongEntry[]);
    // The blocklist rides in this same document — one read, one write — and
    // takes the same read-merge-write care: another device may have lifted a
    // block we have not pulled, and writing ours over the top would put it
    // straight back.
    usePlayer.getState().mergeBlocked(data?.blocked);
    const merged = Object.values(usePlayer.getState().songs);
    const blocked = usePlayer.getState().blockedLog;
    await mod.setDoc(ref, {
      entries: stripUndefined(merged),
      blocked: { songs: blocked.songs, artists: blocked.artists },
      updatedAt: mod.serverTimestamp(),
    });
    localStorage.setItem(songsPushedKey(id), `${songsFingerprint(merged)}|${blockedPrint()}`);
    return true;
  } catch (error) {
    console.warn('[mehfil] could not send your songs to your account', error);
    return false;
  }
}

export async function pullSongs(): Promise<void> {
  const id = uid();
  if (!firebaseEnabled || !id) return;
  try {
    const { mod, db } = await firestore();
    const snap = await mod.getDoc(mod.doc(db, 'users', id, 'data', 'songs'));
    const data = snap.data();
    // Blocks first: a song the account says is blocked should be blocked here
    // before anything can pick it to play.
    usePlayer.getState().mergeBlocked(data?.blocked);
    const raw = data?.entries;
    if (!Array.isArray(raw)) return;
    usePlayer.getState().mergeSongs(raw as SongEntry[]);
  } catch (error) {
    console.warn('[mehfil] could not read your account songs', error);
  }
}

/**
 * PER-DEVICE LISTENING — combined across a listener's devices.
 *
 * Totals used to merge by MAX, so time on a phone and a laptop never added up,
 * and the play patterns came from a device-local log that never synced. Each
 * device now writes its own slot at `users/{uid}/devices/{deviceId}`: its delta
 * since a frozen historical baseline, plus its capped play log. The account view
 * (fetchCombinedInsights) is `baseline + Σ deltas`, with the logs unioned — exact
 * for everything new, never double-counted on re-sync. See lib/insights
 * mergeDeviceStats for the model and why the baseline is frozen once.
 */
const deviceStatsPushedKey = (id: string) => `mehfil.deviceStats.pushed.${id}`;
const deviceBaseKey = (id: string) => `mehfil.deviceBase.${id}`;

/**
 * This device's own totals at the moment it began per-device counting, frozen
 * once. Its delta since (current stats minus this) is what the device adds on
 * top of the baseline — so the shared history the baseline already holds is
 * never counted twice.
 */
function readDeviceBase(id: string): { seconds: number; songs: number } {
  try {
    const raw = localStorage.getItem(deviceBaseKey(id));
    if (raw) {
      const p = JSON.parse(raw) as { seconds?: number; songs?: number };
      return { seconds: Number(p.seconds) || 0, songs: Number(p.songs) || 0 };
    }
  } catch {
    /* fall through to freeze a fresh base */
  }
  const s = readStats();
  const base = { seconds: s.seconds, songs: s.songs };
  try {
    localStorage.setItem(deviceBaseKey(id), JSON.stringify(base));
  } catch {
    /* storage disabled — base defaults to current stats, i.e. delta ~0 */
  }
  return base;
}

/**
 * The account's historical floor, frozen ONCE. The old `totals` were merged by
 * MAX across devices, so every synced device holds roughly the same inflated
 * number and summing them would multiply it. Freezing that number once, and
 * counting only per-device deltas afterwards, gives an exact combined total
 * going forward. Guarded on the field being absent so the first device to run
 * this writes it and no other overwrites it.
 */
async function ensureBaseline(
  mod: typeof import('firebase/firestore'),
  db: Db,
  id: string,
): Promise<Baseline> {
  const ref = mod.doc(db, 'users', id);
  const snap = await mod.getDoc(ref);
  const existing = snap.data()?.baseline as Baseline | undefined;
  if (existing && typeof existing.seconds === 'number') return existing;

  const totals = (snap.data()?.totals ?? null) as Stats | null;
  const local = readStats();
  const since = Math.min(local.since || Infinity, totals?.since || Infinity);
  const baseline: Baseline = {
    seconds: Math.max(local.seconds, totals?.seconds ?? 0),
    songs: Math.max(local.songs, totals?.songs ?? 0),
    days: Math.max(local.days, totals?.days ?? 0),
    since: since === Infinity ? 0 : since,
    migratedAt: Date.now(),
  };
  await mod.setDoc(ref, { baseline }, { merge: true });
  return baseline;
}

/**
 * TEXT SIZE — the listener's own display preference (Smaller/Normal/Large/
 * Larger), stored as a plain `textScale` field on the account doc so it follows
 * them between the website and the app: set it once, not again on every device.
 * The Flutter app reads/writes the same field. Fail-open — a guest or a hiccup
 * just keeps the browser's local choice.
 */
export async function pushTextScale(scale: number): Promise<void> {
  const id = uid();
  if (!firebaseEnabled || !id) return;
  try {
    const { mod, db } = await firestore();
    await mod.setDoc(mod.doc(db, 'users', id), { textScale: scale }, { merge: true });
  } catch {
    /* stays local */
  }
}

export async function pullTextScale(): Promise<number | null> {
  const id = uid();
  if (!firebaseEnabled || !id) return null;
  try {
    const { mod, db } = await firestore();
    const snap = await mod.getDoc(mod.doc(db, 'users', id));
    const v = snap.data()?.textScale;
    return typeof v === 'number' ? v : null;
  } catch {
    return null;
  }
}

/**
 * ONBOARDING TASTE — the picked genres + artists, stored under the account
 * doc's `taste` field so a fresh install / the app starts personalized. Same
 * shape the Flutter app reads/writes. Fail-open — a guest keeps it local.
 */
export type Taste = { genres: string[]; artists: string[] };

export async function pushTaste(taste: Taste): Promise<void> {
  const id = uid();
  if (!firebaseEnabled || !id) return;
  try {
    const { mod, db } = await firestore();
    await mod.setDoc(mod.doc(db, 'users', id), { taste }, { merge: true });
  } catch {
    /* stays local */
  }
}

export async function pullTaste(): Promise<Taste | null> {
  const id = uid();
  if (!firebaseEnabled || !id) return null;
  try {
    const { mod, db } = await firestore();
    const snap = await mod.getDoc(mod.doc(db, 'users', id));
    const t = snap.data()?.taste;
    if (!t || typeof t !== 'object') return null;
    const genres = Array.isArray(t.genres) ? t.genres.filter((x: unknown) => typeof x === 'string') : [];
    const artists = Array.isArray(t.artists) ? t.artists.filter((x: unknown) => typeof x === 'string') : [];
    if (!genres.length && !artists.length) return null;
    return { genres, artists };
  } catch {
    return null;
  }
}

export type RecentArtist = { name: string; art?: string };

/**
 * The artists the listener has opened/searched → the account, so the "Artists
 * for you" row follows them across devices. Same user-doc field both apps read.
 */
export async function pushRecentArtists(items: RecentArtist[]): Promise<void> {
  const id = uid();
  if (!firebaseEnabled || !id) return;
  try {
    const { mod, db } = await firestore();
    const recentArtists = items.map((a) => (a.art ? { name: a.name, art: a.art } : { name: a.name }));
    await mod.setDoc(mod.doc(db, 'users', id), { recentArtists }, { merge: true });
  } catch {
    /* stays local */
  }
}

export async function pullRecentArtists(): Promise<RecentArtist[] | null> {
  const id = uid();
  if (!firebaseEnabled || !id) return null;
  try {
    const { mod, db } = await firestore();
    const snap = await mod.getDoc(mod.doc(db, 'users', id));
    const list = snap.data()?.recentArtists;
    if (!Array.isArray(list)) return null;
    const out: RecentArtist[] = [];
    for (const e of list) {
      const name = typeof e?.name === 'string' ? e.name.trim() : '';
      if (!name) continue;
      out.push(typeof e.art === 'string' ? { name, art: e.art } : { name });
    }
    return out.length ? out : null;
  } catch {
    return null;
  }
}

function deviceStatsFingerprint(dSeconds: number, dSongs: number, events: PlayEvent[]): string {
  return `${dSeconds}:${dSongs}:${events.length}:${events[events.length - 1]?.ts ?? 0}`;
}

/**
 * Send THIS device's listening — its delta since the baseline, plus its capped
 * play log — to its own slot. One write, on the same cadence as songs, never per
 * play. Skips itself when nothing changed unless forced.
 */
export async function pushDeviceStats(force = false): Promise<boolean> {
  const id = uid();
  if (!firebaseEnabled || !id) return false;
  const s = readStats();
  const base = readDeviceBase(id);
  const events = readPlayLog();
  const dSeconds = Math.max(0, s.seconds - base.seconds);
  const dSongs = Math.max(0, s.songs - base.songs);
  const print = deviceStatsFingerprint(dSeconds, dSongs, events);
  try {
    if (!force && localStorage.getItem(deviceStatsPushedKey(id)) === print) return false;
    const { mod, db } = await firestore();
    await ensureBaseline(mod, db, id);
    const doc: DeviceDoc = {
      dSeconds,
      dSongs,
      since: s.since || undefined,
      events,
      platform: 'web',
      version: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || 'dev',
    };
    await mod.setDoc(mod.doc(db, 'users', id, 'devices', getDeviceId()), {
      ...stripUndefined(doc),
      updatedAt: mod.serverTimestamp(),
    });
    localStorage.setItem(deviceStatsPushedKey(id), print);
    return true;
  } catch (error) {
    console.warn("[mehfil] could not send this device's listening to your account", error);
    return false;
  }
}

/**
 * The account's combined listening + unioned play log, across every device.
 * Insights and the Recap use this when signed in; a guest, or a read that fails
 * offline, falls back to this browser's own stats and log.
 */
export async function fetchCombinedInsights(): Promise<{
  stats: InsightsStats;
  events: PlayEvent[];
} | null> {
  const id = uid();
  if (!firebaseEnabled || !id) return null;
  try {
    const { mod, db } = await firestore();
    // The SERVER's answer when it can be had. A plain read falls back to this
    // browser's cache without saying so — and the cache includes this browser's
    // own unsent writes, so a device cut off from Firestore would show an
    // account total the account never received. Server first; the cache only
    // when the server is unreachable (still a fair offline view).
    const userRef = mod.doc(db, 'users', id);
    const devRef = mod.collection(db, 'users', id, 'devices');
    const [userSnap, devSnap] = await Promise.all([
      mod.getDocFromServer(userRef),
      mod.getDocsFromServer(devRef),
    ]).catch(() => Promise.all([mod.getDoc(userRef), mod.getDocs(devRef)]));
    const baseline = (userSnap.data()?.baseline ?? null) as Baseline | null;
    const docs = devSnap.docs.map((d) => d.data() as DeviceDoc);
    // No baseline yet (the first push on any device writes it) — fall back to the
    // account totals so a figure still shows in the meantime.
    const totals = (userSnap.data()?.totals ?? null) as Stats | null;
    const bl: Baseline = baseline ?? {
      seconds: totals?.seconds ?? 0,
      songs: totals?.songs ?? 0,
      days: totals?.days ?? 0,
      since: totals?.since ?? 0,
      migratedAt: Date.now(),
    };
    return mergeDeviceStats(bl, docs);
  } catch {
    return null;
  }
}

/**
 * Everything that happens when somebody signs in.
 *
 * READ BEFORE WRITING: reading first lets the account win when it has something
 * to say, and lets a guest's shelf become the account's when it does not. The
 * four cases:
 *  • account empty            → this browser's library becomes the account's.
 *  • this browser empty       → the account's library lands here.
 *  • already linked here      → merge silently (a list opened-then-closed before
 *                               its push must not be deleted by the pull).
 *  • BOTH have playlists, first time here → ASK once (keep both / account / this
 *    browser). There is no correct automatic answer, so it is the listener's.
 */
export async function syncOnSignIn(): Promise<void> {
  const id = uid();
  if (!firebaseEnabled || !id) return;

  // Songs are a pure union and independent of the library merge choice, so
  // reconcile them up front — this device keeps whatever the account already has.
  await pullSongs();
  await pushSongs(true);
  // This device's listening slot, so the combined figure includes it at once.
  await pushDeviceStats(true);

  // Text size follows the listener across the website and the app: adopt the
  // account's choice, or seed it from this browser when the account has none.
  const remoteScale = await pullTextScale();
  if (remoteScale != null) {
    usePlayer.getState().set({ textScale: remoteScale });
  } else if (usePlayer.getState().textScale !== 1) {
    await pushTextScale(usePlayer.getState().textScale);
  }

  // Onboarding taste follows the listener too: adopt the account's, or seed it
  // from this browser when the account has none.
  const remoteTaste = await pullTaste();
  if (remoteTaste) {
    usePlayer.getState().set({ taste: remoteTaste, tasteSeen: true });
  } else {
    const t = usePlayer.getState().taste;
    if (t && (t.genres.length || t.artists.length)) await pushTaste(t);
  }

  // Recently-opened artists follow the listener too: merge the account's with
  // this browser's (local-first, deduped by name, capped 12), then push the
  // union back so both converge.
  const remoteArtists = await pullRecentArtists();
  if (remoteArtists) {
    const local = usePlayer.getState().recentArtists;
    const seen = new Set<string>();
    const merged: RecentArtist[] = [];
    for (const a of [...local, ...remoteArtists]) {
      const key = a.name.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      merged.push(a);
      if (merged.length >= 12) break;
    }
    usePlayer.getState().set({ recentArtists: merged });
    await pushRecentArtists(merged);
  } else {
    const local = usePlayer.getState().recentArtists;
    if (local.length) await pushRecentArtists(local);
  }

  const remote = await fetchRemote();
  if (!remote) return;

  const state = usePlayer.getState();
  const local = state.library;
  const firstContact = readPushed(id).at === 0;
  const localHas = local.length > 0;
  const remoteHas = remote.lists.length > 0;

  let choice: MergeChoice;
  if (!remoteHas) choice = 'device';
  else if (!localHas) choice = 'account';
  else if (!firstContact) choice = 'merge';
  else choice = mergeChoicePrompt ? await mergeChoicePrompt(local.length, remote.lists.length) : 'merge';

  const restored = (n: number) =>
    toast(`${n} playlist${n === 1 ? '' : 's'} restored from your account.`, 'ok', 4500);

  if (choice === 'account') {
    // The browser shows the account, exactly. Device-only lists are set aside.
    state.set({ library: remote.lists });
    recordPushed(id, remote.lists);
    // Totals are not folded into local — see the note in the adopt path above.
    restored(remote.lists.length);
    return;
  }

  if (choice === 'device') {
    // The account becomes this browser: wipe its lists, then send this one's.
    await deleteRemoteLists(id, remote.lists);
    writePushed(id, EMPTY_PUSHED); // force a full push next
    await pushEverything(true);
    return;
  }

  // merge — the union, keeping both sides.
  state.set({ library: mergeLibraries(local, remote.lists) });
  recordPushed(id, remote.lists);
  // Totals are not folded into local — see the note in the adopt path above.
  await pushEverything(true); // send the difference back up
  if (remoteHas) restored(remote.lists.length);
}

/**
 * The one write per session, on the way out.
 *
 * `visibilitychange` rather than `beforeunload`: on a phone a tab is very often
 * never "unloaded" at all, it is backgrounded and then killed, and `beforeunload`
 * simply does not fire. Hiding is the last moment anything is guaranteed to run.
 */
/**
 * SYNC ON DEMAND — the button, not the schedule.
 *
 * Everything else here runs on its own: on sign-in, on the way out of the page,
 * once a day. That is the right default and it is why the web had no button at
 * all, but it leaves no way to answer "has this actually saved?" before closing
 * a laptop — which the app answers with one tap, so the web should too.
 *
 * Push before pull, both forced, exactly as the app does it: the count that
 * comes back is what THIS browser had to send, which is the only number that
 * says whether it was behind. -1 for "not signed in", so the caller can say so
 * rather than claiming success.
 */
export async function syncNow(): Promise<number> {
  const id = uid();
  if (!firebaseEnabled || !id) return -1;
  const lists = await pushEverything(true);
  const songs = (await pushSongs(true)) ? 1 : 0;
  await pushDeviceStats(true);
  await pullEverything();
  await pullSongs();
  return lists + songs;
}

export function syncOnLeave(): () => void {
  const onHide = () => {
    if (document.visibilityState !== 'hidden') return;
    // Not forced: `planPush` skips entirely when nothing changed, and rate
    // limits the rest. Hiding a tab is not, by itself, news.
    void pushEverything();
    void pushSongs(); // skips itself when the fingerprint is unchanged
    void pushDeviceStats(); // same: only writes when this device's listening moved
  };
  document.addEventListener('visibilitychange', onHide);
  return () => document.removeEventListener('visibilitychange', onHide);
}

/** Remembers the last day a full reconcile ran, so it runs at most once a day. */
const DAILY_KEY = 'mehfil.dailySync';

/**
 * A once-a-day reconcile, run opportunistically when the page is opened or
 * brought to the foreground after `hour` o'clock — NOT a timer.
 *
 * `syncOnLeave` already sends this device's changes up on tab-hide; what a long-
 * lived or returning session misses is the OTHER devices' changes, which only a
 * pull brings. Doing it at most once a day keeps well inside the free tier (a
 * pull is a handful of reads) while a laptop left open for a week still catches
 * up. The push first is almost always a no-op (`planPush` skips when nothing
 * moved); it is there so a day's local edits aren't held hostage to the pull.
 */
export async function maybeDailySync(hour = 3): Promise<void> {
  const id = uid();
  if (!firebaseEnabled || !id) return;
  try {
    const last = Number(localStorage.getItem(DAILY_KEY) ?? 0);
    const now = new Date();
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour).getTime();
    if (now.getTime() < target || last >= target) return;
    await pushEverything();
    await pullEverything();
    await pushSongs();
    await pullSongs();
    await pushDeviceStats();
    localStorage.setItem(DAILY_KEY, String(now.getTime()));
  } catch {
    /* a missed daily reconcile is harmless — the next open catches it */
  }
}

/**
 * Signing out has to clear the device copy.
 *
 * Otherwise the next person to open this browser inherits the last one's
 * playlists and listening history — on a shared laptop that is somebody else's
 * private data sitting in plain sight.
 */
export function clearLocalAfterSignOut(): void {
  const id = uid();
  usePlayer.getState().set({ library: [], songs: {} });
  try {
    localStorage.removeItem('mehfil.stats.v1');
    localStorage.removeItem('mehfil.songs.v1');
    // The play log (Insights/Recap + this device's listening slot) is private
    // too — without this the next person to sign in on a shared browser
    // inherited it, and pushDeviceStats then sent their events to the new
    // account, exposing one listener's history and corrupting the other's.
    localStorage.removeItem('mehfil.playlog.v1');
    localStorage.removeItem(DAILY_KEY);
    // The records of what was pushed go too, or signing back in would think the
    // database already has a library / songs this device has just forgotten.
    if (id) localStorage.removeItem(pushedKey(id));
    if (id) localStorage.removeItem(songsPushedKey(id));
    // The frozen per-device baseline and its pushed fingerprint are per account;
    // clearing them stops the old user's baseline leaking into the next one.
    if (id) localStorage.removeItem(deviceBaseKey(id));
    if (id) localStorage.removeItem(deviceStatsPushedKey(id));
  } catch {
    /* nothing to do */
  }
}
