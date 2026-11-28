import { NextResponse } from 'next/server';
import { isOurTopic, subscriberTopics, whereFromHeaders } from '@/lib/broadcast';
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
 * The browser joins `all`, `p_web`, whether it is signed in (`u_member` or
 * `u_guest`) and the topics for the area its connection appears to be in — so a
 * message can be aimed at app or website, members or guests, a country, state or
 * city. Called again when any of that changes (signing in or out, travelling);
 * `previous` is what it joined last time, and what is no longer true is left.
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

const IID = 'https://iid.googleapis.com/iid/v1';

/** An FCM registration token: long, opaque, and nothing but URL-safe text. */
function looksLikeToken(v: unknown): v is string {
  return typeof v === 'string' && v.length >= 64 && v.length <= 4096 && /^[A-Za-z0-9_:+/=-]+$/.test(v);
}

async function topicCall(access: string, call: 'batchAdd' | 'batchRemove', topic: string, token: string): Promise<boolean> {
  const res = await fetch(`${IID}:${call}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${access}`,
      'content-type': 'application/json',
      // Required by the IID endpoint; without it every call is a 400.
      'access_token_auth': 'true',
    },
    body: JSON.stringify({ to: `/topics/${topic}`, registration_tokens: [token] }),
    cache: 'no-store',
  });
  // These answer 200 even for a token they refused — the reason is per token,
  // inside `results`. Without this check a browser that never got subscribed is
  // told it did, remembers that, and never asks again.
  const body = (await res.json().catch(() => null)) as { results?: { error?: string }[] } | null;
  return res.ok && !body?.results?.[0]?.error;
}

export async function POST(req: Request) {
  let token: unknown;
  let member = false;
  let previous: unknown[] = [];
  try {
    const b = (await req.json()) as { token?: unknown; member?: unknown; previous?: unknown };
    token = b.token;
    member = b.member === true;
    previous = Array.isArray(b.previous) ? b.previous.slice(0, 12) : [];
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  if (!looksLikeToken(token)) return NextResponse.json({ ok: false }, { status: 400 });

  const access = await googleAccessToken([FCM_SCOPE]);
  // Push is not configured on this deployment. Not an error the visitor can do
  // anything about, and not something to make noise about either.
  if (!access) return NextResponse.json({ ok: false, reason: 'not-configured' }, { status: 503 });

  const topics = subscriberTopics('web', member, whereFromHeaders((n) => req.headers.get(n)));
  try {
    for (const t of topics) {
      if (!(await topicCall(access, 'batchAdd', t, token))) return NextResponse.json({ ok: false }, { status: 502 });
    }
    // Leave what is no longer true: a traveller stops getting the old city's news.
    for (const t of previous) {
      if (isOurTopic(t) && !topics.includes(t)) await topicCall(access, 'batchRemove', t, token);
    }
    return NextResponse.json({ ok: true, topics });
  } catch {
    return NextResponse.json({ ok: false }, { status: 502 });
  }
}
