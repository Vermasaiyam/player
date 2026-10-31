/**
 * Which keyboard shortcuts keep acting while the key is held down.
 *
 * Holding a key is one press for almost everything. An operating system
 * repeats a held key about thirty times a second, and on Space that was
 * thirty play/pauses a second — enough store writes and re-renders that React
 * gave up part way through with "Maximum update depth exceeded" and the page
 * died under the listener's thumb. Reported live, with forty alternating
 * play/pause events 38ms apart behind it.
 *
 * Scrubbing and volume are the exceptions: holding the key there IS the
 * gesture, the same as on every other player.
 */
const REPEATABLE = new Set(['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'j', 'l']);

/** Whether an auto-repeated `keydown` for this key should still be acted on. */
export function actsOnRepeat(key: string): boolean {
  return REPEATABLE.has(key.toLowerCase());
}
