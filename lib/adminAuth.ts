import { DATASTORE_SCOPE, googleAccessToken, serviceAccount } from '@/lib/googleAuth';

/**
 * IS THE CALLER OF THIS ROUTE AN ADMIN? Asked on the server, where the answer
 * cannot be edited.
 *
 * The Firestore rules already refuse a write to `config/*` from anyone without
 * an `admin/{uid}` document, which is what protects the ads and the update
 * policy. Sending a notification is different: it does not go through
 * Firestore at all — the server sends it with the project's own credentials,
 * so the rules never see it. The check has to happen here instead.
 *
 * Two hops, both plain HTTPS and no SDK:
 *
 *  1. Hand the caller's ID token to Google's own token endpoint. A forged or
 *     expired token is refused there; a valid one comes back with its uid.
 *     This is the same check the Admin SDK makes, done by the issuer rather
 *     than by us — no certificate cache, no clock skew rules of our own.
 *  2. Read `admin/{uid}` with the service account. Present means admin; this
 *     is exactly the condition `isAdmin()` tests in firestore.rules, so the
 *     two can never drift apart.
 */

/** The uid behind an ID token, or null if the token is not good. */
export async function uidFromIdToken(idToken: string): Promise<string | null> {
  const key = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!key || !idToken || idToken.length > 4096) return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ idToken }),
        cache: 'no-store',
      },
    );
    if (!res.ok) return null;
    const j = (await res.json()) as { users?: { localId?: string }[] };
    return j.users?.[0]?.localId ?? null;
  } catch {
    return null;
  }
}

/** Does `admin/{uid}` exist? The same test the Firestore rules make. */
export async function isAdminUid(uid: string): Promise<boolean> {
  const sa = serviceAccount();
  const token = await googleAccessToken([DATASTORE_SCOPE]);
  if (!sa || !token || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return false;
  try {
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/admin/${uid}`,
      { headers: { authorization: `Bearer ${token}` }, cache: 'no-store' },
    );
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * The whole check, from an incoming request's `Authorization: Bearer <idToken>`
 * header. Returns the uid, or null — the caller answers 403 either way, so a
 * missing token and a non-admin are deliberately indistinguishable from
 * outside.
 */
export async function adminFromRequest(req: Request): Promise<string | null> {
  const header = req.headers.get('authorization') ?? '';
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  if (!token) return null;
  const uid = await uidFromIdToken(token);
  if (!uid) return null;
  return (await isAdminUid(uid)) ? uid : null;
}
