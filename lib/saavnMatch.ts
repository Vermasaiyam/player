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
    artistMap?: { primary_artists?: { name?: string }[] };
  };
};

/**
 * Choose the result that best matches the wanted title (and artist), so a cover,
 * remix or a same-titled different song does not win just for ranking first.
 * Returns the top playable hit as a last resort when nothing scores.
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

    if (rt === wt) score += 10;
    else if (rt.includes(wt) || wt.includes(rt)) score += 6;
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

    // Penalise variants unless the wanted title actually asked for them.
    for (const junk of ['remix', 'lofi', 'lo fi', 'cover', 'karaoke', 'instrumental',
      'live', 'reverb', 'slowed', 'sped up', 'mashup', '8d', 'chipmunk']) {
      if (rt.includes(junk) && !wt.includes(junk)) score -= 4;
    }

    if (score > bestScore) {
      bestScore = score;
      best = r;
    }
  });

  return best ?? results.find((r) => r.more_info?.encrypted_media_url);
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
