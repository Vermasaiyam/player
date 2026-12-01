import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { audienceTarget, EVERYONE, fcmTopicMessage, shapeBroadcast } from '@/lib/broadcast';
import { FCM_SCOPE, googleAccessToken, serviceAccount } from '@/lib/googleAuth';

/**
 * TELL INSTALLED APPS A NEW BUILD IS OUT — while they are closed.
 *
 * The app only noticed an update when it was opened (and a background job that
 * phones often kill). A push reaches a closed app, so the release workflow
 * calls this once a build is live. It sends to the app audience only: the
 * website has nothing to update.
 *
 * Protected by a shared secret, `RELEASE_PUSH_KEY`, held by the release workflow
 * and this deployment. Unset here → the route answers 404 and does nothing, so
 * it is inert until the owner turns it on. The secret is compared in constant
 * time and the body is validated, so a guess or a bad payload sends nothing.
 */

export const runtime = 'nodejs';

function keyOk(given: string | null): boolean {
  const want = process.env.RELEASE_PUSH_KEY;
  if (!want || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!process.env.RELEASE_PUSH_KEY) return new NextResponse(null, { status: 404 });
  if (!keyOk(req.headers.get('x-release-key'))) {
    return NextResponse.json({ ok: false, error: 'Not allowed.' }, { status: 403 });
  }

  let o: { versionName?: unknown; versionCode?: unknown };
  try {
    o = (await req.json()) as typeof o;
  } catch {
    return NextResponse.json({ ok: false, error: 'Nothing to send.' }, { status: 400 });
  }
  const name = typeof o.versionName === 'string' ? o.versionName.trim() : '';
  const code = typeof o.versionCode === 'number' ? o.versionCode : 0;
  if (!/^\d+\.\d+\.\d+$/.test(name) || !Number.isInteger(code) || code < 2) {
    return NextResponse.json({ ok: false, error: 'Bad version.' }, { status: 400 });
  }

  const site = process.env.NEXT_PUBLIC_SITE_URL || 'https://mehfilmusic.vercel.app';
  // The site root: a tap just opens the app, where the update banner is waiting.
  const shaped = shapeBroadcast({
    title: 'Update available 🚀',
    body: `Mehfil ${name} is ready — tap to update.`,
    link: site,
  });
  if (!shaped.ok) return NextResponse.json({ ok: false, error: shaped.error }, { status: 400 });

  const sa = serviceAccount();
  const access = await googleAccessToken([FCM_SCOPE]);
  if (!sa || !access) return NextResponse.json({ ok: false, error: 'Unavailable.' }, { status: 503 });

  // One id per build, so a re-run of the workflow replaces rather than repeats.
  const id = `u${code}`;
  try {
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${access}`, 'content-type': 'application/json' },
      body: JSON.stringify(
        fcmTopicMessage(shaped.value, audienceTarget({ ...EVERYONE, platform: 'app' }), id, site),
      ),
      cache: 'no-store',
    });
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: `Not sent: ${(await res.text()).slice(0, 200)}` },
        { status: 502 },
      );
    }
    return NextResponse.json({ ok: true, id });
  } catch {
    return NextResponse.json({ ok: false, error: 'Could not send.' }, { status: 502 });
  }
}
