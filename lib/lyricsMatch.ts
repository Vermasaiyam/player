/**
 * Turning a YouTube video title into something a lyrics database recognises.
 *
 * This is the whole reason lyrics were missing for most songs, and it was never
 * LRCLIB's fault. A label does not upload "Kesariya" — it uploads
 *
 *   Kesariya - Full Video | Brahmastra | Ranbir Kapoor | Alia Bhatt | Pritam
 *
 * which matches nothing, because no such track name exists. Measured against
 * six real film songs, searching with the title as given found ONE. Searching
 * for the song name alone found all six.
 *
 * No imports on purpose, so it can be unit-tested directly.
 */

export type Candidate = {
  trackName?: string;
  artistName?: string;
  duration?: number;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
};

/**
 * Words a label adds for the algorithm rather than for the listener. Dropped
 * wherever they appear in the song name.
 */
const ROLE =
  /\b(?:full|official|new|latest)?\s*(?:video\s*song|lyrical\s*video|music\s*video|video|audio|song|lyrical|lyrics|reprise|teaser|trailer|promo)\b/gi;

/**
 * The song's actual name.
 *
 * Everything after the first separator is cast, film, label and credits — the
 * song is what comes before it. `(From "…")` goes too: LRCLIB stores the plain
 * name far more often than the soundtrack spelling.
 */
export function songName(title: string): string {
  const head = title.split(/\s*[|•·–—]\s*/)[0];
  const bare = head
    .replace(/\((?:from|out\s*of)[^)]*\)/gi, ' ')
    .replace(ROLE, ' ')
    // Stripping the role words out of "OBSESSED (Official Video)" leaves empty
    // brackets behind, and those get searched for literally.
    .replace(/\(\s*\)/g, ' ')
    .replace(/\[\s*\]/g, ' ');

  const cleaned = bare
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s\-–—:,]+$/, '')
    .trim();

  // Never return nothing: a title that is entirely role words is still better
  // searched for as itself than not searched for at all.
  return cleaned || head.trim() || title.trim();
}

const words = (s: string | undefined): Set<string> =>
  new Set((s ?? '').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);

/**
 * Picks the right recording out of a search result.
 *
 * Song names are not unique — searching "Shayad" returns the Hindi one and an
 * unrelated Persian song of the same name, and taking the first hit gave the
 * wrong lyrics with total confidence. Two signals settle it:
 *
 *   - the ARTIST, found by overlapping the candidate's artists with the video's
 *     own title and channel. A film upload lists its singers in the title, so
 *     the answer is usually sitting right there.
 *   - the DURATION, which rules out covers, edits and live versions.
 *
 * Artist agreement outranks duration: a different recording of the right song
 * is a far better answer than a perfectly-timed wrong one.
 */
export function pickLyrics(
  candidates: Candidate[],
  duration: number,
  /** The video's title and channel, used only to recognise the artist. */
  haystack: string,
): Candidate | null {
  const hay = words(haystack);
  const known = Number.isFinite(duration) && duration > 0;

  const scored = candidates
    .filter((c) => c.syncedLyrics || c.plainLyrics)
    .map((c) => {
      let overlap = 0;
      for (const w of words(c.artistName)) if (hay.has(w)) overlap++;
      return {
        c,
        overlap,
        // Unknown duration must not look like a perfect match, or a track whose
        // length we have not read yet would beat a genuinely close one.
        gap: known && c.duration ? Math.abs(c.duration - duration) : Number.POSITIVE_INFINITY,
        synced: c.syncedLyrics ? 1 : 0,
      };
    })
    // A 20s difference is a different recording, not this song — unless we have
    // no duration to judge by, in which case the artist has to carry it.
    .filter((s) => !known || s.gap <= 20 || s.overlap > 0)
    .sort((a, b) => b.overlap - a.overlap || a.gap - b.gap || b.synced - a.synced);

  return scored[0]?.c ?? null;
}
