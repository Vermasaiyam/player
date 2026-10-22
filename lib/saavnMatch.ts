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
    /** The full credit line: composers and singers together, comma separated. */
    music?: string;
    /** The album this pressing sits on — often the only place a cover admits it. */
    album?: string;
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

/**
 * Whole words only. As bare substrings these were landing inside ordinary
 * titles — 'live' inside "Alive", 'mix' inside "Mixtape" — and quietly
 * penalising the very song that was asked for.
 */
const VARIANT_RE = new RegExp(`\\b(${VARIANTS.join('|')})\\b`);

/**
 * Big enough to REJECT, not merely to demote. A variant of the right song
 * outscores nothing at all, so a small penalty still played the LoFi cut when
 * the original was missing from the catalogue. At this weight a variant only
 * survives when the wanted title asked for one — otherwise the pick falls
 * through to YouTube, which does have the original.
 *
 * 9 and not 8 because it has to outweigh the containment bonus plus an artist
 * match (7 + 5) and still land under MIN_SCORE. At 8 a LoFi cut scored exactly
 * 4.0 and squeaked through.
 */
const VARIANT_PENALTY = 9;

/**
 * A wrong-artist hit is a cover. Measured over a 59-song corpus, 54 of the 55
 * correct picks agreed with the requested artist and the single disagreement
 * was the bug this exists to stop: "Someone Like You" resolving to a filler
 * cover because Adele is not in JioSaavn's catalogue at all. Weighted to
 * overcome an exact title match, since an exact title is exactly what a cover
 * has. Only applied when the hit actually carries artist data — with nothing
 * to compare, silence is not evidence.
 */
const ARTIST_MISMATCH_PENALTY = 7;

/** Below this, a hit is a teaser or an interlude rather than the track. */
const SNIPPET_SECONDS = 90;

/**
 * How far a hit's length may sit from the video's and still be the same
 * recording. Generous: a YouTube upload often carries a few seconds of label
 * sting or a dialogue lead-in that the audio release does not.
 */
const lengthTolerance = (seconds: number) => Math.max(12, seconds * 0.08);

/**
 * What a matching length is worth, and what a wrong one costs.
 *
 * This is the only signal that can tell a song from a COVER OF IT, which is
 * the failure people actually notice: the picture says one recording and the
 * sound is another. Titles cannot — a cover has the same title, that is what
 * makes it a cover.
 *
 * A signal and not a filter, deliberately, and weaker than the variant
 * penalty: a live cut is often closer in length to a YouTube video than the
 * studio release is, and it must still lose.
 */
