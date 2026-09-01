/**
 * What gets sent when someone shares a room.
 *
 * A share is read somewhere else entirely — a chat, a status, a message to one
 * person — so the text has to stand on its own without the page around it. It
 * names what is being shared, says what happens when you open it, and stops.
 * No hashtags, no "check out this amazing", nothing that reads like an advert.
 *
 * No imports, so the wording is testable directly.
 */

export type ShareKind = 'playlist' | 'song' | 'app' | 'liked';

export type Share = {
  title: string;
  text: string;
  url: string;
};

/**
 * Bracketed qualifiers a share does not need. Deliberately narrow — only the
 * production notes, never a bracket that is part of the name, so
 * `Tere Vaaste (From "Zara Hatke")` keeps the bit that identifies the film.
 */
const NOISE =
  /\s*[([](?:official\s*)?(?:music\s*)?(?:video|audio|lyric(?:al|s)?|visualizer|hd|4k|\d+k\s*remaster(?:ed)?|remaster(?:ed)?)[^)\]]*[)\]]/gi;

/** Titles from YouTube run to a paragraph; a share needs a name, not a credit list. */
export function shortTitle(raw: string, max = 60): string {
  const head = (raw.split(/\s*[|•·]\s*/)[0].trim() || raw.trim()).replace(NOISE, '').trim();
  if (head.length <= max) return head;
  // Cut at a word so the ellipsis does not land mid-syllable.
  const cut = head.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * The message itself.
 *
 * `count` and `song` are only mentioned when they are actually known — a share
 * saying "0 songs" or naming an empty track is worse than one that says less.
 */
export function shareText(input: {
  kind: ShareKind;
  url: string;
  listTitle?: string;
  song?: string;
  artist?: string;
  count?: number;
  /**
   * A line about music to open with, chosen fresh each time by the caller (see
   * `shareQuote` in `lib/quotes.ts`). Passed in rather than picked here so this
   * module keeps having no imports and one message stays one testable string.
   */
  quote?: string;
}): Share {
  const { kind, url } = input;
  /**
   * The quote goes FIRST and the link LAST.
   *
   * A share is read in a chat, where the first line is all anyone sees before
   * deciding to open it — and where a bare link with nothing above it reads
   * like something forwarded by mistake. What it must never become is an
   * advert: one line about music, one line about what this is, and the link.
   */
  const opener = input.quote ? `${input.quote}\n\n` : '';

  if (kind === 'app') {
    return {
      title: 'Mehfil',
      text: `${opener}🎧 Mehfil — paste a playlist from YouTube, Spotify, Apple Music, JioSaavn, Gaana or Deezer and it plays start to finish on one quiet screen. No account, no feed, no next-video roulette.`,
      url,
    };
  }

  if (kind === 'song' && input.song) {
    const who = input.artist ? ` by ${shortTitle(input.artist, 40)}` : '';
    return {
      title: shortTitle(input.song),
      text: `${opener}🎵 ${shortTitle(input.song)}${who} — playing on Mehfil. Open the link and it starts where I am.`,
      url,
    };
  }

  const name = shortTitle(input.listTitle?.trim() || 'A playlist');
  const songs = input.count && input.count > 0 ? ` · ${input.count} songs` : '';
  return {
    title: name,
    text: `${opener}🎶 ${name}${songs} — on Mehfil, start to finish, no feed and nothing asking to be clicked. Open the link and press play.`,
    url,
  };
}

/** One string, for the clipboard and for apps that take only text. */
export function shareBlob(share: Share): string {
  return `${share.text}\n${share.url}`;
}
