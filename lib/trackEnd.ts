/**
 * Has playback reached the end of this track?
 *
 * The audio element's own finite duration is authoritative; when a streamed
 * source reports none (Infinity/NaN), the length the queue already knows
 * (`expected`) stands in. 0.35s of slack fires the advance just before the
 * point a backgrounded stream tends to stall with no `ended` event — the reason
 * the queue used to sit paused on a finished song instead of playing the next.
 *
 * Import-free on purpose, so it can be tested without a DOM.
 */
export function reachedEnd(
  duration: number,
  expected: number | undefined,
  currentTime: number,
): boolean {
  const end = Number.isFinite(duration) && duration > 0 ? duration : expected ?? 0;
  return end > 0 && currentTime >= end - 0.35;
}
