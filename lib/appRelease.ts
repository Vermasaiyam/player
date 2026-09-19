/**
 * HAS THIS LISTENER GOT THE ANDROID APP, AND IS IT THE CURRENT BUILD?
 *
 * A web page cannot look at a phone and see what is installed on it — there is
 * no browser API for that worth trusting (`getInstalledRelatedApps` needs
 * Digital Asset Links, which this domain's redirect breaks, and it never
 * reports a version anyway). So the app answers for itself: every signed-in
 * device already writes its own slot at `users/{uid}/devices/{deviceId}` for
 * combined Insights, and that slot carries `platform`, `version` and `build`.
 * Reading it tells us, for an ACCOUNT rather than a handset, whether the app
 * exists and which build it is on.
 *
 * What follows from that, on an Android phone:
 *   • no Android slot        → offer the app (the guest case too — a signed-out
 *                              visitor is indistinguishable from a new one).
 *   • a slot, behind latest  → offer the update, with the APK the app itself
 *                              updates from.
 *   • a slot, up to date     → say nothing. Nagging somebody to install what
 *                              they are already running is the whole bug.
 *
 * Fails quiet in every direction: an unreachable Firestore or GitHub leaves the
 * plain "get the app" offer, which is what the site did before any of this.
 */

import type { DeviceDoc } from '@/lib/insights';

/** The newest published build, from the same manifest the app updates against. */
export type Latest = { versionCode: number; versionName: string; apkUrl: string | null };

/** What an account's best Android device slot says is installed. */
export type Installed = { build: number; version: string };

/**
 * A device slot as this module needs it: `updatedAt` already flattened to
 * milliseconds, because a Firestore Timestamp is not a plain value.
 */
export type DeviceSlot = Pick<DeviceDoc, 'platform' | 'version'> & {
  build?: string | number;
  at: number;
};

/**
 * A slot older than this is not evidence of anything. The app rewrites its slot
 * whenever its listening or its version moves, so a long silence means the app
 * was uninstalled, signed out of, or abandoned — and in all three cases the
 * right thing is to offer it again rather than hide the offer forever.
 */
export const STALE_MS = 60 * 24 * 60 * 60 * 1000; // 60 days

/**
 * The Android install to judge against: the FURTHEST AHEAD of an account's
 * Android devices, not the most recently seen.
 *
 * Whichever phone is in the hand right now is unknowable from here, so the
 * conservative read is the right one — with a current phone and an old tablet
 * on the account, "you are up to date" is a harmless silence and "please
 * update" would be a nag aimed at the wrong device.
 */
export function androidInstall(slots: DeviceSlot[], now: number): Installed | null {
  let best: Installed | null = null;
  for (const slot of slots) {
    if (slot.platform !== 'android') continue;
    if (!(now - slot.at < STALE_MS)) continue; // also skips a missing/NaN date
    const build = Number(slot.build ?? 0);
    const found = { build: Number.isFinite(build) && build > 0 ? build : 0, version: slot.version ?? '' };
    if (!best || found.build > best.build) best = found;
  }
  return best;
}

/**
 * Is what they have behind what is published?
 *
 * By build number where there is one — that is the CI run number, monotonic,
 * and the same comparison the app's own updater makes. Where there is not (a
 * slot written by a build older than the field), fall back to the version NAME
 * being different: every CI build reuses the name and only moves the number, so
 * an equal name can never produce a false "update available".
 */
export function needsUpdate(installed: Installed, latest: Latest): boolean {
  if (installed.build > 0) return latest.versionCode > installed.build;
  return Boolean(latest.versionName) && installed.version !== latest.versionName;
}

/** What, if anything, the Android bar should offer. */
export type AppOffer =
  | { kind: 'get' }
  | { kind: 'update'; versionName: string; apkUrl: string | null }
  | null;

let latestOnce: Promise<Latest | null> | null = null;

/** The published build. One request per page load, whatever asks. */
export function fetchLatest(): Promise<Latest | null> {
  latestOnce ??= (async () => {
    try {
      const res = await fetch('/api/app-version', { signal: AbortSignal.timeout(7000) });
      if (!res.ok) return null;
      const data = (await res.json()) as Latest | null;
      return data && Number.isFinite(data.versionCode) ? data : null;
    } catch {
      return null;
    }
  })();
  return latestOnce;
}

/** This account's Android device slots. Null when there is nobody to ask about. */
async function installedAndroid(uid: string): Promise<Installed | null> {
  try {
    const { firestore } = await import('@/lib/sync');
    const { mod, db } = await firestore();
    const snap = await mod.getDocs(mod.collection(db, 'users', uid, 'devices'));
    const slots: DeviceSlot[] = snap.docs.map((d) => {
      const data = d.data() as DeviceDoc & { build?: string; updatedAt?: { toMillis?: () => number } };
      return {
        platform: data.platform,
        version: data.version,
        build: data.build,
        at: data.updatedAt?.toMillis?.() ?? 0,
      };
    });
    return androidInstall(slots, Date.now());
  } catch {
    return null;
  }
}

/**
 * The whole decision, for the Android bar to render. Signed out, or unable to
 * read, lands on "get" — the offer this site has always made.
 */
export async function appOffer(): Promise<AppOffer> {
  // Imported here rather than at the top so the rules above stay loadable by
  // the test runner, which does not know this project's `@/` alias.
  const [{ usePlayer }, { firebaseEnabled }] = await Promise.all([
    import('@/store/player'),
    import('@/lib/firebase'),
  ]);
  const uid = usePlayer.getState().user?.uid ?? null;
  const installed = firebaseEnabled && uid ? await installedAndroid(uid) : null;
  if (!installed) return { kind: 'get' };
  const latest = await fetchLatest();
  if (!latest || !needsUpdate(installed, latest)) return null;
  return { kind: 'update', versionName: latest.versionName, apkUrl: latest.apkUrl };
}
