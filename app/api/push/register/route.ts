import { NextResponse } from 'next/server';
import { BROADCAST_TOPIC } from '@/lib/broadcast';
import { FCM_SCOPE, googleAccessToken } from '@/lib/googleAuth';

/**
 * A BROWSER ASKING TO BE TOLD THINGS.
 *
 * The phone app subscribes itself to the `all` topic with one line of Dart.
 * A browser cannot: the Firebase JS SDK has no topic API at all, by design —
 * anyone could subscribe anyone. So the browser sends its token here and the
 * server subscribes it, with the project's own credentials, using the Instance
 * ID batchAdd endpoint.
 *
 * NO ACCOUNT NEEDED, deliberately. A notification is for everyone who opened
 * Mehfil and said yes, signed in or not — asking people to make an account to
 * hear about a new release would defeat the point.
 *
 * A token is not a person: it names a browser installation, it is rotated by
 * the browser itself, and it is sent to Google, who issued it. Nothing about
 * the visitor is stored here — not the token either, since the topic holds the
 * membership for us.
 */

export const runtime = 'nodejs';

const IID_BATCH_ADD = 'https://iid.googleapis.com/iid/v1:batchAdd';

/** An FCM registration token: long, opaque, and nothing but URL-safe text. */
function looksLikeToken(v: unknown): v is string {
  return typeof v === 'string' && v.length >= 64 && v.length <= 4096 && /^[A-Za-z0-9_:+/=-]+$/.test(v);
}

export async function POST(req: Request) {
  let token: unknown;
  try {
    ({ token } = (await req.json()) as { token?: unknown });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  if (!looksLikeToken(token)) return NextResponse.json({ ok: false }, { status: 400 });

  const access = await googleAccessToken([FCM_SCOPE]);
  // Push is not configured on this deployment. Not an error the visitor can do
  // anything about, and not something to make noise about either.
  if (!access) return NextResponse.json({ ok: false, reason: 'not-configured' }, { status: 503 });

  try {
    const res = await fetch(IID_BATCH_ADD, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${access}`,
        'content-type': 'application/json',
        // Required by the IID endpoint; without it every call is a 400.
        'access_token_auth': 'true',
      },
      body: JSON.stringify({
        to: `/topics/${BROADCAST_TOPIC}`,
        registration_tokens: [token],
      }),
      cache: 'no-store',
    });
    // batchAdd answers 200 even for a token it refused — the reason is per
    // token, inside `results`. Without this check a browser that never got
    // subscribed is told it did, remembers that, and never asks again.
    const body = (await res.json().catch(() => null)) as
      | { results?: { error?: string }[] }
      | null;
    if (!res.ok || body?.results?.[0]?.error) {
      return NextResponse.json({ ok: false }, { status: 502 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 502 });
  }
}
