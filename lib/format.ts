/** Pure display helpers. Kept dependency-free so both server route and client use them. */

export function fmtTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

const NOISE = [
  /\((?:official\s*)?(?:music\s*)?(?:video|audio|lyric[s]?|visualizer|hd|4k)[^)]*\)/gi,
  /\[(?:official\s*)?(?:music\s*)?(?:video|audio|lyric[s]?|visualizer|hd|4k)[^\]]*\]/gi,
  /\((?:full\s*(?:song|video|audio)|with\s*lyrics|remaster(?:ed)?[^)]*)\)/gi,
  /\|\s*(?:full\s*(?:song|video)|official\s*(?:video|audio)|hd|4k)\s*$/gi,
  /\s*[-–|]\s*topic$/gi,
];

/** Strips the "(Official Video) [HD] | Full Song" tax off YouTube titles. */
export function cleanTitle(raw: string): string {
  let t = raw;
  for (const re of NOISE) t = t.replace(re, ' ');
  return t.replace(/\s{2,}/g, ' ').replace(/\s*[-–|]\s*$/, '').trim() || raw;
}

/** "Kumar Sanu - Jab Koi Baat" -> { artist, title }; falls back to the channel name. */
export function splitArtist(title: string, channel?: string): { title: string; artist: string } {
  const m = title.match(/^(.{2,40}?)\s+[-–—]\s+(.{2,})$/);
  if (m) return { artist: m[1].trim(), title: m[2].trim() };
  return { artist: (channel || '').replace(/\s*[-–]\s*Topic$/i, '').trim(), title };
}

export function thumbUrl(videoId: string, lite = false): string {
  return `https://i.ytimg.com/vi/${videoId}/${lite ? 'default' : 'mqdefault'}.jpg`;
}

/** A compilation / "best of" release rather than an original album — its cover
 * is a generic collage, so an original of the same song is preferred for the
 * artwork when the same song appears more than once. Matched loosely on the
 * album name. Mirrors the app's MehfilAudioHandler.isCompilationAlbum. */
export function isCompilationAlbum(album?: string | null): boolean {
  if (!album) return false;
  const a = album.toLowerCase();
  const hints = [
    'best of', 'hits', 'collection', 'trending', 'chartbuster', 'top ',
    'mashup', 'nonstop', 'non stop', 'non-stop', 'greatest', 'compilation',
    'classics', 'world music day', 'dil se dance', 'love songs', 'jukebox',
    'party mix', 'bollywood', 'romantic',
  ];
  return hints.some((h) => a.includes(h));
}

/**
 * The individual artists named in a joined credit — "Ikka, Dino James &
 * Badshah", "Lashcurry x Aditya Pushkarna", "Arijit Singh feat. Shreya" — so
 * tapping the credit can offer each one on its own (the "open this artist"
 * sheet). Splits on comma, ampersand, semicolon, a spaced "x", and feat/ft;
 * trims, drops empties and de-duplicates case-insensitively, keeping order.
 * Mirrors the app's artistNames (models/track.dart).
 */
export function artistNames(credit?: string | null): string[] {
  if (!credit) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of credit.split(/,|&|;|\s+x\s+|\s+feat\.?\s+|\s+ft\.?\s+/i)) {
    const name = part.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(name);
    }
  }
  return out;
}

/**
 * A normalized key for "the same song", used to de-duplicate search results so
 * the same title doesn't fill a queue as a dozen album/compilation versions
 * ("Tum Hi Ho", 'Tum Hi Ho (From "Aashiqui 2")' and "Apna Bana Le" x7 all
 * collapse to one). Drops any parenthetical suffix, lowercases, strips
 * punctuation. Empty for a title with no letters/digits. Mirrors the app's
 * songTitleKey.
 */
export function songTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
