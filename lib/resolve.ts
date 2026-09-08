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

/**
 * The RANKED LIST is cached, not just the winner — because the winner is
 * frequently unplayable. Indian labels (Saregama, T-Series, Zee, Sony) block
 * their official uploads from playing in embeds, and `score` rewards exactly
 * those titles — so for a Bollywood playlist the best-scored match was
 * routinely a video that loads its metadata and then ignores playVideo()
 * forever, with no error event. It cannot be detected from a server either:
 * YouTube's player endpoint answers a datacenter IP with UNPLAYABLE for every
 * video that exists (verified — including ones that play fine).
 *
 * So the client detects it the only place it can be detected — the embed
 * refusing to start — and asks again with that id EXCLUDED. The runner-up is
 * typically the "audio"/topic upload, which the same labels allow.
 */
const cache = new Map<string, { id: string; title: string }[] | null>();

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
 * Best YouTube video for a query — best that is not in `exclude`, which is how
 * a video the embed refused to play gets replaced by the next candidate rather
 * than silencing the song. Returns null when nothing usable was found — a
 * normal outcome the queue treats as "skip this track".
 */
export async function resolveOnYouTube(
  query: string,
  exclude: readonly string[] = [],
): Promise<{ id: string; title: string } | null> {
  const key = query.trim().toLowerCase();
  if (!key) return null;
  // The query is "artist title" (trackQuery). Prefer a candidate whose title
  // carries EVERY distinctive query word — so it names the artist, not just the
  // (common) title — before falling back to the top-scored hit. This keeps two
  // same-title songs by different artists on DIFFERENT video ids, so they don't
  // merge in Liked / a playlist; the fallback keeps playback working when no
  // result names the artist (the app can go id-less, but the web must play SOME
  // video). A titled candidate is required for the match — an id-only fallback
  // (title: '') can't be checked.
  const qWords = key.split(/\s+/).filter((w) => w.length > 2);
  const namesAll = (title: string) => {
    if (!title || !qWords.length) return false;
    const t = title.toLowerCase();
    return qWords.every((w) => t.includes(w));
  };
  const pick = (list: { id: string; title: string }[] | null) => {
    const usable = (list ?? []).filter((c) => !exclude.includes(c.id));
    if (!usable.length) return null;
    return usable.find((c) => namesAll(c.title)) ?? usable[0];
  };
  if (cache.has(key)) return pick(cache.get(key) ?? null);

  // The most expensive call in the app — a ~1MB search page. Everyone importing
  // the same Spotify playlist wants the same handful of queries at the same
  // moment, so they share one fetch.
  return pick(await singleflight(`resolve:${key}`, () => search(key, query)));
}

/**
 * The ranked YouTube candidates for a query (best first) — the same list
 * `resolveOnYouTube` picks its winner from, exposed for SEARCH fallback where
 * JioSaavn lacks a song (international / less-famous artists). Only titled
 * candidates, since a title-less id can't be shown or de-duplicated. Shares the
 * same cache + singleflight, so it costs nothing extra once a query is warm.
 */
export async function youTubeCandidates(
  query: string,
): Promise<{ id: string; title: string }[]> {
  const key = query.trim().toLowerCase();
  if (!key) return [];
  const list = cache.has(key)
    ? cache.get(key) ?? null
    : await singleflight(`resolve:${key}`, () => search(key, query));
  return (list ?? []).filter((c) => c.title);
}

async function search(
  key: string,
  query: string,
): Promise<{ id: string; title: string }[] | null> {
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

  const ranked = candidates
    .map((c, i) => ({ c, s: score(c.title, i) }))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.c);

  if (cache.size > 4000) cache.clear();
  cache.set(key, ranked.length ? ranked : null);
  return ranked.length ? ranked : null;
}
