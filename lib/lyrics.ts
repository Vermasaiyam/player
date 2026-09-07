import { apiFetch } from '@/lib/responseCipher';
import { cacheGet, cacheSet } from '@/lib/trackCache';

export type LyricLine = { at: number; text: string };
export type LyricsResult = {
  lines: LyricLine[];
  /** true when the lines carry real timestamps and can follow playback. */
  synced: boolean;
  matched: { title: string | null; artist: string | null } | null;
};

const cache = new Map<string, LyricsResult | null>();

/**
 * Parses an LRC body into timed lines.
 *
 * `[01:23.45] text` — a line can carry several timestamps (repeated choruses),
 * and metadata tags like `[ar: …]` must not be mistaken for one.
 */
export function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];

  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!stamps.length) continue;

    const text = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const [, mm, ss, frac] of stamps) {
      // A 2-digit fraction is centiseconds, 3 is milliseconds.
      const fraction = frac ? Number(frac) / (frac.length === 3 ? 1000 : 100) : 0;
      lines.push({ at: Number(mm) * 60 + Number(ss) + fraction, text });
    }
  }

  return lines.sort((a, b) => a.at - b.at);
}

/** Lyrics for a track, memoised per session. null means "none found". */
export async function fetchLyrics(
  title: string,
  artist: string,
  duration: number,
  signal?: AbortSignal,
): Promise<LyricsResult | null> {
  const key = `${title}|${artist}`;
  if (cache.has(key)) return cache.get(key) ?? null;

  /**
   * Kept across visits, both to spare a slow connection the round trip and
   * because LRCLIB is volunteer-run — asking twice for the same song a listener
   * plays every day is our cost to avoid, not theirs.
   */
  const stored = cacheGet<LyricsResult>('lyrics', key);
  if (stored?.lines?.length) {
    cache.set(key, stored);
    return stored;
  }

  const qs = new URLSearchParams({ title });
  if (artist) qs.set('artist', artist);
  if (duration > 0) qs.set('duration', String(Math.round(duration)));

  const data = await apiFetch<{
    found: boolean;
    synced: string | null;
    plain: string | null;
    matched: { title: string | null; artist: string | null } | null;
  }>(`/api/lyrics?${qs}`, { signal });

  let result: LyricsResult | null = null;
  if (data?.found) {
    const timed = data.synced ? parseLrc(data.synced) : [];
    result = timed.length
      ? { lines: timed, synced: true, matched: data.matched }
      : {
          lines: (data.plain ?? '')
            .split(/\r?\n/)
            .map((text) => ({ at: -1, text: text.trim() }))
            .filter((l) => l.text),
          synced: false,
          matched: data.matched,
        };
    if (!result.lines.length) result = null;
  }

  cache.set(key, result);
  // Only real hits: a miss is often just a failed request, and persisting it
  // would mean this song never gets lyrics again on this device.
  if (result) cacheSet('lyrics', key, result);
  return result;
}

/** Index of the line that should be highlighted at `position`, or -1. */
export function activeLine(lines: LyricLine[], position: number): number {
  if (!lines.length || lines[0].at < 0) return -1;
  let low = 0;
  let high = lines.length - 1;
  let found = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lines[mid].at <= position) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  // Skip the blank/marker lines LRC files place over an instrumental intro (and
  // between verses): highlight the last actually-sung line, so lyrics don't crawl
  // line-by-line through a long intro.
  while (found >= 0 && !lines[found].text.trim()) found--;
  return found;
}
