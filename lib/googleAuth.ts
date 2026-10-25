import { createSign } from 'node:crypto';

/**
 * A Google access token from the project's service account — the one thing
 * push needs that a browser cannot do.
 *
 * Firebase Cloud Messaging's only live API (HTTP v1) is OAuth-only: the legacy
 * server key was switched off in 2024. So the server signs a JWT with the
 * service account's private key and swaps it for an access token, which is
 * about forty lines and keeps the dependency list where it is — the whole site
 * is `next`, `react`, `zustand` and `firebase`, and a Google SDK to do this
 * would be the largest thing in it by far.
 *
 * NOT CONFIGURED IS A VALID STATE. With no `FIREBASE_SERVICE_ACCOUNT` the
 * functions here return null and every caller answers "push is not set up on
 * this deployment" — the same shape as the rest of the site, where a missing
 * key turns a feature off rather than breaking a page.
 *
 * The private key never leaves the server: this file is imported only by route
 * handlers, and the variable has no `NEXT_PUBLIC_` prefix, so Next refuses to
 * inline it into the bundle.
 */

export type ServiceAccount = {
  client_email: string;
  private_key: string;
  project_id: string;
};

/**
 * The account, from `FIREBASE_SERVICE_ACCOUNT` — either the JSON itself or
 * that JSON base64-encoded, because a multi-line private key pasted into a
 * dashboard is the single most common way this is got wrong.
 */
export function serviceAccount(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (!raw) return null;
  try {
    const json = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
    const o = JSON.parse(json) as Partial<ServiceAccount>;
    if (!o.client_email || !o.private_key || !o.project_id) return null;
    // A key pasted through a form often arrives with literal \n.
    return {
      client_email: o.client_email,
      private_key: o.private_key.replace(/\\n/g, '\n'),
      project_id: o.project_id,
    };
  } catch {
    return null;
  }
}

function base64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

// One token covers every request until it is nearly expired. A lambda that
// stays warm then signs once an hour instead of once a send.
let cached: { token: string; expiresAt: number; scope: string } | null = null;

/**
 * An OAuth access token for [scopes]. Returns null when the account is missing
 * or Google refuses — never throws, because the caller's answer is the same
 * either way: the send did not happen.
 */
export async function googleAccessToken(scopes: string[]): Promise<string | null> {
  const scope = scopes.join(' ');
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.scope === scope && cached.expiresAt - 60 > now) return cached.token;

  const sa = serviceAccount();
  if (!sa) return null;

  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64url(
    JSON.stringify({
      iss: sa.client_email,
      scope,
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  );
  let assertion: string;
  try {
    const signer = createSign('RSA-SHA256');
    signer.update(`${header}.${claim}`);
    assertion = `${header}.${claim}.${base64url(signer.sign(sa.private_key))}`;
  } catch {
    return null; // a malformed key — not something a retry fixes
  }

  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!j.access_token) return null;
    cached = {
      token: j.access_token,
      expiresAt: now + (j.expires_in ?? 3600),
      scope,
    };
    return j.access_token;
  } catch {
    return null;
  }
}

/** The scopes this site ever asks for: send a message, read one document. */
export const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
export const DATASTORE_SCOPE = 'https://www.googleapis.com/auth/datastore';
