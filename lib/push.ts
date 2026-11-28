import { firebaseApp, firebaseEnabled } from '@/lib/firebase';

/**
 * NOTIFICATIONS IN THE BROWSER — asking, and being added to the list.
 *
 * A visitor who says yes gets the same messages the phone app gets: one topic,
 * `all`, which the server adds this browser's token to (see
 * `app/api/push/register`). No account, nothing stored about the person — the
 * token names a browser installation, not a human.
 *
 * ASKED FOR, NEVER SPRUNG. Nothing here runs on load: `enablePush` is called
 * from a button the visitor pressed. A site that pops the browser's permission
 * dialog at a stranger gets "block" and never gets asked again, which is worse
 * than not asking.
 *
 * Every failure is quiet and reversible: no service worker, no VAPID key, a
 * refused permission, an offline moment — all of them leave the page working
 * and the button where it was.
 */

const VAPID_KEY = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY ?? '';
const DONE_KEY = 'mehfil.push.registered.v1';
const TOPICS_KEY = 'mehfil.push.topics.v1';

/** Whether this build can ask at all — the key is a deploy-time setting. */
export const pushConfigured = Boolean(firebaseEnabled && VAPID_KEY);

export type PushState = 'unsupported' | 'off' | 'asking' | 'on' | 'blocked';

/** What the button should say, without asking the visitor anything. */
export function pushState(): PushState {
  if (typeof window === 'undefined' || !pushConfigured) return 'unsupported';
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission === 'granted' && readDone()) return 'on';
  return 'off';
}

function readDone(): boolean {
  try {
    return window.localStorage.getItem(DONE_KEY) === '1';
  } catch {
    return false; // private mode: ask again, which is harmless
  }
}

function writeDone(): void {
  try {
    window.localStorage.setItem(DONE_KEY, '1');
  } catch {
    /* storage is a convenience */
  }
}

/**
 * Ask, then register. Returns the state to draw afterwards.
 *
 * The service worker is Firebase's own file (`/firebase-messaging-sw.js`),
 * separate from the PWA's `sw.js` on purpose: the messaging SDK looks for that
 * exact scope, and a push handler living inside the offline worker would tie
 * two unrelated lifetimes together.
 */
export async function enablePush(): Promise<PushState> {
  if (pushState() === 'unsupported') return 'unsupported';
  try {
    const permission = await Notification.requestPermission();
    if (permission === 'denied') return 'blocked';
    if (permission !== 'granted') return 'off';

    // The worker is a static file and cannot read the environment, so the
    // public project values ride in its URL (see public/firebase-messaging-sw.js).
    const swUrl = `/firebase-messaging-sw.js?${new URLSearchParams({
      apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? '',
      authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? '',
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? '',
      senderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? '',
      appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? '',
    }).toString()}`;
    const registration = await navigator.serviceWorker.register(swUrl, {
      scope: '/firebase-cloud-messaging-push-scope',
    });
    const { getMessaging, getToken, isSupported } = await import('firebase/messaging');
    if (!(await isSupported())) return 'unsupported';
    const token = await getToken(getMessaging(await firebaseApp()), {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: registration,
    });
    if (!token) return 'off';

    if (!(await register(token))) return 'off';
    writeDone();
    return 'on';
  } catch {
    return 'off';
  }
}

function readTopics(): string[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(TOPICS_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((t) => typeof t === 'string') : [];
  } catch {
    return [];
  }
}

/** Tell the server who and where this browser is now, and what it had joined before. */
async function register(token: string): Promise<boolean> {
  const { usePlayer } = await import('@/store/player');
  const member = Boolean(usePlayer.getState().user);
  const res = await fetch('/api/push/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token, member, previous: readTopics() }),
    cache: 'no-store',
  });
  if (!res.ok) return false;
  const j = (await res.json().catch(() => null)) as { topics?: unknown } | null;
  try {
    window.localStorage.setItem(TOPICS_KEY, JSON.stringify(Array.isArray(j?.topics) ? j!.topics : []));
  } catch {
    /* storage is a convenience */
  }
  return true;
}

/**
 * Keep an ALREADY-subscribed browser's audience right: call after sign-in or
 * sign-out, and when somebody comes back to an open tab, so a message aimed at
 * members, or at a city, reaches who it should. Never asks for anything.
 */
export async function syncPush(): Promise<void> {
  if (pushState() !== 'on') return;
  try {
    const registration = await navigator.serviceWorker.getRegistration('/firebase-cloud-messaging-push-scope');
    if (!registration) return;
    const { getMessaging, getToken, isSupported } = await import('firebase/messaging');
    if (!(await isSupported())) return;
    const token = await getToken(getMessaging(await firebaseApp()), {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: registration,
    });
    if (token) await register(token);
  } catch {
    /* quiet: the next visit tries again */
  }
}
