/**
 * Spotify-style shuffle for a virtual queue: every song plays ONCE before any
 * repeats, instead of pure random which can play the same song twice in a row.
 *
 * A "bag" of already-served indices, kept here across calls and reset whenever
 * the queue changes (its `signature` — length + first song). Exported so the
 * no-repeat property can be tested without the store.
 */
let served = new Set<number>();
let sig = '';

/** Reset the bag — for tests, and whenever a fresh cycle is wanted. */
export function resetShuffle(): void {
  served = new Set();
  sig = '';
}

/**
 * Has the current shuffle pass served every playable track? Read-only (does not
 * touch the bag), so the ENDED handler can decide: repeat-off ends the pass
 * (→ radio), repeat-all reshuffles. A fresh queue (signature changed) is never
 * exhausted. Without this the pass re-cycled forever — shuffle + repeat-off
 * never stopped, unlike every player it's compared to.
 */
export function shuffleExhausted(
  length: number,
  current: number,
  isMissing: (i: number) => boolean,
  signature: string,
): boolean {
  if (signature !== sig) return false; // a full pass still lies ahead
  for (let i = 0; i < length; i++) {
    if (i !== current && !isMissing(i) && !served.has(i)) return false;
  }
  return true;
}

/** Start a fresh shuffle pass, keeping only [current] out of the next picks. */
export function recycleShuffle(current: number): void {
  served = new Set([current]);
}

/**
 * The next index for a no-repeat shuffle. `isMissing(i)` skips tracks nothing
 * matched. `rand` is injectable so a test can be deterministic.
 */
export function shufflePick(
  length: number,
  current: number,
  isMissing: (i: number) => boolean,
  signature: string,
  rand: () => number = Math.random,
): number {
  if (signature !== sig) {
    sig = signature;
    served = new Set();
  }
  served.add(current);
  const choices = (): number[] => {
    const out: number[] = [];
    for (let i = 0; i < length; i++) {
      if (i !== current && !isMissing(i) && !served.has(i)) out.push(i);
    }
    return out;
  };
  let pool = choices();
  if (pool.length === 0) {
    // Cycle done — start fresh, keeping only the current song out.
    served = new Set([current]);
    pool = choices();
  }
  if (pool.length === 0) return current;
  const pick = pool[Math.floor(rand() * pool.length)];
  served.add(pick);
  return pick;
}
