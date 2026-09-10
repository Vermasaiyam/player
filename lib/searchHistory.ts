/**
 * Recent searches — the words that led somewhere, kept as tappable chips under
 * an empty search box. Mirrors the app's SearchHistoryService: newest first,
 * one entry per term (case-insensitive), twelve at most, and a pasted link is
 * never a search term (the caller checks that).
 *
 * NO IMPORTS: `npm test` runs this file type-stripped under `node --test`.
 */

export const MAX_RECENT_SEARCHES = 12;

export function addRecentSearch(list: readonly string[], term: string): string[] {
  const t = term.trim();
  if (!t) return [...list];
  const rest = list.filter((e) => e.toLowerCase() !== t.toLowerCase());
  return [t, ...rest].slice(0, MAX_RECENT_SEARCHES);
}

export function removeRecentSearch(list: readonly string[], term: string): string[] {
  return list.filter((e) => e !== term);
}
