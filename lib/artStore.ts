/**
 * The artist covers kept in the browser between visits — what is read back and
 * what is dropped. Pure, so it is tested without a DOM. See artistArt.ts.
 */
export const ART_STORE_KEY = 'mehfil.artistArt.v1';
export const ART_STORE_MAX = 300; // artists, oldest dropped — a few KB of JSON

/** The stored map, ignoring blanks and anything that is not a string. */
export function decodeArtStore(raw: string | null): Record<string, string> {
  if (!raw) return {};
  try {
    const j = JSON.parse(raw) as unknown;
    if (!j || typeof j !== 'object' || Array.isArray(j)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(j as Record<string, unknown>)) {
      if (typeof v === 'string' && v) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

/** What to store: the most recent entries, so this cannot grow forever. */
export function encodeArtStore(m: Map<string, string> | Record<string, string>): string {
  const entries = m instanceof Map ? [...m.entries()] : Object.entries(m);
  return JSON.stringify(Object.fromEntries(entries.slice(-ART_STORE_MAX)));
}
