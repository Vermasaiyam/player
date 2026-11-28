/**
 * What people say about Mehfil, and the one place it goes.
 *
 * A message, an optional rating out of five, and nothing else — no page URL, no
 * device fingerprint, nothing collected on the side. Someone signing their name
 * to it is a choice they make by being signed in; a guest stays a guest, and
 * their message carries no identity at all.
 *
 * READING IT BACK IS AN ADMIN'S JOB AND FIRESTORE'S RULE, not this file's.
 * `isAdmin` below asks whether a document exists at `admin/{uid}` — but that
 * question is answered by the same rules that decide whether the read is
 * allowed at all, so a browser lying about the answer gets an empty inbox. The
 * rules are in `firestore.rules`; the UI check is only there to avoid showing
 * an inbox that would be empty.
 *
 * Everything here fails silently in the same way as the rest of Firebase in
 * this app: with no config, or with a network that is not there, the form still
 * renders and simply says it could not send.
 */

import { firebaseApp, firebaseEnabled } from '@/lib/firebase';
import { containsLink } from '@/lib/noLinks';
import { containsProfanity, PROFANITY_MESSAGE } from '@/lib/profanity';

export type Feedback = {
  id: string;
  message: string;
  /** 1–5, or null when they only wanted to write something. */
  rating: number | null;
  /** Present only if they were signed in. */
  name: string | null;
  email: string | null;
  uid: string | null;
  /** Milliseconds since the epoch, from the server's clock, not the phone's. */
  at: number;
  /**
   * Set aside by an admin — dealt with, or not worth keeping in view.
   *
   * ARCHIVED, NOT CENSORED: nobody but an admin ever reads this collection, so
   * hiding changes what the console shows and nothing else. It exists because
   * an inbox you cannot clear is an inbox you stop opening, and the alternative
   * — deleting everything you have read — throws away what people said.
   */
  hidden: boolean;
};

/** Long enough for a paragraph, short enough that nobody pastes a novel. */
export const MAX_MESSAGE = 1000;
export const MIN_MESSAGE = 3;

/** One message a minute from one browser. Politeness, not security. */
const COOLDOWN_MS = 60_000;
const LAST_SENT = 'mehfil.feedback.last';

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

export type SendResult = { ok: true } | { ok: false; error: string };

/**
 * Sends one message. Validated here so the reader gets a sentence rather than a
 * rules rejection, and validated AGAIN in `firestore.rules`, because anything
 * checked only in a browser is not checked.
 */
function lastSentAt(): number {
  try {
    return Number(localStorage.getItem(LAST_SENT) ?? 0) || 0;
  } catch {
    return 0;
  }
}

function rememberSent() {
  try {
    localStorage.setItem(LAST_SENT, String(Date.now()));
  } catch {
    /* no memory of it — the next message is allowed sooner, which is harmless */
  }
}

export async function sendFeedback(input: {
  message: string;
  rating: number | null;
  account: { uid: string; name: string; email: string } | null;
}): Promise<SendResult> {
  const message = input.message.trim().slice(0, MAX_MESSAGE);
  if (message.length < MIN_MESSAGE) {
    return { ok: false, error: 'Write a little more and it will make sense at the other end.' };
  }
  if (containsLink(message)) {
    return { ok: false, error: 'Links are not allowed — please write without a web address.' };
  }
  if (containsProfanity(message)) {
    return { ok: false, error: PROFANITY_MESSAGE };
  }
  if (!firebaseEnabled) {
    return { ok: false, error: 'Messages are switched off in this copy of Mehfil.' };
  }

  // The send-again cooldown. Reading storage can THROW — a browser with site
  // data blocked, a private window, an in-app browser — and this is the last
  // step before the message goes, so a throw here would look like the Send
  // button doing nothing at all. No memory of a last send simply means this one
  // may go.
  if (Date.now() - lastSentAt() < COOLDOWN_MS) {
    return { ok: false, error: 'That has been sent. Give it a minute before the next one.' };
  }

  const rating =
    typeof input.rating === 'number' && input.rating >= 1 && input.rating <= 5
      ? Math.round(input.rating)
      : null;

  try {
    const { mod, db } = await firestore();
    await mod.addDoc(mod.collection(db, 'feedback'), {
      message,
      rating,
      // Written from the account rather than from a form field: a name someone
      // types next to their message is a name they can type anything into.
      uid: input.account?.uid ?? null,
      name: input.account?.name ?? null,
      email: input.account?.email ?? null,
      // The server's clock. A phone's is whatever the phone says it is.
      at: mod.serverTimestamp(),
    });
    rememberSent();
    return { ok: true };
  } catch {
    return { ok: false, error: 'Could not send that. Check your connection and try again.' };
  }
}

