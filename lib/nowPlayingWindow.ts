/**
 * Which slice of the queue home shows under "Now playing".
 *
 * Its own module, free of JSX, so `node --test` can load it directly — and
 * because the clamp is exactly where an off-by-one would hide.
 */

/** Enough to see where you are and what is coming, without burying the shelves. */
export const SHOWN = 6;

/**
 * Starts at the song playing, pulled back only far enough to keep `shown` rows
 * on screen at the end of the list. Forty minutes into a playlist, the top of
 * it is the least useful thing to be shown.
 */
export function windowStart(index: number, length: number, shown = SHOWN): number {
  if (length <= shown) return 0;
  return Math.min(Math.max(index, 0), length - shown);
}
