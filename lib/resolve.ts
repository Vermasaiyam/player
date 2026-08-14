/**
 * Matching a song title to a YouTube video, without an API key.
 *
 * YouTube's search results page embeds its data as JSON, so one fetch and a
 * scan gives us candidate video ids in result order. This is a title match, not
 * an exact identity — the request is filtered to videos and scored so that a
 * lyric video or a live cut loses to the real thing.
 *
 * Server-only: the search page cannot be fetched from a browser (no CORS).
 */

import { singleflight } from '@/lib/singleflight';

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// sp=EgIQAQ%3D%3D restricts results to videos (no channels, no playlists).
const VIDEO_ONLY = 'EgIQAQ%3D%3D';

const cache = new Map<string, { id: string; title: string } | null>();

/** Penalise the usual near-misses; reward an audio/official match. */
function score(title: string, index: number): number {
  const t = title.toLowerCase();
  let value = -index; // result order is a strong signal on its own

  if (/\b(official\s*(music\s*)?video|official\s*audio)\b/.test(t)) value += 4;
  if (/\b(audio|full\s*song)\b/.test(t)) value += 2;
  if (/\b(lyric|lyrics)\b/.test(t)) value -= 1;
  if (/\b(live|concert|tour|acoustic)\b/.test(t)) value -= 4;
  if (/\b(cover|karaoke|instrumental|remix|sped\s*up|slowed|reverb|8d|nightcore)\b/.test(t)) {
    value -= 7;
  }
  if (/\b(reaction|review|tutorial|behind the scenes|making of|teaser|trailer)\b/.test(t)) {
    value -= 9;
  }
  if (/\b(mix|mashup|jukebox|non\s*stop|full\s*album|playlist)\b/.test(t)) value -= 5;
  return value;
}

/**
 * Best YouTube video for a query. Returns null when nothing usable was found —
 * a normal outcome the queue treats as "skip this track".
 */
export async function resolveOnYouTube(
  query: string,
): Promise<{ id: string; title: string } | null> {
  const key = query.trim().toLowerCase();
  if (!key) return null;
  if (cache.has(key)) return cache.get(key) ?? null;

  // The most expensive call in the app — a ~1MB search page. Everyone importing
  // the same Spotify playlist wants the same handful of queries at the same
  // moment, so they share one fetch.
  return singleflight(`resolve:${key}`, () => search(key, query));
}

async function search(
  key: string,
  query: string,
): Promise<{ id: string; title: string } | null> {
  if (cache.has(key)) return cache.get(key) ?? null; // filled while we queued

  let html: string;
  try {
    const res = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=${VIDEO_ONLY}`,
      {
        headers: {
          'User-Agent': UA,
          'Accept-Language': 'en-US,en;q=0.9',
          /**
           * Pre-accepts the EU cookie notice. Without it, requests from a
           * datacenter IP (which is what a serverless deployment is) are
           * frequently answered with the consent interstitial instead of
           * results — the page parses fine, contains no videoIds, and every
           * Spotify track silently fails to match.
           */
          Cookie: 'CONSENT=YES+cb; SOCS=CAI',
        },
        next: { revalidate: 604_800 }, // a song's best match does not move
        signal: AbortSignal.timeout(9000),
      },
    );
    if (!res.ok) throw new Error(String(res.status));
    // A search page is ~1MB. Refuse to buffer an order of magnitude more.
    if (Number(res.headers.get('content-length')) > 10_000_000) return null;
    html = await res.text();
  } catch {
    return null; // not cached: a transient failure deserves a retry later
  }

  // Each result renders as {"videoId":"…","thumbnail":…,…"text":"<title>"…}
  const candidates: { id: string; title: string }[] = [];
  const seen = new Set<string>();
  const pattern =
    /"videoId":"([A-Za-z0-9_-]{11})","thumbnail"[\s\S]{0,600}?"text":"((?:[^"\\]|\\.){3,120})"/g;

  for (const match of html.matchAll(pattern)) {
    const [, id, rawTitle] = match;
    if (seen.has(id)) continue;
    seen.add(id);
    let title = rawTitle;
    try {
      title = JSON.parse(`"${rawTitle}"`) as string; // unescape & etc.
    } catch {
      /* keep the raw text */
    }
    candidates.push({ id, title });
    if (candidates.length >= 8) break;
  }

  /**
   * Fallback: ids without titles.
   *
   * The pattern above pairs each id with its title by relying on the exact
   * shape of YouTube's response, which they change without notice. When that
   * pairing breaks, every Spotify track fails to match — no video, so no
   * artwork and no playback — even though the ids are sitting right there in
   * the HTML.
   *
   * So if the strict pass found nothing, take the ids in result order and trust
   * that order instead of scoring. A first result that cannot be scored still
   * plays the right song the large majority of the time, which beats silence.
   */
  if (!candidates.length) {
    for (const match of html.matchAll(/"videoId":"([A-Za-z0-9_-]{11})"/g)) {
      const id = match[1];
      if (seen.has(id)) continue;
      seen.add(id);
      candidates.push({ id, title: '' });
      if (candidates.length >= 4) break;
    }
  }

  const best =
    candidates.length === 0
      ? null
      : candidates
          .map((c, i) => ({ c, s: score(c.title, i) }))
          .sort((a, b) => b.s - a.s)[0].c;

  if (cache.size > 4000) cache.clear();
  cache.set(key, best);
  return best;
}
