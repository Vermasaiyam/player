/**
 * Signing in. Google, or an email and password.
 *
 * The SDK is imported lazily, like everything else Firebase here: a listener who
 * never signs in should not download an auth library. Nothing in this file may
 * be on the path between pressing play and hearing sound.
 *
 * SIGN-IN IS AN UPGRADE, NEVER A GATE. Every feature that worked without an
 * account keeps working without one.
 */

import { firebaseApp, firebaseEnabled, setSignedIn, track as logEvent } from '@/lib/firebase';
import { authMessage, isCancelled } from '@/lib/authErrors';
import { pushEverything, pushSongs } from '@/lib/sync';
import { toast } from '@/lib/toast';
import { usePlayer } from '@/store/player';

export type Account = {
  uid: string;
  name: string;
  email: string;
  photo: string | null;
  /** True once the account can sign in with email+password (not Google only). */
  hasPassword: boolean;
};

type AuthModule = typeof import('firebase/auth');

let authPromise: Promise<{ mod: AuthModule; auth: ReturnType<AuthModule['getAuth']> }> | null = null;

/**
 * Nothing in sign-in may hang silently.
 *
 * Every await below talks to a network the listener does not control, and a
 * promise that never settles leaves the button spinning with no explanation —
 * strictly worse than an error, because there is nothing to act on. So the
 * whole thing is raced against a clock and a timeout is reported as one.
 */
const TIMEOUT_MS = 15_000;

function withTimeout<T>(work: Promise<T>): Promise<T> {
  return Promise.race([
    work,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject({ code: 'auth/network-request-failed' }), TIMEOUT_MS),
    ),
  ]);
}

async function auth() {
  if (!authPromise) {
    authPromise = (async () => {
      const mod = await import('firebase/auth');
      const instance = mod.getAuth(await firebaseApp());
      /**
       * NOT awaited, and that is the point.
       *
       * `setPersistence` was awaited here to ask for local persistence
       * explicitly. It is already the default, so the call bought nothing — and
       * when it does not settle (a browser refusing IndexedDB will do exactly
       * that) EVERY sign-in hangs forever with no error and no toast, because
       * nothing downstream ever runs. Which is what production did.
       *
       * Asked for without being waited on: if it works, good; if it never
       * answers, sign-in is unaffected.
       */
      void mod.setPersistence(instance, mod.browserLocalPersistence).catch(() => {});
      return { mod, auth: instance };
    })();
  }
  return authPromise;
}

const toAccount = (user: {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
  providerData?: { providerId: string }[];
}): Account => ({
  uid: user.uid,
  // Somebody who signed up with an email has no display name; the part before
  // the @ is a better greeting than "there".
  name: user.displayName || (user.email ? user.email.split('@')[0] : 'friend'),
  email: user.email ?? '',
  photo: user.photoURL,
  hasPassword: (user.providerData ?? []).some((p) => p.providerId === 'password'),
});

/**
 * Starts watching the session and keeps the store in step with it.
 *
 * Called once at boot. `authReady` matters as much as `user`: until Firebase
 * has restored a session there is no way to tell a signed-out visitor from one
 * whose session is still loading, and showing "Sign in" to somebody already
 * signed in — for the half second before it corrects itself — is the kind of
 * flicker that makes an app feel unreliable.
 */
let watching = false;

export function watchAuth(): void {
  // Once per page: the player starts it on the home page, and the admin pages —
  // which have no player — start it themselves. A second call must not stack a
  // second listener.
  if (watching) return;
  watching = true;
  if (!firebaseEnabled || typeof window === 'undefined') {
    usePlayer.getState().set({ authReady: true });
    return;
  }

  void (async () => {
    try {
      const { mod, auth: instance } = await auth();
      mod.onAuthStateChanged(instance, (user) => {
        usePlayer.getState().set({
          user: user ? toAccount(user) : null,
          authReady: true,
        });
        setSignedIn(!!user); // segment guests vs signed-in in Analytics
        // Signed in specifically to join a jam they opened a link/QR for → do it
        // now. Lazy import so auth stays free of the actions/engine graph.
        const pending = usePlayer.getState().jamPendingJoin;
        if (user && pending) {
          void import('@/lib/actions').then((m) => m.joinJam(pending));
        }
      });
    } catch {
      // No auth available is the same as signed out — the app is fully usable.
      usePlayer.getState().set({ authReady: true });
    }
  })();
}

/** Shared ending for every sign-in route. */
function welcome(account: Account, isNew: boolean): void {
  logEvent(isNew ? 'sign_up' : 'login', {});
  toast(
    isNew
      ? `Welcome to Mehfil, ${account.name}. Your playlists will follow you from now on.`
      : `Welcome back, ${account.name}.`,
    'ok',
    4500,
  );
}

