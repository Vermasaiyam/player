/**
 * Blocks links in user-written text (the feedback box). A TRIPWIRE, not a URL
 * parser: it catches a link even when obfuscated to slip past a naive filter
 * (the word "dot", a space tucked before each dot as in "x .vercel .app", a
 * spaced "http : / /"), matching a scheme, a www host, a bare domain on a known
 * TLD, or a raw IPv4. Mirrors the backend `utils/noLinks.ts` and the app's
 * `no_links.dart`, so all three prohibit the same thing.
 *
 * Errs toward blocking — feedback never needs a web address — and only strips
 * spaces BEFORE a dot, never after, so an ordinary sentence boundary
 * ("Great app. Love it.") is not mistaken for a domain.
 */

// Common + country + shortener TLDs. Restricting to a known set keeps ordinary
// text with dots (a decimal, "Dr.Reddy", "e.g.") from tripping the domain rule.
const TLDS =
  'com|net|org|info|biz|online|site|shop|store|app|dev|xyz|club|live|page|blog|wiki|link|pro|name|mobi|' +
  'io|co|me|ly|be|gg|tv|fm|to|cc|ws|tk|ml|ga|cf|gq|' +
  'in|us|uk|ru|cn|de|fr|es|it|nl|br|au|ca|ph|pk|bd|lk|np|ae|sa|sg|my|id|vn|tr|ir|eu|jp|kr|za|ng|ke|' +
  'gov|edu|mil|int';

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s*[([{]?\s*dot\s*[)\]}]?\s*/g, '.') // "example (dot) com" → "example.com"
    .replace(/\s+\./g, '.') // "x .vercel .app" → "x.vercel.app" (space BEFORE a dot only)
    .replace(/:\s*\/\s*\//g, '://'); // "http : / /" → "http://"
}

const SCHEME = /\b(?:https?|ftps?|sftp|wss?|mailto|tel):/;
const WWW = /\bwww\.[a-z0-9-]/;
const DOMAIN = new RegExp(`\\b[a-z0-9][a-z0-9-]*\\.(?:${TLDS})\\b`);
const IPV4 = /\b\d{1,3}(?:\.\d{1,3}){3}\b/;

/** True if the text carries anything link-shaped (obfuscation-aware). */
export function containsLink(text: string): boolean {
  if (!text) return false;
  const n = normalize(text);
  return SCHEME.test(n) || WWW.test(n) || DOMAIN.test(n) || IPV4.test(n);
}
