/**
 * Choosing the right JioSaavn hit, and cleaning a query — the pure, testable
 * core of lib/saavn (kept import-free so the test can load it under `node
 * --test` without the DES/fetch machinery).
 */

export type SaavnSong = {
  title?: string;
  subtitle?: string;
  more_info?: {
    encrypted_media_url?: string;
    '320kbps'?: string | boolean;
    /** Seconds, as a string. JioSaavn reports this honestly, even for snippets. */
    duration?: string | number;
    artistMap?: { primary_artists?: { name?: string }[] };
  };
};

/**
 * A hit must clear this to be accepted. Below it, the wanted title barely
 * relates to any result — as happens for a YouTube Short or a non-song video —
 * and returning the top hit anyway plays a COMPLETELY WRONG song. Returning
 * nothing instead lets the caller fall back to YouTube, which plays the actual
 * audio. An exact title (+10) or a substring match (+6) clears it easily; only
 * a genuine 80%+ word overlap does on tokens alone — so real songs pass and
 * unrelated ones do not.
 */
const MIN_SCORE = 4;

/**
 * Titles that mean "a different recording of this song". Matched as plain
 * substrings against the normalised title, so 'mix' also covers 'Club Mix' and
 * 'Techno Mix', and 'remix' is kept separately only for readability.
 */
const VARIANTS = [
  'remix', 'mix', 'lofi', 'lo fi', 'cover', 'karaoke', 'instrumental', 'live', 'reverb',
  'slowed', 'sped up', 'mashup', '8d', 'chipmunk', 'unplugged', 'acoustic', 'reprise',
  'recreated', 'revisited', 'version', 'jhankar', 'snippet', 'teaser', 'duet',
];

/** Below this, a hit is a teaser or an interlude rather than the track. */
const SNIPPET_SECONDS = 90;

/**
 * Choose the result that best matches the wanted title (and artist), so a cover,
 * remix or a same-titled different song does not win just for ranking first.
 * Returns undefined when nothing matches with confidence — the caller then falls
 * back to YouTube rather than playing a wrong song.
 */
export function pickBest(
  results: SaavnSong[],
  wantTitle: string,
  artist?: string,
): SaavnSong | undefined {
  if (results.length === 0) return undefined;
  const wt = norm(wantTitle);
  const wtTokens = new Set(wt.split(' ').filter(Boolean));
  const wa = artist ? norm(artist) : '';

  let best: SaavnSong | undefined;
  let bestScore = -Infinity;
  results.forEach((r, i) => {
    if (!r.more_info?.encrypted_media_url) return; // unplayable, skip
    const rt = norm(r.title ?? '');
    let score = -i * 0.5; // gentle nudge toward JioSaavn's own ranking

    // The shorter of the two as a fraction of the longer — so a one-word hit
    // like "War" being a substring of a long Short title does NOT count as a
    // match (it used to score +6 and play a wrong song).
    const ratio = Math.min(rt.length, wt.length) / Math.max(rt.length, wt.length, 1);
    if (rt === wt) score += 10;
    else if ((rt.includes(wt) || wt.includes(rt)) && ratio >= 0.5) score += 6;
    else {
      const rtTokens = rt.split(' ').filter(Boolean);
      const shared = rtTokens.filter((t) => wtTokens.has(t)).length;
      score += (shared / Math.max(wtTokens.size, 1)) * 5;
    }

    if (wa) {
      const ra = norm(
        (r.more_info?.artistMap?.primary_artists ?? []).map((a) => a.name ?? '').join(' ') ||
          r.subtitle ||
          '',
      );
      const waTokens = wa.split(' ').filter(Boolean);
      if (waTokens.some((t) => t.length > 2 && ra.includes(t))) score += 5;
    }

    /**
     * Penalise variants unless the wanted title actually asked for them.
     *
     * This list is load-bearing, not decoration. A variant's title is SHORTER
     * than the real thing's ("Tere Vaaste - Unplugged" against "Tere Vaaste
     * (From \"Zara Hatke Zara Bachke\")"), which wins it the substring bonus the
     * full official title is too long to qualify for — so without a penalty
     * here the variant beats the real song, and an import plays a 55-second
     * unplugged cut of a three-minute track.
     */
    for (const junk of VARIANTS) {
      if (rt.includes(junk) && !wt.includes(junk)) score -= 4;
    }

    /**
     * A snippet is not the song. JioSaavn carries genuine sub-minute cuts —
     * unplugged teasers, interludes, promos — and reports their length
     * truthfully, so length alone catches the ones whose titles do not say what
     * they are. A penalty rather than a filter, because a handful of real songs
     * (album interludes) are honestly this short and should still win when
     * nothing else matches.
     */
    const seconds = Number(r.more_info?.duration ?? 0);
    if (seconds > 0 && seconds < SNIPPET_SECONDS) score -= 5;

    if (score > bestScore) {
      bestScore = score;
      best = r;
    }
  });

  // Only a confident match — otherwise nothing, so the caller uses YouTube.
  return bestScore >= MIN_SCORE ? best : undefined;
}

/** Lowercase, strip punctuation/diacritics to bare words for comparison. */
export function norm(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // combining diacritical marks
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Trim a messy, YouTube-style title into a clean search query: drop
 * "(Official Video)", "Lyrical", everything after a | / [ separator.
 */
export function clean(raw: string): string {
  let t = raw.slice(0, 200);
  const cut = t.search(/[|(\[]/);
  if (cut > 3) t = t.slice(0, cut);
  t = t.replace(
    /\b(full video song|full video|video song|official video|official audio|official music video|lyrical video|lyric video|lyrical|official|video|audio|song|hd|4k)\b/gi,
    ' ',
  );
  return t.replace(/\s+/g, ' ').trim();
}
