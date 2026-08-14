/**
 * In-flight request coalescing ("singleflight").
 *
 * WHY THIS EXISTS — it is the single most important thing here for scale.
 *
 * Every upstream we touch (YouTube oEmbed, YouTube search, LRCLIB, Spotify's
 * embed page) is someone else's service, rate-limited, and none of them are
 * ours to hammer. The caches in front of them only help AFTER the first
 * response lands. A cold entry that a lot of people want at once — a song
 * trending on Instagram, a playlist shared in a group — arrives as N concurrent
 * requests that all miss the cache, all fire upstream, and get us throttled or
 * IP-banned precisely when the traffic is real.
 *
 * So: the FIRST caller for a key does the work, and everyone who asks while it
 * is still running awaits that same promise. 50,000 concurrent listeners asking
 * for the same video title is one oEmbed call, not 50,000.
 *
 * The map holds promises, never results — caching results is the caller's job,
 * and an entry is removed as soon as it settles, so a failure is retried by the
 * next caller instead of being memoised as "no".
 *
 * ponytail: per-instance, which is the right scope — it collapses the burst on
 * each lambda, and Vercel gives one instance a lot of concurrent requests.
 * Cross-instance dedup needs Redis; add it only if upstream 429s survive this.
 */

const inflight = new Map<string, Promise<unknown>>();

export function singleflight<T>(key: string, work: () => Promise<T>): Promise<T> {
  const running = inflight.get(key) as Promise<T> | undefined;
  if (running) return running;

  // .finally() rather than then/catch: the entry must be released on rejection
  // too, or one upstream blip poisons that key until the instance recycles.
  const promise = work().finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, promise);
  return promise;
}

/** How many distinct upstream calls are open right now (diagnostics only). */
export function inflightCount(): number {
  return inflight.size;
}
