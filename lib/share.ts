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

export type ShareKind = 'playlist' | 'song' | 'app';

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
}): Share {
  const { kind, url } = input;

  if (kind === 'app') {
    return {
      title: 'Mehfil',
      text: 'Mehfil — paste any YouTube or Spotify playlist and it plays start to finish on one quiet screen. No account, no feed, no next-video roulette.',
      url,
    };
  }

  if (kind === 'song' && input.song) {
    const who = input.artist ? ` by ${shortTitle(input.artist, 40)}` : '';
    return {
      title: shortTitle(input.song),
      text: `${shortTitle(input.song)}${who} — playing on Mehfil. Open the link and it starts where I am.`,
      url,
    };
  }

  const name = shortTitle(input.listTitle?.trim() || 'A playlist');
  const songs = input.count && input.count > 0 ? ` · ${input.count} songs` : '';
  return {
    title: name,
    text: `${name}${songs} — on Mehfil, start to finish, no feed and nothing asking to be clicked. Open the link and press play.`,
    url,
  };
}

/** One string, for the clipboard and for apps that take only text. */
export function shareBlob(share: Share): string {
  return `${share.text}\n${share.url}`;
}
