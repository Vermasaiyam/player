/**
 * The one part of reading a YouTube playlist that has no I/O in it — and the
 * part that breaks when YouTube rearranges its data, silently, by returning an
 * empty list that looks exactly like a private playlist.
 *
 * Kept apart from the fetching so it can be tested against a captured page.
 */

export type ListedTrack = { id: string; title: string };

/**
 * One page of a playlist is a hundred songs; the rest sits behind continuation
 * tokens, which is a great deal of machinery for the tail of a very long list.
 * The embed stops at 200 anyway, so a merged playlist and a loaded one end up in
 * the same neighbourhood.
 */
const MAX_TRACKS = 200;

/**
 * Pulls the songs out of a playlist page. Exported so it can be tested against
 * a captured page without going near the network — this is the part that breaks
 * when YouTube rearranges its data, and it breaks SILENTLY, by returning
 * nothing.
 */
export function parseListPage(html: string): ListedTrack[] {
  const blob = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
  if (!blob) return [];

  try {
    return parseListData(JSON.parse(blob[1]));
  } catch {
    return [];
  }
}

/**
 * The same walk over data that did not arrive inside a page — a mix comes back
 * as JSON from YouTube's own internal endpoint, in the same renderer shapes.
 */
export function parseListData(data: unknown): ListedTrack[] {
  const out: ListedTrack[] = [];
  const seen = new Set<string>();

  /**
   * A bounded walk, rather than a path into the response.
   *
   * YouTube rearranges this structure regularly — it recently replaced
   * `playlistVideoRenderer` with `lockupViewModel` wholesale, which is exactly
   * the kind of change that silently returns an empty playlist. Both shapes are
   * recognised, and anything carrying an id and a title is taken wherever it
   * happens to sit.
   */
  const walk = (node: unknown, depth: number): void => {
    if (out.length >= MAX_TRACKS || !node || typeof node !== 'object' || depth > 18) return;

    if (Array.isArray(node)) {
      for (const value of node) walk(value, depth + 1);
      return;
    }

    const record = node as Record<string, unknown>;

    const lockup = record.lockupViewModel as
      | { contentId?: unknown; metadata?: { lockupMetadataViewModel?: { title?: { content?: unknown } } } }
      | undefined;
    if (lockup?.contentId) {
      add(String(lockup.contentId), lockup.metadata?.lockupMetadataViewModel?.title?.content);
    }

    /**
     * The queue panel beside a video, which is how a MIX is served: it has no
     * playlist page of its own, only the panel next to whatever is playing.
     */
    const panel = record.playlistPanelVideoRenderer as
      | { videoId?: unknown; title?: { runs?: { text?: unknown }[]; simpleText?: unknown } }
      | undefined;
    if (panel?.videoId) {
      add(String(panel.videoId), panel.title?.simpleText ?? panel.title?.runs?.[0]?.text);
    }

    // The older shape, still served in some places.
    const legacy = record.playlistVideoRenderer as
      | { videoId?: unknown; title?: { runs?: { text?: unknown }[]; simpleText?: unknown } }
      | undefined;
    if (legacy?.videoId) {
      add(String(legacy.videoId), legacy.title?.runs?.[0]?.text ?? legacy.title?.simpleText);
    }

    for (const value of Object.values(record)) walk(value, depth + 1);
  };

  const add = (id: string, title: unknown): void => {
    // 11 characters, or it is not a video id — the walk sees a lot of ids.
    if (!/^[A-Za-z0-9_-]{11}$/.test(id) || seen.has(id)) return;
    seen.add(id);
    out.push({ id, title: typeof title === 'string' ? title : '' });
  };

  walk(data, 0);
  return out;
}

/**
 * Finds the mix by SHAPE rather than by path — a node carrying both a playlist
 * id and a list of contents. YouTube moves this structure around regularly, and
 * a hardcoded path fails silently by returning an empty mix; nothing else in
 * the response looks like this.
 */
export function findMix(node: unknown, depth: number): { title?: unknown; contents?: unknown } | null {
  if (!node || typeof node !== 'object' || depth > 8) return null;

  if (Array.isArray(node)) {
    for (const value of node) {
      const found = findMix(value, depth + 1);
      if (found) return found;
    }
    return null;
  }

  const record = node as Record<string, unknown>;
  if (record.playlistId && Array.isArray(record.contents)) return record;

  for (const value of Object.values(record)) {
    const found = findMix(value, depth + 1);
    if (found) return found;
  }
  return null;
}
