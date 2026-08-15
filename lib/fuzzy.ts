/**
 * Fuzzy matching, small enough to run over every song you have ever played
 * without the page noticing.
 *
 * No library and no index-building: a few thousand short strings scored with
 * one pass each is well under a frame, and anything cleverer would be more code
 * to maintain than the feature is worth.
 *
 * No imports, so it can be unit-tested directly.
 */

/**
 * Folds a string down to what a search should actually compare.
 *
 * Accents are stripped so "Amour" finds "Amoúr", and punctuation goes so
 * "Tere Vaaste (From ...)" is not a different string from "tere vaaste".
 * Devanagari is left alone — it has no case and no accents to fold.
 */
export function fold(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    // Only the combining marks NFD produces for Latin accents.
    .replace(/[̀-ͯ]/g, '')
    /**
     * `\p{M}` is kept, and its absence was a real bug.
     *
     * Devanagari vowel signs are MARKS, not letters, so `[^\p{L}\p{N}]` deleted
     * every matra: "सुर में डूबा" folded to "स र म ड ब" and no Hindi search
     * could match anything. Latin accents are already gone by this point, so
     * keeping marks costs nothing.
     */
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim();
}

/**
 * How well `query` matches `text`, 0 for not at all. Higher is better.
 *
 * Three tiers, because they are genuinely different qualities of match and
 * ranking them together by one number is what makes a search feel right:
 *
 *   - the text starts with the query, or a word in it does — what you meant;
 *   - the text contains the query — probably what you meant;
 *   - the query's letters appear in order — a typo, or half-remembered.
 */
export function score(query: string, text: string): number {
  if (!query) return 0;
  const q = fold(query);
  const t = fold(text);
  if (!q || !t) return 0;

  if (t === q) return 1000;
  if (t.startsWith(q)) return 900 - Math.min(t.length - q.length, 100);

  // A word boundary counts as a start: searching "vaaste" should find
  // "Tere Vaaste" nearly as strongly as searching "tere".
  const atWord = t.indexOf(` ${q}`);
  if (atWord >= 0) return 800 - Math.min(atWord, 100);

  const at = t.indexOf(q);
  if (at >= 0) return 600 - Math.min(at, 100);

  // Subsequence: every letter of the query, in order, anywhere. Scored by how
  // tightly packed the run is, so "tvaas" beats a match strewn across a
  // paragraph.
  let i = 0;
  let first = -1;
  let last = -1;
  for (let j = 0; j < t.length && i < q.length; j++) {
    if (t[j] === q[i]) {
      if (first < 0) first = j;
      last = j;
      i++;
    }
  }
  if (i < q.length) return 0;

  const spread = last - first + 1;
  // Never let a loose subsequence outrank a real substring hit.
  return Math.max(1, 400 - Math.min(spread - q.length, 380));
}

export type Scored<T> = { item: T; score: number; where: string };

/**
 * Ranks `items` against `query`, scoring several fields per item and keeping
 * the best one — plus WHERE it matched, so the result can say "in the lyrics"
 * rather than leaving you wondering why a song came up.
 */
export function rank<T>(
  query: string,
  items: T[],
  fields: (item: T) => { text: string; where: string; weight?: number }[],
  limit = 40,
): Scored<T>[] {
  if (!fold(query)) return [];
  const out: Scored<T>[] = [];

  for (const item of items) {
    let best = 0;
    let where = '';
    for (const field of fields(item)) {
      if (!field.text) continue;
      const s = score(query, field.text) * (field.weight ?? 1);
      if (s > best) {
        best = s;
        where = field.where;
      }
    }
    if (best > 0) out.push({ item, score: best, where });
  }

  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}
