import { NextResponse } from 'next/server';
import { adminFromRequest } from '@/lib/adminAuth';
import { audienceTarget, fcmTopicMessage, shapeAudience, shapeBroadcast } from '@/lib/broadcast';
import { FCM_SCOPE, googleAccessToken, serviceAccount } from '@/lib/googleAuth';

/**
 * SEND ONE MESSAGE TO EVERYONE.
 *
 * Called by the admin screens — the website's `/admin/notify` and the app's
 * own Notifications screen, which posts here with the same ID token. One route
 * for both, because the thing that must not be got twice is who is allowed to
 * send.
 *
 * WHY THE SERVER AND NOT THE CLIENT: sending to a topic needs the project's
 * credentials. A client that could do it could notify every Mehfil user in the
 * world, which is also what makes the admin check here non-negotiable — the
 * Firestore rules cannot help, because this never touches Firestore.
 *
 * The message goes to one topic, `all`, which every installed app subscribes
 * itself to and which `/api/push/register` adds browsers to. One request,
 * however many people are listening; FCM does the fan-out.
 */

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const uid = await adminFromRequest(req);
  // A missing token and a signed-in non-admin get the same answer on purpose:
  // this route should tell a stranger nothing about who the admins are.
  if (!uid) return NextResponse.json({ ok: false, error: 'Not allowed.' }, { status: 403 });

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Nothing to send.' }, { status: 400 });
  }

  const shaped = shapeBroadcast(raw);
  if (!shaped.ok) return NextResponse.json({ ok: false, error: shaped.error }, { status: 400 });
  const audience = shapeAudience((raw as { audience?: unknown } | null)?.audience);
  if (!audience.ok) return NextResponse.json({ ok: false, error: audience.error }, { status: 400 });

  const sa = serviceAccount();
  const access = await googleAccessToken([FCM_SCOPE]);
  if (!sa || !access) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Notifications are not available right now. Try again later.',
      },
      { status: 503 },
    );
  }

  // An id the app can use to tell two notifications apart, and to avoid
  // showing the same one twice if it arrives through both paths.
  const id = `b${Date.now().toString(36)}`;
  // Where a tap goes on the WEB, which cannot open an in-app screen: the
  // merchant's link if there is one, else the site itself.
  const site = process.env.NEXT_PUBLIC_SITE_URL || 'https://mehfilmusic.vercel.app';
  const clickUrl = shaped.value.link || site;

  try {
    const res = await fetch(
      `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${access}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(fcmTopicMessage(shaped.value, audienceTarget(audience.value), id, clickUrl)),
        cache: 'no-store',
      },
    );
    if (!res.ok) {
      // FCM's own message is the useful one ("image is not a valid URL", a
      // topic that does not exist yet) — passed through, bounded, because the
      // admin is the only one who ever sees it and it is what they need.
      const detail = (await res.text()).slice(0, 300);
      return NextResponse.json(
        { ok: false, error: `The message could not be sent: ${detail}` },
        { status: 502 },
      );
    }
    return NextResponse.json({ ok: true, id });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Could not send right now. Try again.' },
      { status: 502 },
    );
  }
}