export async function signInWithGoogle(): Promise<boolean> {
  try {
    const { mod, auth: instance } = await withTimeout(auth());
    const provider = new mod.GoogleAuthProvider();
    // Always ask which account. Silently reusing the one Google happens to be
    // signed into is how people end up in the wrong account on a shared laptop.
    provider.setCustomParameters({ prompt: 'select_account' });

    const result = await mod.signInWithPopup(instance, provider);
    const isNew = result.user.metadata.creationTime === result.user.metadata.lastSignInTime;
    welcome(toAccount(result.user), isNew);
    return true;
  } catch (error) {
    // A failed setup must not be cached, or one bad attempt breaks sign-in for
    // the rest of the session.
    authPromise = null;
    if (!isCancelled(error)) toast(authMessage(error), 'bad');
    return false;
  }
}

export async function signUpWithEmail(email: string, password: string): Promise<boolean> {
  try {
    const { mod, auth: instance } = await withTimeout(auth());
    const result = await withTimeout(mod.createUserWithEmailAndPassword(instance, email.trim(), password));
    welcome(toAccount(result.user), true);
    return true;
  } catch (error) {
    authPromise = null;
    toast(authMessage(error), 'bad');
    return false;
  }
}

export async function signInWithEmail(email: string, password: string): Promise<boolean> {
  try {
    const { mod, auth: instance } = await withTimeout(auth());
    const result = await withTimeout(mod.signInWithEmailAndPassword(instance, email.trim(), password));
    welcome(toAccount(result.user), false);
    return true;
  } catch (error) {
    authPromise = null;
    toast(authMessage(error), 'bad');
    return false;
  }
}

export async function sendReset(email: string): Promise<boolean> {
  try {
    const { mod, auth: instance } = await withTimeout(auth());
    await withTimeout(mod.sendPasswordResetEmail(instance, email.trim()));
    /**
     * Said the same way whether or not the account exists — confirming which
     * emails are registered is exactly what Firebase avoids doing elsewhere,
     * and it would be odd to give it away here.
     */
    toast('If there is an account with that email, a reset link is on its way.', 'ok', 6000);
    return true;
  } catch (error) {
    authPromise = null;
    toast(authMessage(error), 'bad');
    return false;
  }
}

/**
 * Add an email+password to a Google-signed-in account, so it can ALSO sign in
 * with email and password. Links a credential to the SAME account (the account's
 * own Google email) — it does not create a second account. A recent login may be
 * required; if so, a Google re-auth popup runs first, then the link retries.
 */
export async function linkPassword(password: string): Promise<boolean> {
  try {
    const { mod, auth: instance } = await withTimeout(auth());
    const user = instance.currentUser;
    const email = user?.email;
    if (!user || !email) {
      toast('Sign in first, then set a password.', 'bad');
      return false;
    }
    if (password.trim().length < 6) {
      toast('Pick a longer password — at least six characters.', 'bad');
      return false;
    }
    const cred = mod.EmailAuthProvider.credential(email, password);
    try {
      await withTimeout(mod.linkWithCredential(user, cred));
    } catch (error) {
      if ((error as { code?: string }).code === 'auth/requires-recent-login') {
        const provider = new mod.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        await mod.reauthenticateWithPopup(user, provider);
        await withTimeout(mod.linkWithCredential(user, cred));
      } else {
        throw error;
      }
    }
    // Reflect the new provider so the "Set a password" option hides.
    usePlayer.getState().set({ user: toAccount(instance.currentUser ?? user) });
    logEvent('link_password', {});
    toast('Password set. You can now sign in with your email too.', 'ok', 6000);
    return true;
  } catch (error) {
    authPromise = null;
    if (!isCancelled(error)) toast(authMessage(error), 'bad');
    return false;
  }
}

export async function signOutOfMehfil(): Promise<void> {
  /**
   * Send this session's last changes up BEFORE signing out, while the account is
   * still ours to write to. Without this, a playlist saved or removed since the
   * last push is lost on the way out — `syncOnLeave` only fires on tab-hide, and
   * signing out is not that. Forced, because this is the final chance. A failed
   * push must never trap someone signed in, so its error is swallowed.
   */
  try {
    await pushEverything(true);
    await pushSongs(true);
  } catch {
    /* the sign-out proceeds regardless */
  }
  try {
    const { mod, auth: instance } = await auth();
    await mod.signOut(instance);
    toast('Signed out. Your playlists stay on this device.', 'info');
  } catch {
    toast('Could not sign out. Check your connection and try again.', 'bad');
  }
}
