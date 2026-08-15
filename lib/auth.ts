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

import { firebaseApp, firebaseEnabled, track as logEvent } from '@/lib/firebase';
import { authMessage, isCancelled } from '@/lib/authErrors';
import { toast } from '@/lib/toast';
import { usePlayer } from '@/store/player';

export type Account = {
  uid: string;
  name: string;
  email: string;
  photo: string | null;
};

type AuthModule = typeof import('firebase/auth');

let authPromise: Promise<{ mod: AuthModule; auth: ReturnType<AuthModule['getAuth']> }> | null = null;

async function auth() {
  if (!authPromise) {
    authPromise = (async () => {
      const mod = await import('firebase/auth');
      const instance = mod.getAuth(await firebaseApp());
      /**
       * Local persistence, explicitly. The default already is, but a browser
       * that refuses IndexedDB silently falls back to session-only — and being
       * signed out by closing a tab is exactly the "log in again and again"
       * complaint this is meant to end. Asked for, and allowed to fail.
       */
      await mod.setPersistence(instance, mod.browserLocalPersistence).catch(() => {});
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
}): Account => ({
  uid: user.uid,
  // Somebody who signed up with an email has no display name; the part before
  // the @ is a better greeting than "there".
  name: user.displayName || (user.email ? user.email.split('@')[0] : 'friend'),
  email: user.email ?? '',
  photo: user.photoURL,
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
export function watchAuth(): void {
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
    const { mod, auth: instance } = await auth();
    const provider = new mod.GoogleAuthProvider();
    // Always ask which account. Silently reusing the one Google happens to be
    // signed into is how people end up in the wrong account on a shared laptop.
    provider.setCustomParameters({ prompt: 'select_account' });

    const result = await mod.signInWithPopup(instance, provider);
    const isNew = result.user.metadata.creationTime === result.user.metadata.lastSignInTime;
    welcome(toAccount(result.user), isNew);
    return true;
  } catch (error) {
    if (!isCancelled(error)) toast(authMessage(error), 'bad');
    return false;
  }
}

export async function signUpWithEmail(email: string, password: string): Promise<boolean> {
  try {
    const { mod, auth: instance } = await auth();
    const result = await mod.createUserWithEmailAndPassword(instance, email.trim(), password);
    welcome(toAccount(result.user), true);
    return true;
  } catch (error) {
    toast(authMessage(error), 'bad');
    return false;
  }
}

export async function signInWithEmail(email: string, password: string): Promise<boolean> {
  try {
    const { mod, auth: instance } = await auth();
    const result = await mod.signInWithEmailAndPassword(instance, email.trim(), password);
    welcome(toAccount(result.user), false);
    return true;
  } catch (error) {
    toast(authMessage(error), 'bad');
    return false;
  }
}

export async function sendReset(email: string): Promise<boolean> {
  try {
    const { mod, auth: instance } = await auth();
    await mod.sendPasswordResetEmail(instance, email.trim());
    /**
     * Said the same way whether or not the account exists — confirming which
     * emails are registered is exactly what Firebase avoids doing elsewhere,
     * and it would be odd to give it away here.
     */
    toast('If there is an account with that email, a reset link is on its way.', 'ok', 6000);
    return true;
  } catch (error) {
    toast(authMessage(error), 'bad');
    return false;
  }
}

export async function signOutOfMehfil(): Promise<void> {
  try {
    const { mod, auth: instance } = await auth();
    await mod.signOut(instance);
    toast('Signed out. Your playlists stay on this device.', 'info');
  } catch {
    toast('Could not sign out. Check your connection and try again.', 'bad');
  }
}
