import { NextResponse } from 'next/server';

/**
 * A YouTube video id → a real, directly-playable audio URL.
 *
 * This is the one piece that makes background playback on a phone possible: the
 * app plays the URL this returns through a plain `<audio>` element, which a
 * phone keeps running with the screen off, instead of through YouTube's embed,
 * which does not. See lib/audioEngine.
 *
 * WHERE THE AUDIO COMES FROM, and the line this respects. This route does not
 * extract anything itself and contains no YouTube-specific logic. It forwards
 * the request to a SELF-HOSTED extraction service — cobalt
 * (github.com/imputnet/cobalt) — that the operator deploys and points at with
 * `STREAM_ENDPOINT`. The operator owns that service, the Terms-of-Service
 * decision that comes with running it, and the bandwidth. With the env var
 * unset this route is off and returns 501, and the app falls back to the embed.
 *
 * It redirects (302) to the service's own tunnel URL rather than piping the
 * bytes, so the audio streams phone-to-service directly and none of it crosses
 * this serverless function — which has neither the timeout budget nor the
 * bandwidth allowance to relay audio for every listener.
 */

export const runtime = 'nodejs';

const ENDPOINT = process.env.STREAM_ENDPOINT; // e.g. https://cobalt.example.com
const API_KEY = process.env.STREAM_API_KEY; // optional, if the instance requires one

export async function GET(request: Request) {
  if (!ENDPOINT) {
    // Off by design: no extraction service configured. The client treats this
    // as "use the embed", so it is a normal state, not an error worth logging.
    return NextResponse.json({ error: 'streaming not configured' }, { status: 501 });
  }

  const id = new URL(request.url).searchParams.get('v') ?? '';
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) {
    return NextResponse.json({ error: 'a valid video id is required' }, { status: 400 });
  }

  try {
    const res = await fetch(new URL('/', ENDPOINT), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(API_KEY ? { Authorization: `Api-Key ${API_KEY}` } : {}),
      },
      body: JSON.stringify({
        url: `https://www.youtube.com/watch?v=${id}`,
        downloadMode: 'audio',
        audioFormat: 'best',
      }),
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      return NextResponse.json({ error: 'stream unavailable' }, { status: 502 });
    }

    const data = (await res.json()) as { status?: string; url?: string };
    // cobalt answers 'tunnel' or 'redirect' with a directly-playable URL;
    // 'error' or anything without a url means this track cannot be served.
    if (!data.url || !/^https:\/\//.test(data.url)) {
      return NextResponse.json({ error: 'no audio for this track' }, { status: 404 });
    }

    // 302 to the service's own URL — the audio never passes through here.
    return NextResponse.redirect(data.url, {
      status: 302,
      // The redirect target is short-lived; let the browser reuse ours briefly
      // but never cache it as permanent.
      headers: { 'Cache-Control': 'private, max-age=60' },
    });
  } catch {
    return NextResponse.json({ error: 'stream service did not respond' }, { status: 504 });
  }
}
