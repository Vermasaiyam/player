import { caps } from '@/lib/device';
import { trace } from '@/lib/firebase';
import { apiFetch } from '@/lib/responseCipher';
import { cacheGet, cacheSet, cacheSetMany } from '@/lib/trackCache';

export type TrackMeta = { title: string; artist: string };

/**
 * Smaller batches on a slow link. A 60-id request is one long round trip during
 * which the queue shows nothing; 20 means titles start landing three times
 * sooner, which is what someone on 3G actually experiences as "faster" even
 * though the total bytes are identical.
 */
const BATCH_FAST = 60;
const BATCH_SLOW = 20;

const cache = new Map<string, TrackMeta>();

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Titles for a set of video ids. Batched, memoised per session, and resolved
 * progressively: `onBatch` fires per chunk so the queue fills in from the top
 * instead of waiting on the slowest request.
 */
export async function fetchMeta(
  ids: string[],
  listId: string | null,
  onBatch: (metas: Record<string, TrackMeta>, listTitle?: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  const known: Record<string, TrackMeta> = {};
  const missing: string[] = [];
  for (const id of ids) {
    // Session memory first, then the cache that survived the last visit.
    const hit = cache.get(id) ?? cacheGet<TrackMeta>('meta', id);
    if (hit?.title) {
      known[id] = hit;
      cache.set(id, hit);
    } else {
      missing.push(id);
    }
  }
  // The playlist's own title is cached under a namespaced key in the same
  // store, so a revisit needs no request at all — without it, a fully cached
  // 200-track queue still paid for one round trip just to label the header.
  const listKey = listId ? `list:${listId}` : null;
  const cachedListTitle = listKey ? cacheGet<string>('meta', listKey) : undefined;

  if (Object.keys(known).length || cachedListTitle) {
    onBatch(known, cachedListTitle);
  }
  // Nothing left to ask for: every id is known and the list is already named.
  if (!missing.length && (!listId || cachedListTitle)) return;

  await trace('meta_fetch', async () => {
    const batches = chunk(missing, caps().slowNetwork ? BATCH_SLOW : BATCH_FAST);
    // First batch carries the list lookup so the header labels itself early.
    const jobs = (batches.length ? batches : [[]]).map(async (batch, i) => {
      const qs = new URLSearchParams();
      if (batch.length) qs.set('ids', batch.join(','));
      // Only ask for the list title if we do not already have it.
      if (i === 0 && listId && !cachedListTitle) qs.set('list', listId);
      try {
        // apiFetch attaches X-Enc-Key and decrypts the response envelope.
        const data = await apiFetch<{
          tracks: Record<string, TrackMeta>;
          list: { title: string } | null;
        }>(`/api/meta?${qs}`, { signal });
        if (!data?.tracks) return;
        for (const [id, meta] of Object.entries(data.tracks)) cache.set(id, meta);
        // Kept for the next visit, so this playlist never costs a request again.
        cacheSetMany('meta', data.tracks);
        if (listKey && data.list?.title) cacheSet('meta', listKey, data.list.title);
        onBatch(data.tracks, data.list?.title);
      } catch {
        /* offline or aborted — ids keep their placeholder label */
      }
    });
    await Promise.all(jobs);
  });
}
