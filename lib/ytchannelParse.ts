/**
 * Reading the playlists off a YouTube channel page.
 *
 * No imports, so it can be tested without a network, a browser, or the rest of
 * the app compiling — the same reason `ytlistParse`, `fuzzy` and `syncPlan` are
 * split out. This parses a page YouTube can change at any time, and an empty
 * result looks exactly like a channel with no playlists, so it is the sort of
 * code that fails silently and therefore gets tests.
 */

export type ChannelPlaylist = {
  /** The playlist id — the same key the rest of the app uses for a saved list. */
  list: string;
  title: string;
  /** How many videos are in it, or 0 when the page did not say. */
  count: number;
};

export type ChannelPage = {
  /** The channel's own name, for telling somebody whose playlists these are. */
  channel: string;
  playlists: ChannelPlaylist[];
  continuation: string | null;
};

/**
 * Turns anything somebody might paste into the path segment of a channel.
 *
 * THIS IS A TRUST BOUNDARY. Whatever comes back is concatenated into a URL the
 * SERVER then fetches, so a permissive parser here is a request-forgery hole:
 * `@foo/../../admin`, `@foo?x=y`, a whole other host. Every branch below
 * validates the segment against a strict character class and returns null
 * rather than guessing — and `new URL()` cannot be relied on to sanitise it,
 * because it silently strips tabs and newlines while parsing.
 */
export function channelPath(input: string): string | null {
  const raw = input.trim().slice(0, 2048);
  if (!raw) return null;
  // Path traversal never survives into a channel handle — reject outright rather
  // than relying on URL normalisation to collapse it.
  if (raw.includes('..')) return null;

  const handle = /^@[A-Za-z0-9_.-]{1,60}$/;
  const name = /^[A-Za-z0-9_.-]{1,80}$/;
  const channelId = /^UC[A-Za-z0-9_-]{22}$/;
  // YouTube's own routes — never a channel handle, so a bare one of these is not
  // treated as "@word" (else youtube.com/watch would read as the channel @watch).
  const reserved = new Set([
    'watch', 'playlist', 'results', 'feed', 'shorts', 'embed', 'live', 'hashtag',
    'channel', 'c', 'user', 'gaming', 'premium', 'account', 'oembed', 'v', 'about',
  ]);
  const asName = (s: string): string | null =>
    name.test(s) && !reserved.has(s.toLowerCase()) ? `@${s}` : null;

  // A bare handle, which is what people copy out of the YouTube app.
  if (handle.test(raw)) return raw;
  if (channelId.test(raw)) return `channel/${raw}`;

  // Not a URL — treat a bare name as the handle they forgot to prefix with @,
  // so "saiyam5" works exactly like "@saiyam5" or "youtube.com/@saiyam5".
  const looksUrl = raw.includes('/') || /^https?:/i.test(raw) || /youtube\.com/i.test(raw);
  if (!looksUrl) return asName(raw);

  let url: URL;
  try {
    url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
  } catch {
    return null;
  }

  if (!/^((www|m|music)\.)?youtube\.com$/.test(url.hostname)) return null;

  const parts = url.pathname.split('/').filter(Boolean);
  if (!parts.length) return null;

  if (handle.test(parts[0])) return parts[0];
  if ((parts[0] === 'channel' || parts[0] === 'c' || parts[0] === 'user') && parts[1]) {
    const segment = parts[1];
    const ok = parts[0] === 'channel' ? channelId.test(segment) : name.test(segment);
    return ok ? `${parts[0]}/${segment}` : null;
  }
  // A bare name in the path (youtube.com/saiyam5) — the @ they left off. Not a
  // reserved route like /watch or /playlist.
  return asName(parts[0]);
}

/** Pulls the data blob out of a channel page, then reads it. */
export function parseChannelPage(html: string): ChannelPage | null {
  const blob = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
  if (!blob) return null;
  try {
    return parseChannelData(JSON.parse(blob[1]));
  } catch {
    return null;
  }
}

