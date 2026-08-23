/**
 * The one part of reading a YouTube playlist that has no I/O in it — and the
 * part that breaks when YouTube rearranges its data, silently, by returning an
 * empty list that looks exactly like a private playlist.
 *
 * Kept apart from the fetching so it can be tested against a captured page.
 */

export type ListedTrack = {
  id: string;
  title: string;
  /**
   * How long the VIDEO is. Carried through so the audio chosen for it can be
   * checked against it — a title match alone cannot tell a song from a cover
   * of it, and length can.
   */
  seconds?: number;
};

/** YouTube writes lengths as "3:12" or "1:04:20". */
function toSeconds(text: unknown): number | undefined {
  if (typeof text !== 'string') return undefined;
  const parts = text.trim().split(':').map(Number);
  if (!parts.length || parts.length > 3 || parts.some((n) => !Number.isFinite(n))) return undefined;
  return parts.reduce((total, n) => total * 60 + n, 0) || undefined;
}

/**
 * A ceiling on ONE response, not on a playlist.
 *
 * A page of a playlist is a hundred songs and the rest sits behind continuation
 * tokens, which `lib/ytlist.ts` now follows — so this only guards against a
 * single absurd response, and the real limit lives with the caller who knows
 * whose playlist it is.
 */
const MAX_TRACKS = 2000;

/**
 * Pulls the songs out of a playlist page. Exported so it can be tested against
 * a captured page without going near the network — this is the part that breaks
 * when YouTube rearranges its data, and it breaks SILENTLY, by returning
 * nothing.
 */
export function parseListPage(html: string): ListedTrack[] {
  return parseListPageData(html)?.tracks ?? [];
}

/**
 * The same read, keeping the continuation token so the caller can ask for the
 * rest of a long playlist. `null` means the page carried no data at all —
 * private, deleted, or a shape we no longer recognise.
 */
export function parseListPageData(
  html: string,
): { tracks: ListedTrack[]; continuation: string | null } | null {
  const blob = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
  if (!blob) return null;

  try {
    const data = JSON.parse(blob[1]);
    return { tracks: parseListData(data), continuation: findContinuation(data) };
  } catch {
    return null;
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
      | {
          videoId?: unknown;
          title?: { runs?: { text?: unknown }[]; simpleText?: unknown };
          lengthText?: { simpleText?: unknown };
        }
      | undefined;
    if (panel?.videoId) {
      add(
        String(panel.videoId),
        panel.title?.simpleText ?? panel.title?.runs?.[0]?.text,
        panel.lengthText?.simpleText,
      );
    }

    // The older shape, still served in some places.
    const legacy = record.playlistVideoRenderer as
      | {
          videoId?: unknown;
          title?: { runs?: { text?: unknown }[]; simpleText?: unknown };
          lengthText?: { simpleText?: unknown };
        }
      | undefined;
    if (legacy?.videoId) {
      add(
        String(legacy.videoId),
        legacy.title?.runs?.[0]?.text ?? legacy.title?.simpleText,
        legacy.lengthText?.simpleText,
      );
    }

    for (const value of Object.values(record)) walk(value, depth + 1);
  };

  const add = (id: string, title: unknown, length?: unknown): void => {
    // 11 characters, or it is not a video id — the walk sees a lot of ids.
    if (!/^[A-Za-z0-9_-]{11}$/.test(id) || seen.has(id)) return;
    seen.add(id);
    const seconds = toSeconds(length);
    // Only when there IS one. A stray `seconds: undefined` rides along into the
    // queue and then into Firestore, which rejects undefined field values by
    // throwing — the same fault that once broke library sync entirely.
    out.push({
      id,
      title: typeof title === 'string' ? title : '',
      ...(seconds ? { seconds } : {}),
    });
  };

  walk(data, 0);
  return out;
}

/**
 * The token for the NEXT hundred songs, if there are more.
 *
 * YouTube buries it in `continuationItemViewModel` (and, in the older shape,
 * `continuationItemRenderer`) at the end of the list it just handed over. Both
 * nest a `continuationCommand` carrying the token, and a page can hold more
 * than one — the sidebar rails have their own. Only tokens marked as a BROWSE
 * continuation are taken, which is what a playlist's own is, and the FIRST one
 * in document order, which is the one belonging to the list itself.
 *
 * Returning null means "that was the whole playlist", and it has to be right:
 * treating a missing token as an error would fail every short playlist, and
 * treating a foreign one as ours would append somebody else's recommendations.
 */
export function findContinuation(node: unknown, depth = 0): string | null {
  if (!node || typeof node !== 'object' || depth > 18) return null;

  if (Array.isArray(node)) {
    for (const value of node) {
      const found = findContinuation(value, depth + 1);
      if (found) return found;
    }
    return null;
  }

  const record = node as Record<string, unknown>;
  const command = record.continuationCommand as
    | { token?: unknown; request?: unknown }
    | undefined;
  if (
    command &&
    typeof command.token === 'string' &&
    command.token.length > 20 &&
    (command.request === undefined || command.request === 'CONTINUATION_REQUEST_TYPE_BROWSE')
  ) {
    return command.token;
  }

  for (const value of Object.values(record)) {
    const found = findContinuation(value, depth + 1);
    if (found) return found;
  }
  return null;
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