/**
 * Is this account allowed to read the inbox?
 *
 * A document at `admin/{uid}` says yes. Make one in the Firebase console —
 * that is the "make one user an admin in the database" step, and it is the only
 * step: nothing about who is an admin lives in this repository, so an admin can
 * be added or removed without a deploy.
 */
export async function isAdmin(uid: string): Promise<boolean> {
  if (!firebaseEnabled || !uid) return false;
  try {
    const { mod, db } = await firestore();
    const snap = await mod.getDoc(mod.doc(db, 'admin', uid));
    return snap.exists();
  } catch {
    // A rules rejection lands here too, which is the right answer either way.
    return false;
  }
}

/** The most recent messages, newest first. Empty for anyone who is not an admin. */
export async function fetchFeedback(max = 50): Promise<Feedback[]> {
  if (!firebaseEnabled) return [];
  try {
    const { mod, db } = await firestore();
    const snap = await mod.getDocs(
      mod.query(mod.collection(db, 'feedback'), mod.orderBy('at', 'desc'), mod.limit(max)),
    );
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const at = data.at as { toMillis?: () => number } | undefined;
      return {
        id: d.id,
        message: typeof data.message === 'string' ? data.message : '',
        rating: typeof data.rating === 'number' ? data.rating : null,
        name: typeof data.name === 'string' ? data.name : null,
        email: typeof data.email === 'string' ? data.email : null,
        uid: typeof data.uid === 'string' ? data.uid : null,
        // A document written a moment ago has no server timestamp yet.
        at: typeof at?.toMillis === 'function' ? at.toMillis() : 0,
        hidden: data.hidden === true,
      };
    });
  } catch {
    return [];
  }
}

/**
 * Hide a review, or bring it back. Admin-only, enforced by `firestore.rules` —
 * which also refuses an update that touches anything BUT this flag, so no
 * mistake here can rewrite what somebody wrote.
 *
 * Returns false rather than throwing: the caller is a button, and a button
 * that explodes is worse than one that says it did not work.
 */
export async function hideFeedback(id: string, hidden: boolean): Promise<boolean> {
  if (!firebaseEnabled || !id) return false;
  try {
    const { mod, db } = await firestore();
    await mod.updateDoc(mod.doc(db, 'feedback', id), { hidden });
    return true;
  } catch {
    return false;
  }
}

/** Delete a review for good. There is no undo — the caller asks first. */
export async function deleteFeedback(id: string): Promise<boolean> {
  if (!firebaseEnabled || !id) return false;
  try {
    const { mod, db } = await firestore();
    await mod.deleteDoc(mod.doc(db, 'feedback', id));
    return true;
  } catch {
    return false;
  }
}


/** Delete many reviews for good, in batches (a batch holds at most 500 writes).
 *  Returns the ids that actually went, so the list can drop exactly those. */
export async function deleteManyFeedback(ids: string[]): Promise<string[]> {
  if (!firebaseEnabled || !ids.length) return [];
  const gone: string[] = [];
  try {
    const { mod, db } = await firestore();
    for (let i = 0; i < ids.length; i += 400) {
      const chunk = ids.slice(i, i + 400);
      const batch = mod.writeBatch(db);
      for (const id of chunk) batch.delete(mod.doc(db, 'feedback', id));
      await batch.commit();
      gone.push(...chunk);
    }
  } catch {
    /* whatever already committed is in `gone`; the rest stays on the list */
  }
  return gone;
}

/** One review as plain text, for the clipboard. */
export function feedbackText(f: Feedback): string {
  return [
    `${f.rating ? `${'★'.repeat(f.rating)} (${f.rating}/5)` : 'no rating'} · ${
      f.at ? new Date(f.at).toISOString() : 'just now'
    }`,
    `from: ${f.name ?? 'not signed in'}${f.email ? ` <${f.email}>` : ''}`,
    '',
    f.message,
  ].join('\n');
}
