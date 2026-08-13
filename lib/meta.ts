import { trace } from '@/lib/firebase';
import { apiFetch } from '@/lib/responseCipher';

export type TrackMeta = { title: string; artist: string };

const BATCH = 60;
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
    const hit = cache.get(id);
    if (hit) known[id] = hit;
    else missing.push(id);
  }
  if (Object.keys(known).length) onBatch(known);
  if (!missing.length && !listId) return;

  await trace('meta_fetch', async () => {
    const batches = chunk(missing, BATCH);
    // First batch carries the list lookup so the header labels itself early.
    const jobs = (batches.length ? batches : [[]]).map(async (batch, i) => {
      const qs = new URLSearchParams();
      if (batch.length) qs.set('ids', batch.join(','));
      if (i === 0 && listId) qs.set('list', listId);
      try {
        // apiFetch attaches X-Enc-Key and decrypts the response envelope.
        const data = await apiFetch<{
          tracks: Record<string, TrackMeta>;
          list: { title: string } | null;
        }>(`/api/meta?${qs}`, { signal });
        if (!data?.tracks) return;
        for (const [id, meta] of Object.entries(data.tracks)) cache.set(id, meta);
        onBatch(data.tracks, data.list?.title);
      } catch {
        /* offline or aborted — ids keep their placeholder label */
      }
    });
    await Promise.all(jobs);
  });
}
