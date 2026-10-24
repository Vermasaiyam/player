/**
 * The radio's songs, chosen out of each seed artist's catalogue.
 *
 * The old radio took the first six hits of every seed, in order — a pure
 * function of the seeds, so the same twenty songs came back every single time
 * ("after 2–3 songs the same fixed list starts playing"). This keeps the
 * relevance: the lists are interleaved by rank, so each seed is represented
 * best-first. It then draws from the whole pool with a bias toward the front,
 * so every run is a different — still on-genre — set. Songs played recently
 * are left out, unless dropping them leaves too few to fill the radio.
 *
 * Pure: `rand` is injectable, so the picking is testable without the store.
 * `keyOf` is passed in rather than imported so this stays dependency-free.
 */
export function pickRadio<T>(
  lists: T[][],
  keyOf: (item: T) => string,
  recent: Set<string>,
  take = 20,
  rand: () => number = Math.random,
): T[] {
  const seen = new Set<string>();
  const pool: T[] = [];
  const depth = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < depth; i++) {
    for (const l of lists) {
      const item = l[i];
      if (!item) continue;
      const k = keyOf(item);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      pool.push(item);
    }
  }
  // What was just heard is the complaint — skip it, unless skipping leaves too
  // little for a radio (a small catalogue), where repeats beat silence.
  let rest = pool.filter((item) => !recent.has(keyOf(item)));
  if (rest.length < take) rest = pool.slice();
  const out: T[] = [];
  while (out.length < take && rest.length) {
    // r² keeps the draw near the front of what is left (the best-ranked songs)
    // while still reaching the whole catalogue.
    const r = rand();
    out.push(...rest.splice(Math.floor(r * r * rest.length), 1));
  }
  return out;
}
