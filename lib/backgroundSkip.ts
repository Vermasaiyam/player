/**
 * What to do with a track that will not play — and why being in the background
 * changes the answer.
 *
 * In front of the listener, a track that refuses is worth fighting for: the
 * retry ladder in `retryUnplayable` re-searches for a different upload, and
 * failing that the embed can still play it. Both are the right call when
 * somebody is watching, and neither is changed here.
 *
 * Behind a locked phone none of that holds. The embed will not play in the
 * background at all — that is the whole reason the audio engine exists — so
 * falling back to it is silence. The ladder costs up to three ~1MB YouTube
 * searches per track before it gives up, which is a long gap in the music for
 * an answer that usually cannot help: with the audio engine the track is
 * missing from JioSaavn's catalogue, and a different VIDEO id does not change
 * that. And the give-up threshold of six-in-a-row stops the queue dead while
 * perfectly playable tracks sit further down it, with nobody there to press
 * play.
 *
 * So while hidden: pass over what will not play here and keep going, bounded to
 * one sweep of the queue so a list that is wholly unplayable still comes to
 * rest instead of spinning.
 *
 * Kept as its own module, free of imports, so the rule can be tested without
 * the store, the DOM or a live player.
 */

export type Unplayable =
  /** The normal path: search for a replacement, then fall back or skip. */
  | 'retry'
  /** Straight on to the next track — this one cannot play where we are. */
  | 'skip'
  /** A whole sweep found nothing playable; stop rather than spin. */
  | 'stop';

export function unplayableAction(o: {
  /** The page is not on screen — `document.hidden`. */
  hidden: boolean;
  /** The engine in use can play in the background (the audio engine, not the embed). */
  backgroundEngine: boolean;
  queueLength: number;
  /** Tracks that have failed in a row, counting this one. */
  streak: number;
}): Unplayable {
  // Nothing to skip TO in a queue of one, so the normal fallback is still the
  // best there is: it plays as soon as the listener comes back.
  if (!o.hidden || !o.backgroundEngine || o.queueLength <= 1) return 'retry';
  return o.streak >= o.queueLength ? 'stop' : 'skip';
}