/**
 * Playlists out of a parsed page — or out of a continuation response, which
 * carries the same nodes without the surrounding page.
 */
export function parseChannelData(data: unknown): ChannelPage {
  const playlists: ChannelPlaylist[] = [];
  const seen = new Set<string>();

  /**
   * `contentType` is what separates a playlist from a video, and it has to be
   * checked: a channel page is mostly video lockups using the SAME node shape,
   * and an id-pattern check alone would sweep them in. Podcasts are playlists
   * wearing a different label — YouTube files a normal music playlist as
   * `PODCAST` often enough that dropping them loses real lists.
   */
  const walk = (node: unknown, depth: number): void => {
    if (depth > 30 || !node || typeof node !== 'object') return;

    if (Array.isArray(node)) {
      for (const child of node) walk(child, depth + 1);
      return;
    }

    const record = node as Record<string, unknown>;
    const lockup = record.lockupViewModel as Record<string, unknown> | undefined;
    if (lockup) {
      const id = typeof lockup.contentId === 'string' ? lockup.contentId : '';
      const kind = typeof lockup.contentType === 'string' ? lockup.contentType : '';
      const isList = kind.includes('PLAYLIST') || kind.includes('PODCAST');
      if (isList && /^[A-Za-z0-9_-]{12,64}$/.test(id) && !seen.has(id)) {
        seen.add(id);
        playlists.push({ list: id, title: lockupTitle(lockup) || 'Untitled playlist', count: lockupCount(lockup) });
      }
    }

    for (const value of Object.values(record)) walk(value, depth + 1);
  };

  walk(data, 0);

  return {
    channel: channelName(data),
    playlists,
    continuation: findChannelContinuation(data, 0),
  };
}

function lockupTitle(lockup: Record<string, unknown>): string {
  const metadata = (lockup.metadata as Record<string, unknown> | undefined)?.lockupMetadataViewModel as
    | Record<string, unknown>
    | undefined;
  const title = metadata?.title as Record<string, unknown> | undefined;
  return typeof title?.content === 'string' ? title.content : '';
}

/**
 * The count lives in a badge on the thumbnail, as words: "1 video",
 * "24 videos". Only the leading number is wanted, and a badge that says
 * something else entirely (a live marker, a language we did not ask for) must
 * read as "unknown" rather than as zero songs.
 */
function lockupCount(lockup: Record<string, unknown>): number {
  const text = findBadgeText(lockup, 0);
  const digits = text && /^\s*([\d,]+)/.exec(text);
  return digits ? Number(digits[1].replace(/,/g, '')) || 0 : 0;
}

function findBadgeText(node: unknown, depth: number): string | null {
  if (depth > 12 || !node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findBadgeText(child, depth + 1);
      if (found) return found;
    }
    return null;
  }
  const record = node as Record<string, unknown>;
  const badge = record.thumbnailBadgeViewModel as Record<string, unknown> | undefined;
  if (badge && typeof badge.text === 'string') return badge.text;
  for (const value of Object.values(record)) {
    const found = findBadgeText(value, depth + 1);
    if (found) return found;
  }
  return null;
}

function channelName(data: unknown): string {
  const metadata = (data as Record<string, unknown>)?.metadata as Record<string, unknown> | undefined;
  const renderer = metadata?.channelMetadataRenderer as Record<string, unknown> | undefined;
  return typeof renderer?.title === 'string' ? renderer.title : '';
}

/** The token for the next page of playlists, if there is one. */
export function findChannelContinuation(node: unknown, depth: number): string | null {
  if (depth > 30 || !node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findChannelContinuation(child, depth + 1);
      if (found) return found;
    }
    return null;
  }
  const record = node as Record<string, unknown>;
  const command = record.continuationCommand as Record<string, unknown> | undefined;
  if (command && typeof command.token === 'string') return command.token;
  for (const value of Object.values(record)) {
    const found = findChannelContinuation(value, depth + 1);
    if (found) return found;
  }
  return null;
}
