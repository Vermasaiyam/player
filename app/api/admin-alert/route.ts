import { NextResponse } from 'next/server';
import { fcmTopicMessage, type Broadcast } from '@/lib/broadcast';
import { FCM_SCOPE, googleAccessToken, serviceAccount } from '@/lib/googleAuth';

export const runtime = 'nodejs';

/**
 * ONE FIXED PUSH TO THE ADMIN'S DEVICE: a new error or review just landed in
 * Firestore's `errors` collection (see lib/errors.ts, which calls this right
 * after its own write). Deliberately NOT admin-gated, unlike `/api/push/send`
 * — the caller is whoever just hit a bug or left a review, never signed in as
 * an admin — so the rate limit in middleware.ts is what keeps this honest.
 *
 * Carries no report content (no stack, no pasted text): an FCM topic payload
 * is not a private channel, and "go look" is all an alert needs to say.
 */
export async function POST(req: Request) {
  let review = false;
  try {
    const raw: unknown = await req.json();
    review = !!raw && typeof raw === 'object' && (raw as { kind?: unknown }).kind === 'review';
  } catch {
    // no/invalid body is fine — an error report is the default
  }

  const sa = serviceAccount();
  const access = await googleAccessToken([FCM_SCOPE]);
  // Reporting must never be a second failure on top of the first: always ok.
  if (!sa || !access) return NextResponse.json({ ok: true });

  const broadcast: Broadcast = {
    title: 'Mehfil',
    body: review ? 'A new review came in.' : 'A new error was reported.',
    imageUrl: '',
    mediaUrl: '',
    mediaKind: 'image',
    link: '',
  };
  const site = process.env.NEXT_PUBLIC_SITE_URL || 'https://mehfilmusic.vercel.app';
  const id = `a${Date.now().toString(36)}`;

  try {
    await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${access}`, 'content-type': 'application/json' },
      body: JSON.stringify(fcmTopicMessage(broadcast, 'admin_alerts', id, site)),
      cache: 'no-store',
    });
  } catch {
    // swallowed — see above
  }
  return NextResponse.json({ ok: true });
}
