/**
 * How much of a very long playlist Mehfil will play.
 *
 * The old ceiling was 200 and it was never ours: the YouTube embed simply stops
 * there, whatever the playlist holds. Reading the playlist page ourselves and
 * following its continuations gets the rest, at about a megabyte a hundred
 * songs — which is real work for our server, so it is not unbounded.
 *
 * Signed out, a thousand songs is far past any playlist people actually listen
 * through, and it costs at most ten upstream requests, once, before the CDN
 * answers everybody else. Signed in, the ceiling is high enough to be no
 * ceiling in practice — but there IS one, because "unlimited" and a scraper
 * that pages forever are not a promise anyone should make.
 */

export const GUEST_TRACK_LIMIT = 1000;
export const SIGNED_IN_TRACK_LIMIT = 5000;

export function trackLimit(signedIn: boolean): number {
  return signedIn ? SIGNED_IN_TRACK_LIMIT : GUEST_TRACK_LIMIT;
}

/** 1000 → "1,000". The counts here get big enough to be unreadable without it. */
export function commas(n: number): string {
  return n.toLocaleString('en-US');
}

/**
 * What to tell someone whose playlist is longer than we will play, in the words
 * they would use themselves — no "limit exceeded", no numbers without a reason,
 * and a way out where there is one.
 */
export function truncationNote(signedIn: boolean): string {
  // Never "unlimited": there is a ceiling either way, and a playlist longer
  // than the signed-in one would make that a lie the listener finds out about
  // three thousand songs in.
  return signedIn
    ? `This playlist is longer than ${commas(SIGNED_IN_TRACK_LIMIT)} songs. Mehfil has loaded the first ${commas(SIGNED_IN_TRACK_LIMIT)} — the rest is not here, and nothing after them will play.`
    : `This playlist is longer than ${commas(GUEST_TRACK_LIMIT)} songs, so Mehfil has loaded the first ${commas(GUEST_TRACK_LIMIT)}. Signing in — free, and quick — raises that to ${commas(SIGNED_IN_TRACK_LIMIT)}.`;
}
