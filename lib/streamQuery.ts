/**
 * Building the `/api/stream` query for a track — and the one field that must
 * not be sent blind.
 *
 * `Track.artist` means two different things depending on where the queue came
 * from, and the difference is not visible in the value:
 *
 *   - an IMPORT (Spotify, Apple, JioSaavn) carries a real credit —
 *     "Arijit Singh", "Varun Jain, Sachin-Jigar"
 *   - a YOUTUBE playlist carries the UPLOADER'S CHANNEL, because that is all
 *     oEmbed and `getVideoData` return — "T-Series", "Sony Music India", "YRF"
 *
 * A channel name matches no credit JioSaavn holds, so once the scorer began
 * treating an artist mismatch as evidence of a cover, every track of every
 * YouTube playlist scored below the bar, resolved to nothing, and was skipped —
 * the whole list silently thumbnail-cycling through its retry ladder and
 * playing nothing at all.
 *
 * So the artist is sent only when it is known to BE an artist. `sourceUrl` is
 * exactly that flag: it holds the import's URL and is null for everything that
 * came from YouTube. It is persisted with the queue, so lists saved before this
 * are read correctly too.
 *
 * Losing the artist on a YouTube list costs only the cover protection, and the
 * title still has to match. Sending a channel name cost the entire list.
 */

export function streamQuery(t: {
  videoId: string;
  title?: string;
  artist?: string;
  /** The stored search string, all an unmatched import entry has. */
  query?: string;
  /** The queue came from an import, so `artist` is a credit and not a channel. */
  imported: boolean;
  /**
   * The track came from a JioSaavn catalogue search (a home shelf, radio). Like
   * an import, its `artist` is a real credit and it resolves JioSaavn-first —
   * NOT an exact-YouTube play — so the artist is sent and strict is not forced.
   */
  saavn?: boolean;
  /**
   * A real singer recovered from a "Song | Artist | Show" title (see
   * artistFromVideoTitle). Sent to the matcher EVEN for a YouTube track — it's
   * the credit, not the uploader channel — so a wrong same-title cover is scored
   * down instead of played. The caller parses it; a channel-only title yields
   * none and nothing changes.
   */
  realArtist?: string;
  /**
   * How long the video is, when the queue knows. Sent so the match can be
   * checked against it: a cover has the same title as the song, so length is
   * the only thing that separates them.
   */
  seconds?: number;
}): string {
  const v = `v=${encodeURIComponent(t.videoId)}`;
  const q = t.title || t.query || '';
  if (!q) return `/api/stream?${v}`;
  // An import OR a JioSaavn-search track carries a REAL credit (not a YouTube
  // uploader channel), and both resolve JioSaavn-first rather than holding an
  // exact video — so both send the artist and neither forces a strict match.
  const trusted = t.imported || !!t.saavn;
  const credit = t.realArtist || (trusted && t.artist ? t.artist : '');
  const a = credit ? `&a=${encodeURIComponent(credit)}` : '';
  const d = t.seconds && t.seconds > 20 ? `&d=${Math.round(t.seconds)}` : '';
  // A YouTube-sourced track: we hold the exact video, so the matcher must verify
  // the length (or, with none, decline) — audio can then never differ from the
  // video. Imports and JioSaavn-search tracks carry a fuzzy video match, so they
  // keep JioSaavn-first.
  const strict = trusted ? '' : '&strict=1';
  return `/api/stream?q=${encodeURIComponent(q)}${a}${d}${strict}&${v}`;
}

/**
 * Does a `/api/stream` status mean the SONG cannot play through the audio
 * engine, rather than that this moment was a bad one?
 *
 * 404 is "not in the catalogue" and 501 is "nothing here can extract it" —
 * settled facts about the song, which is what makes them safe to act on from a
 * prewarm (`prewarmNext` in lib/actions) instead of waiting for the engine to
 * fail on the song at the gap between two tracks. A timeout, a 5xx or an
 * offline moment says nothing about the song and must never cost it its engine.
 */
export function noAudioHere(status: number): boolean {
  return status === 404 || status === 501;
}
