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

const ENDPOINT = process.env.STREAM_ENDPOINT; // e.g. https://cobalt.example.com
const API_KEY = process.env.STREAM_API_KEY; // optional, if the instance requires one

// A short-lived redirect: reusable for a moment, never cached as permanent.
const REDIRECT = { status: 302 as const, headers: { 'Cache-Control': 'private, max-age=60' } };

/**
 * Free community YouTube extractors — Piped and Invidious — a stand-in for cobalt
 * that needs no self-hosting. When set, they do the extraction on THEIR servers
 * and return a directly-playable audio URL, so a YouTube-only song plays without
 * the app extracting on-device (which YouTube rate-limits → the "server busy"
 * wall).
 *
 * OFF by default, and deliberately so: as of now the public Piped/Invidious
 * instances are almost all down or blocked by YouTube (verified), so racing dead
 * hosts would only add latency before the client falls back to on-device. Set
 * STREAM_PIPED and/or STREAM_INVIDIOUS (comma-separated API base URLs) to a host
 * that works — a public instance that comes back, or a tiny self-hosted one — to
 * turn this on with zero code change. A handful are raced in parallel; the first
 * playable answer wins; if none answer, the client falls back exactly as before.
 */
const PIPED = (process.env.STREAM_PIPED ?? '')
  .split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
const INVIDIOUS = (process.env.STREAM_INVIDIOUS ?? '')
  .split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);

const bitrateOf = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);

async function fromPiped(base: string, id: string): Promise<string | null> {
  const res = await fetch(`${base}/streams/${id}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(3500),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { audioStreams?: { url?: string; bitrate?: number; mimeType?: string }[] };
  const streams = (data.audioStreams ?? []).filter((s) => typeof s.url === 'string' && /^https:\/\//.test(s.url!));
  if (!streams.length) return null;
  streams.sort((x, y) => bitrateOf(y.bitrate) - bitrateOf(x.bitrate));
  // Prefer an mp4/aac container — the broadest device support in just_audio.
  return (streams.find((s) => (s.mimeType ?? '').includes('mp4')) ?? streams[0]).url ?? null;
}

async function fromInvidious(base: string, id: string): Promise<string | null> {
  // local=true proxies the media through the instance, so the URL plays from the
  // phone's IP rather than being locked to the extractor's.
  const res = await fetch(`${base}/api/v1/videos/${id}?fields=adaptiveFormats&local=true`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(3500),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { adaptiveFormats?: { url?: string; bitrate?: string; type?: string }[] };
  const audio = (data.adaptiveFormats ?? []).filter((f) => (f.type ?? '').startsWith('audio/') && typeof f.url === 'string');
  if (!audio.length) return null;
  audio.sort((x, y) => bitrateOf(y.bitrate) - bitrateOf(x.bitrate));
  return (audio.find((f) => (f.type ?? '').includes('mp4')) ?? audio[0]).url ?? null;
}

/** The first playable audio URL any community extractor yields, or null. */
async function resolveCommunity(id: string): Promise<string | null> {
  const attempts = [
    ...PIPED.map((b) => fromPiped(b, id)),
    ...INVIDIOUS.map((b) => fromInvidious(b, id)),
  ].map((p) => p.then((u) => (u ? u : Promise.reject(new Error('empty')))));
  if (!attempts.length) return null;
  try {
    return await Promise.any(attempts);
  } catch {
    return null;
  }
}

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
  /**
   * How long the VIDEO is. The only signal that can tell the song from a cover
   * of it — a cover shares the title, which is what makes it one. Bounded to
   * something that could plausibly be a track; anything else is ignored rather
   * than trusted.
   */
  const d = Number(params.get('d'));
  const seconds = Number.isFinite(d) && d > 20 && d < 7200 ? Math.round(d) : undefined;
  // A YouTube-sourced track (not an import): we hold the EXACT video, so a
  // JioSaavn substitute must match its length or we play the exact video —
  // otherwise a same-title different-length recording played as audio while the
  // embed showed the real song. Imports (strict absent) keep JioSaavn-first.
  const strict = params.get('strict') === '1';
  if (q) {
    const url = await resolveSaavn(q, a || undefined, seconds, strict);
    if (url) return NextResponse.redirect(url, REDIRECT);
    // A miss is normal (song not in JioSaavn's catalogue); fall through to any
    // configured YouTube extractor below before giving up.
  }

  // ── Fallback: extract the YouTube audio by video id ──
  const id = params.get('v') ?? '';
  const hasId = /^[A-Za-z0-9_-]{11}$/.test(id);

  // Free community extractors (Piped/Invidious) — the primary fallback when no
  // cobalt is configured, so a YouTube-only song still plays without the app
  // extracting on-device (the source of the rate-limit "server busy"). Tried
  // whether or not cobalt is set; cobalt (below) wins when it's available.
  if (hasId && !ENDPOINT) {
    const community = await resolveCommunity(id);
    if (community) return NextResponse.redirect(community, REDIRECT);
  }

  if (!ENDPOINT) {
    // Distinguish "an extractor was tried and missed THIS track" (404 — the
    // client should skip it but keep asking for others) from "there is no
    // extractor here at all" (501 — the client should STOP asking this session).
    //
    // Getting this wrong is what filled the logs with 404s: the app's probe
    // sends only `?v=`, so the old `q || hasId` test hit 404 every time — the app
    // never saw the 501 that makes it stop, and re-probed on every single track.
    // Something was actually TRIED only if JioSaavn was searched (a `q`) or a
    // community extractor is configured; a bare `v=` with neither is "not
    // configured", which is 501.
    const tried = !!q || PIPED.length > 0 || INVIDIOUS.length > 0;
    return NextResponse.json(
      { error: tried ? 'no audio for this track' : 'streaming not configured' },
      { status: tried ? 404 : 501 },
    );
  }

  if (!hasId) {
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
      // FAIL FAST. This extractor is an optional, best-effort fallback that most
      // deployments do not run — and a STREAM_ENDPOINT left pointing at a dead
      // or wrong host (a stale env var, a DNS that no longer resolves) must not
      // hold a listener on a stalled player. If it cannot answer in a few
      // seconds it is not going to, so give up and let the client fall back to
      // the YouTube embed (its normal path for a JioSaavn miss) right away. A
      // real cobalt instance answers well inside this.
      signal: AbortSignal.timeout(3_500),
    });

    if (!res.ok) {
      // Same shape as a JioSaavn miss, so the client treats it identically:
      // "no audio here" → play it on the embed instead of erroring out.
      return NextResponse.json({ error: 'no audio for this track' }, { status: 404 });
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
    // Timed out or the host did not resolve (a dead/misconfigured endpoint).
    // Treat it as a plain miss so the client falls back to the embed at once.
    return NextResponse.json({ error: 'no audio for this track' }, { status: 404 });
  }
}
