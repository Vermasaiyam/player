import { NextResponse } from 'next/server';
import { resolveSaavn } from '@/lib/saavn';
import { SAFE_MODE } from '@/lib/safeMode';

/**
 * A song → a real, directly-playable audio URL.
 *
 * This is the one piece that makes background playback on a phone possible: the
 * app plays the URL this returns through a plain `<audio>` element, which a
 * phone keeps running with the screen off, instead of through YouTube's embed,
 * which does not. See lib/audioEngine.
 *
 * WHERE THE AUDIO COMES FROM. Given a song name (`?q=`), it resolves a direct
 * `aac.saavncdn.com` URL from JioSaavn's catalogue (lib/saavn) and redirects to
 * it — the primary path, needing no service to run and no video id. If that
 * misses and a self-hosted cobalt extractor is configured (`STREAM_ENDPOINT`),
 * it falls back to extracting the YouTube id (`?v=`). With neither available it
 * answers 404 (JioSaavn miss) or 501 (nothing configured), which the client
 * treats as "this track is unplayable here" and skips.
 *
 * It redirects (302) rather than piping the bytes, so the audio streams
 * phone-to-source directly and none of it crosses this serverless function —
 * which has neither the timeout budget nor the bandwidth to relay every listener.
 */

export const runtime = 'nodejs';

/**
 * Runs from Mumbai.
 *
 * JioSaavn licenses its INTERNATIONAL catalogue for India only. Asked from a
 * US region it answers with nothing for Ed Sheeran, The Weeknd, Adele, Queen —
 * measured, 22 of 22 Western tracks in tools/accuracy missed from the default
 * region and every Indian-language one resolved identically. Those 22 then
 * fell back to the YouTube embed, which on a phone means no background
 * playback: the whole point of resolving a direct audio URL.
 *
 * Only this route moves. It is the only caller of lib/saavn, it does no
 * database work, and it answers with a 302 rather than the bytes, so the extra
 * hop costs one redirect and never touches the audio stream itself.
 */
export const preferredRegion = 'bom1';

const ENDPOINT = process.env.STREAM_ENDPOINT; // e.g. https://cobalt.example.com
const API_KEY = process.env.STREAM_API_KEY; // optional, if the instance requires one

// A short-lived redirect: reusable for a moment, never cached as permanent.
const REDIRECT = { status: 302 as const, headers: { 'Cache-Control': 'private, max-age=60' } };

export async function GET(request: Request) {
  // Compliance mode: resolve nothing. The client already stays on the YouTube
  // embed (see useAudioEngine), so this is only ever hit by a stale request —
  // answer 501 ("streaming not configured"), which it treats as "use the embed".
  if (SAFE_MODE) {
    return NextResponse.json({ error: 'streaming disabled' }, { status: 501 });
  }

  const params = new URL(request.url).searchParams;

  // ── Primary: JioSaavn by song name (+ artist to disambiguate) ──
  const q = (params.get('q') ?? '').slice(0, 200).trim();
  const a = (params.get('a') ?? '').slice(0, 120).trim();
  if (q) {
    const url = await resolveSaavn(q, a || undefined);
    if (url) return NextResponse.redirect(url, REDIRECT);
    // A miss is normal (song not in JioSaavn's catalogue); fall through to any
    // configured YouTube extractor below before giving up.
  }

  // ── Fallback: self-hosted cobalt extractor, by YouTube video id ──
  if (!ENDPOINT) {
    // Nothing configured. If JioSaavn was tried and missed, this track has no
    // audio here (404); otherwise streaming is simply off (501). Both are
    // normal states the client treats as "use the embed / skip".
    return NextResponse.json(
      { error: q ? 'no audio for this track' : 'streaming not configured' },
      { status: q ? 404 : 501 },
    );
  }

  const id = params.get('v') ?? '';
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
