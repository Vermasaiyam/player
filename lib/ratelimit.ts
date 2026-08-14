/**
 * Per-IP token bucket.
 *
 * The point is not to police users — it is that our upstreams are not ours.
 * One scripted client looping `/api/resolve` will get our server IP throttled
 * by YouTube, or lean on LRCLIB's volunteer hosting, and everybody else's
 * playlists break. The limit is generous enough that a real listener, even one
 * loading a 200-track playlist and importing from Spotify, never sees it.
 *
 * A bucket refills continuously rather than resetting on a window boundary, so
 * a burst is absorbed but a sustained flood is not — and there is no cliff at
 * the top of each minute where everyone retries at once.
 *
 * ponytail: in-memory, per instance. That is a real ceiling — with N edge
 * instances the effective limit is N × `capacity`, which is fine for protecting
 * upstreams and useless as a security control. If a determined attacker ever
 * matters, move the counter to Upstash/Redis (`@upstash/ratelimit` is a drop-in
 * for this signature); until then this costs one Map and no network hop.
 */

type Bucket = { tokens: number; updated: number };

const buckets = new Map<string, Bucket>();

/** Beyond this many distinct IPs, drop the coldest half rather than grow. */
const MAX_KEYS = 20_000;

export type Limit = { capacity: number; refillPerSec: number };

export type Verdict = { ok: boolean; remaining: number; retryAfter: number };

export function rateLimit(key: string, limit: Limit, now: number): Verdict {
  let bucket = buckets.get(key);

  if (!bucket) {
    if (buckets.size >= MAX_KEYS) evictCold(now);
    bucket = { tokens: limit.capacity, updated: now };
    buckets.set(key, bucket);
  }

  // Refill for the time that has passed since we last looked.
  const elapsedSec = Math.max(0, now - bucket.updated) / 1000;
  bucket.tokens = Math.min(limit.capacity, bucket.tokens + elapsedSec * limit.refillPerSec);
  bucket.updated = now;

  if (bucket.tokens < 1) {
    return {
      ok: false,
      remaining: 0,
      retryAfter: Math.ceil((1 - bucket.tokens) / limit.refillPerSec),
    };
  }

  bucket.tokens -= 1;
  return { ok: true, remaining: Math.floor(bucket.tokens), retryAfter: 0 };
}

/**
 * Evict buckets that have had time to refill completely — they carry no state
 * worth keeping, so dropping them cannot help a limited client.
 */
function evictCold(now: number): void {
  for (const [key, bucket] of buckets) {
    if (now - bucket.updated > 120_000) buckets.delete(key);
  }
  // Still full (a genuine flood of distinct IPs): clear rather than grow
  // without bound. Memory safety wins over precision here.
  if (buckets.size >= MAX_KEYS) buckets.clear();
}