const LENGTH_MATCH = 4;
const LENGTH_MISS = 5;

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
  /** How long the video is, when the caller knows. Seconds. */
  wantSeconds?: number,
  /**
   * THE WHOLE ORIGINAL TITLE, credits and all — the part `clean` throws away.
   *
   * Used for one thing: seeing whether the film is named. See `sameRelease`.
   */
  context?: string,
  /**
   * We hold the EXACT video (a YouTube-sourced track, not an import): only an
   * exact-length match may substitute, so a different-length recording is never
   * played as audio over the real song. No film-cut forgiveness — the video is
   * the fallback. Off for imports, whose video is itself a fuzzy match.
   */
  strict = false,
): SaavnSong | undefined {
  if (results.length === 0) return undefined;
  const wt = norm(wantTitle);
  const wtTokens = new Set(wt.split(' ').filter(Boolean));
  const wa = artist ? norm(artist) : '';
  const haystack = context ?? '';

  let best: SaavnSong | undefined;
  let bestScore = -Infinity;
  results.forEach((r, i) => {
    if (!r.more_info?.encrypted_media_url) return; // unplayable, skip
    const rt = norm(r.title ?? '');

    // The shorter of the two as a fraction of the longer — so a one-word hit
    // like "War" being a substring of a long Short title does NOT count as a
    // match (it used to score +6 and play a wrong song).
    const ratio = Math.min(rt.length, wt.length) / Math.max(rt.length, wt.length, 1);
    const rtTokens = rt.split(' ').filter(Boolean);
    const rtSet = new Set(rtTokens);
    /**
     * Every word of the wanted title present in the hit's. This is what makes a
     * pasted YouTube title work: "Kesariya - Brahmastra" against JioSaavn's
     * "Kesariya (From \"Brahmastra\")" is far too long a hit to clear the length
     * ratio below, and used to score 2.5 on word overlap alone — under the bar,
     * so a perfectly good match resolved to nothing.
     *
     * Two words minimum. On a one-word title this would fire for any hit
     * containing that word, which is how "War" became a song from the film War.
     */
    const covers = wtTokens.size >= 2 && [...wtTokens].every((t) => rtSet.has(t));
    /**
     * The other direction: every word of the HIT appears in the wanted title.
     *
     * YouTube titles carry the film and the cast — "Tera Hone Laga Hoon
     * Lyrical - Ajab Prem Ki Ghazab Kahani" — and JioSaavn holds the song under
     * its bare name. Four of nine words matched, which scored 2.2 and lost, so
     * the song was called missing and the queue skipped it. A hit whose every
     * word is accounted for by what was asked for is a real match, not a
     * coincidence.
     *
     * Two words minimum, same as above: on one word this fires for any hit
     * whose title is a word of the query, which is how a mix seeded on "War"
     * would pick up anything called "War".
     */
    const explained = rtSet.size >= 2 && rtTokens.every((t) => wtTokens.has(t));
    /**
     * The same song, transliterated twice. Neither word breaks nor doubled
     * letters survive the trip from Devanagari: JioSaavn writes "Buttabomma"
     * where Spotify writes "Butta Bomma", and "Dil Kaa Jo Haal Hai" where
     * YouTube writes "Dil Ka Jo Haal Hai".
     *
     * Both cost real songs. The second one cost the WORST kind of miss: the
     * genuine Besharam track lost four-of-five words on `ka` vs `kaa`, scored
     * 4.0, and was beaten to 9.5 by an 8D cover whose spelling happened to be
     * identical — so the picture on screen was one song and the audio was
     * another.
     */
    const looseEqual = loosen(rt) === loosen(wt);
    let titleScore: number;
    if (rt === wt || looseEqual) titleScore = 10;
    else if (covers) titleScore = 7;
    else if (explained) titleScore = 6;
    else if ((rt.includes(wt) || wt.includes(rt)) && ratio >= 0.5) titleScore = 6;
    else {
      const shared = rtTokens.filter((t) => wtTokens.has(t)).length;
      titleScore = (shared / Math.max(wtTokens.size, 1)) * 5;
    }

    /**
     * No agreement on the title at all is not a match, whatever else lines up.
     * The artist bonus alone clears MIN_SCORE, so searching "Neene Modalu Sonu
     * Nigam" returned "Falak Dekhun" — a completely different song that happens
     * to be sung by Sonu Nigam. A hit has to share at least one word of the
     * title to be in the running.
     */
    if (titleScore <= 0) return;

    let score = titleScore - i * 0.5; // gentle nudge toward JioSaavn's own ranking

    if (wa) {
      /**
       * primary_artists and the subtitle only — deliberately NOT
       * `more_info.music`, which is the composer credit and still names the
       * original artist on a cover. Widening to it matched all 55 corpus picks
       * including the cover, which is another way of saying it matches
       * everything and distinguishes nothing.
       */
      const ra = norm(
        (r.more_info?.artistMap?.primary_artists ?? []).map((a) => a.name ?? '').join(' ') ||
          r.subtitle ||
          '',
      );
      // Words too short to identify anybody ("de", "la", "U2") cannot agree
      // or disagree, so they are not evidence either way.
      const waTokens = wa.split(' ').filter((t) => t.length > 2);
      if (ra) {
        const agrees = waTokens.some((t) => ra.includes(t));
        score += agrees ? 5 : -ARTIST_MISMATCH_PENALTY;
        /**
         * A HIT THAT NAMES ITS ARTISTS AND AGREES WITH NONE OF THEM IS A
         * DIFFERENT RECORDING — not a worse one, a different one.
         *
         * Five of the first eight reports from the report button were this:
         * another band's "Hysteria" at 226 seconds against Muse's at 227, so
         * the length gate waved it through and a penalty still lost to a
         * perfect title. Refusing costs nothing — the caller falls back to
         * YouTube, which has the real song — and one name in common is still
         * enough, because JioSaavn routinely credits fewer artists than an
         * import knows about.
         */
        if (!agrees && waTokens.length) return;
      }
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
    const askedForVariant = VARIANT_RE.test(wt);
    if (VARIANT_RE.test(rt) && !askedForVariant) score -= VARIANT_PENALTY;

    /**
     * The album often admits what the title hides. "Dil Ka Jo Haal Hai" by
     * Kamran Alam looks like a clean exact match until you notice it sits on
     * "8d Fever Of Love" — and it was beating the real Besharam recording,
     * which spells the title slightly differently.
     *
     * Half weight, on purpose. A title marker is the pressing describing
     * itself; an album name is weaker evidence — a genuine song can sit on a
     * compilation called "Party Mix" — so this breaks ties away from covers
     * without rejecting anything on its own.
     */
    const album = norm(r.more_info?.album ?? '');
    if (album && VARIANT_RE.test(album) && !askedForVariant) score -= VARIANT_PENALTY / 2;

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

    /**
     * Same song, or a cover of it? Length is the only thing that can say —
     * UNLESS the video names the film, in which case something better can.
     */
    if (wantSeconds && wantSeconds > 0 && seconds > 0) {
      const fits = Math.abs(seconds - wantSeconds) <= lengthTolerance(wantSeconds);
      // strict: only an exact-length match is eligible (the wrong-length cut is
      // rejected outright, no film-cut forgiveness) — the exact video plays it.
      if (!fits && strict) return; // skip this candidate
      score += fits ? LENGTH_MATCH : namesTheFilm(r, haystack, wt) ? 0 : -LENGTH_MISS;
    }

    if (score > bestScore) {
      bestScore = score;
      best = r;
    }
  });

  // Only a confident match — otherwise nothing, so the caller uses YouTube.
  return bestScore >= MIN_SCORE ? best : undefined;
}

/**
 * A title reduced to its bones for comparison: word breaks removed and runs of
 * the same letter collapsed, so aa/a, ee/e, oo/o and ll/l all read alike.
 *
 * Applied ONLY to the title-equality test, never inside `norm`: collapsing runs
 * everywhere would turn 'unplugged' into 'unpluged' and the variant list would
 * stop matching the very words it exists to catch.
 */
function loosen(s: string): string {
  return s.replace(/ /g, '').replace(/(.)\1+/g, '$1');
}

/** Lowercase, strip punctuation/diacritics to bare words for comparison. */
export function norm(s: string): string {
  return s
    // JioSaavn ships titles HTML-escaped: `Tere Vaaste (From &quot;Zara…`.
    // Left alone, `&quot;` becomes a stray 'quot' token in every comparison.
    .replace(/&(?:quot|apos|amp|lt|gt|nbsp|#0?39);/g, ' ')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // combining diacritical marks
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * A YouTube Short, which is never a song JioSaavn has.
 *
 * Shorts are vertical clips under a minute — a dance, a joke, a snippet of
 * somebody else's record — and a music catalogue has none of them. Searching
 * for one is a round trip that cannot succeed, and it happens before the video
 * can start, so it is time the listener spends looking at a stalled player.
 * Skipping it sends them straight to the video, which is the only thing that
 * was ever going to play.
 *
 * The `#` is required. Matching a bare "short" or "shorts" would catch real
 * titles — a song called "Short Story", a channel with Shorts in its name — and
 * the cost of being wrong is asymmetric: a false positive quietly loses that
 * song its background playback, while a false negative only wastes the round
 * trip this exists to save.
 */
export function isShort(title: string): boolean {
  return /#\s?(?:yt)?shorts?\b/i.test(title);
}

/**
 * Trim a messy, YouTube-style title into a clean search query: drop
 * "(Official Video)", "Lyrical", everything after a | / [ separator.
 */
const JUNK =
  /\b(full video song|full video|video song|official video|official audio|official music video|lyrical video|lyric video|lyrical|official|video|audio|song|hd|4k)\b/gi;

const strip = (s: string) => s.replace(JUNK, ' ').replace(/\s+/g, ' ').trim();

/**
 * A messy, YouTube-style title reduced to something worth searching for.
 *
 * Every one of these is a real title from a real playlist, and the first
 * segment is NOT always the song:
 *
 *   Kesariya - Brahmastra | Ranbir Kapoor | …   → Kesariya - Brahmastra
 *   Shape of You (Official Music Video)         → Shape of You
 *   Lyrical | Tum Ho Toh Song | Saiyaara | …    → Tum Ho Toh
 *   KK | Zara Sa - Audio Lyrical | Emraan …     → Zara Sa
 *
 * The old rule took the text before the first separator and stopped. On the
 * third it produced the EMPTY STRING — "Lyrical" is a junk word and there was
 * nothing else left — and searched for nothing at all; on the fourth it
 * refused to cut, because a two-letter first segment tripped a guard meant to
 * protect short titles, and searched the whole unreadable line.
 *
 * So every segment is tried in turn and the first that still has something in
 * it after the junk words are removed wins. Three characters is the bar: it
 * clears a two-letter initialism ("KK | Zara Sa …") while keeping a real
 * three-letter title — "WOH", "Woh" and their like are common song names, and
 * a 4-char floor dropped them, leaving only the welded-on artist string to
 * search, which found a different song.
 */
export function clean(raw: string): string {
  const t = raw.slice(0, 200);
  const segments: string[] = [];
  for (const segment of t.split(/[|(\[]/)) {
    const s = strip(segment);
    if (s.length >= 3) segments.push(s);
  }
  // Some uploads LEAD with a descriptor — "90s Romantic Song | Madhosh Dil Ki
  // Dhadkan | …", "Best Bollywood Song | …". The first segment then names no
  // song, and searching it picked a random compilation. Prefer the first
  // segment that still has real words once the generic ones are removed; fall
  // back to the first (old behaviour) when every segment reads generic.
  const real = segments.find((s) => !isGeneric(s));
  if (real) return real;
  if (segments.length) return segments[0];
  // Nothing survived: better the whole line than an empty search.
  return strip(t) || t.trim();
}

/**
 * Words that describe a compilation rather than name a song. A segment left
 * empty once these are removed ("90s Romantic Song", "Superhit Bollywood
 * Songs") is a descriptor, not a title — deliberately conservative, so an
 * ambiguous word that could be part of a real title (best, old, love, classic)
 * is NOT here.
 */
const GENERIC =
  /\b(full|video|songs?|audio|lyrical|lyrics?|official|music|hd|4k|remaster(?:ed)?|hits?|superhits?|blockbuster|evergreen|jukebox|collection|nonstop|non stop|romantic|romance|melody|melodies|bollywood|hindi|90s|80s|70s|60s|title|track|dance|item)\b/gi;

function isGeneric(segment: string): boolean {
  return (
    norm(segment)
      .replace(GENERIC, ' ')
      .replace(/\s+/g, ' ')
      .trim().length < 3
  );
}

/**
 * A TITLE THAT NAMES ITS ARTIST, SPLIT BACK INTO PARTS.
 *
 * Six of twenty-five songs in one real mix were missed for this alone —
 * "Anuv Jain - HUSN", "Zaroor – Aparshakti Khurana", "Saiyyan - Kailash Kher".
 * Searched whole, JioSaavn finds nothing; searched as "Husn" or "Zaroor", every
 * one of them is there. The catalogue indexes song titles, and a title with a
 * credit welded onto it is not one.
 *
 * WHICH SIDE IS THE SONG CANNOT BE KNOWN. Three of those six put the artist
 * first and three put it last, and no rule tells them apart — "Saiyyan" and
 * "Kailash Kher" are both perfectly plausible song titles. So both are
 * returned, in the order they appear, and the caller tries each.
 *
 * Trying a side that turns out to be the artist is safe rather than merely
 * cheap: `pickBest` scores every candidate against the title it was given, so a
 * search for "Kailash Kher" that returns songs by Kailash Kher matches none of
 * them and comes back empty. A wrong side finds nothing; it does not find the
 * wrong thing.
 *
 * Only a dash with space around it. "Spider-Man" and "Lo-fi" are one word, and
 * an em dash inside a sentence is not a credit either.
 */
export function titleSides(cleaned: string): string[] {
  const parts = cleaned
    .split(/\s+[-–—]\s+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 4);
  // One part means there was no split worth making. More than two means a
  // string of credits, where the guess is no longer worth the round trips.
  return parts.length === 2 ? parts : [];
}

/**
 * DOES THE VIDEO NAME THE SAME FILM THIS RECORDING COMES FROM?
 *
 * Ten of twenty-five songs in one real mix were refused on length, and almost
 * every one was the same story: "Bulleya | Full Song | Sultan" runs 186s as a
 * film sequence and 373s as the album track. Length alone reads that as a
 * different recording, which is exactly what it is FOR — a cover is a different
 * recording of the same title — but here it is the official studio version of
 * the very song being asked for, cut down for the screen.
 *
 * A Hindi film title almost always names its film, and JioSaavn's `album` for a
 * film song IS the film. Both saying "Sultan" is a far stronger statement than
 * two durations disagreeing: a cover does not come from the same soundtrack.
 *
 * So the length penalty is FORGIVEN, not overturned — a right-length match
 * still outscores this one, so where both exist the exact cut still wins. Only
 * where the album version is the sole option does it get to play, and playing
 * the full studio song beats playing nothing.
 *
 * Not applied in video mode: the picture and the sound must agree there, and
 * the app puts video mode on the embed regardless of any of this.
 *
 * Guarded twice. Four characters, because a two-letter album name is in every
 * string. And never when the album is just the song's own name, which is what
 * a single's album field holds — that would forgive the length on every single
 * ever released, and covers are mostly of singles.
 */
export function namesTheFilm(song: SaavnSong, context: string, wantTitle: string): boolean {
  const haystack = norm(context);
  if (!haystack) return false;
  const album = norm(String(song.more_info?.album ?? ''));
  if (album.length < 4 || album === norm(wantTitle)) return false;
  return haystack.includes(album);
}
