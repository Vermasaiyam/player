import { NextResponse } from 'next/server';
import { cleanTitle, splitArtist } from '@/lib/format';
import { withEncryptedResponse } from '@/lib/responseEncryption';
import { singleflight } from '@/lib/singleflight';

/**
 * Track/playlist titles via YouTube's public oEmbed endpoint — no API key, no
 * quota. Called server-side so the browser gets one cacheable response instead
 * of N cross-origin requests (a real difference on a slow connection).
 */

export const runtime = 'nodejs';
const DAY = 86_400;
const MAX_IDS = 60;
const CONCURRENCY = 8;

type Meta = { title: string; artist: string };

// ponytail: per-instance Map on top of the fetch cache. Swap for Redis (ioredis
// is already used in control-hub) only if cold-start misses ever show up in the
// Performance dashboard.
const mem = new Map<string, Meta | null>();

async function oembed(url: string): Promise<{ title: string; author_name?: string } | null> {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`,
      { next: { revalidate: DAY }, signal: AbortSignal.timeout(6000) },
    );
    if (!res.ok) return null;
    return (await res.json()) as { title: string; author_name?: string };
  } catch {
    return null; // private / deleted / region-blocked / timeout — caller skips it
  }
}

async function videoMeta(id: string): Promise<Meta | null> {
  if (mem.has(id)) return mem.get(id) ?? null;

  // Coalesced: a playlist shared with thousands of people arrives as thousands
  // of simultaneous misses on the same ids. Without this, each one is its own
  // oEmbed call and YouTube starts refusing us.
  return singleflight(`meta:${id}`, async () => {
    if (mem.has(id)) return mem.get(id) ?? null; // filled while we queued

    const data = await oembed(`https://www.youtube.com/watch?v=${id}`);
    const meta = data
      ? (() => {
          const { title, artist } = splitArtist(cleanTitle(data.title), data.author_name);
          return { title, artist };
        })()
      : null;
    if (mem.size > 5000) mem.clear();
    mem.set(id, meta);
    return meta;
  });
}

/** Runs `worker` over `items` with a fixed number of lanes. */
async function pool<T, R>(items: T[], worker: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
      while (cursor < items.length) {
        const i = cursor++;
        out[i] = await worker(items[i]);
      }
    }),
  );
  return out;
}

export const GET = withEncryptedResponse(async (request) => {
  const params = new URL(request.url).searchParams;

  const ids = (params.get('ids') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^[A-Za-z0-9_-]{11}$/.test(s))
    .slice(0, MAX_IDS);

  const list = params.get('list');
  const listId = list && /^[A-Za-z0-9_-]{12,64}$/.test(list) ? list : null;

  const [metas, listData] = await Promise.all([
    pool(ids, videoMeta),
    listId ? oembed(`https://www.youtube.com/playlist?list=${listId}`) : Promise.resolve(null),
  ]);

  const tracks: Record<string, Meta> = {};
  ids.forEach((id, i) => {
    const m = metas[i];
    if (m) tracks[id] = m;
  });

  // An encrypted response is per-tab, so `withEncryptedResponse` replaces this
  // with `private, no-store`. The header still applies on the fail-open path,
  // and the expensive part (the upstream oEmbed calls) stays cached either way
  // by the in-process Map plus Next's fetch cache.
  return NextResponse.json(
    { tracks, list: listData ? { title: cleanTitle(listData.title) } : null },
    { headers: { 'Cache-Control': `public, s-maxage=${DAY}, stale-while-revalidate=604800` } },
  );
});
