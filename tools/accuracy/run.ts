/**
 * Accuracy harness for the JioSaavn match scorer. Runs the REAL pipeline —
 * lib/saavnMatch's clean() and pickBest(), the same search URL lib/saavn.ts
 * uses — over a multi-language corpus, then HEADs the winning CDN file so the
 * length reported is the length that would actually play.
 *
 * Not committed with the app: this talks to the live JioSaavn endpoint and is
 * a review tool, not a unit test.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { desEcbDecrypt } from '../../lib/des.ts';
import { clean, pickBest, titleSides, norm, type SaavnSong } from '../../lib/saavnMatch.ts';

const SEARCH =
  'https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=6&p=1&q=';
const KEY = Buffer.from('38346591', 'utf8');
const S = () => AbortSignal.timeout(12_000);

/** Reported so a pick's album can be eyeballed alongside its title. */
const VARIANT_WORDS =
  /\b(remix|mix|lofi|lo fi|cover|karaoke|instrumental|live|reverb|slowed|sped up|mashup|8d|chipmunk|unplugged|acoustic|reprise|recreated|revisited|version|jhankar|snippet|teaser|duet)\b/;

type Case = { lang: string; t: string; a: string };
type Row = Case & {
  query: string;
  picked: string | null;
  pickedArtist: string;
  declared: number;
  real: number;
  url?: string | null;
  flags: string[];
  alternatives: string[];
};

/** The URL the app would actually play, exactly as lib/saavn.ts builds it. */
function mediaUrl(song: SaavnSong): string | null {
  const enc = song.more_info?.encrypted_media_url;
  if (!enc) return null;
  let url: string;
  try {
    url = desEcbDecrypt(KEY, Buffer.from(enc, 'base64')).toString('utf8');
  } catch { return null; }
  const has320 = song.more_info?.['320kbps'] === true || song.more_info?.['320kbps'] === 'true';
  return has320 ? url.replace('_96.mp4', '_320.mp4') : url;
}

async function realSeconds(song: SaavnSong): Promise<number> {
  const url = mediaUrl(song);
  if (!url) return -1;
  const br = url.includes('_320.mp4') ? 320 : 96;
  try {
    const h = await fetch(url, { method: 'HEAD', signal: S() });
    const len = Number(h.headers.get('content-length') || 0);
    return len ? Math.round((len * 8) / (br * 1000)) : -1;
  } catch { return -1; }
}

async function search(q: string): Promise<SaavnSong[]> {
  try {
    const r = await fetch(SEARCH + encodeURIComponent(q), {
      headers: { Accept: 'application/json' }, signal: S(),
    });
    return ((await r.json()) as { results?: SaavnSong[] }).results ?? [];
  } catch { return []; }
}

async function run(c: Case): Promise<Row> {
  const wantTitle = clean(c.t);

  // Mirror lib/saavn.ts resolveSaavn exactly, so the harness measures what
  // actually plays: title+artist, then each "artist - song" side, then the
  // title alone (no artist scoring) as a last resort.
  const query = c.a ? `${wantTitle} ${c.a}` : wantTitle;
  let results = await search(query);
  let song = pickBest(results, wantTitle, c.a || undefined);
  let via = 'primary';
  if (!song) {
    for (const side of titleSides(wantTitle)) {
      const rs = await search(c.a ? `${side} ${c.a}` : side);
      const hit = pickBest(rs, side, c.a || undefined);
      if (hit) { song = hit; results = rs; via = 'side'; break; }
    }
  }
  if (!song && c.a) {
    const rs = await search(wantTitle); // title-only search, artist still scores
    const hit = pickBest(rs, wantTitle, c.a || undefined);
    if (hit) { song = hit; results = rs; via = 'title-only'; }
  }

  const flags: string[] = [];
  if (song && via !== 'primary') flags.push(`VIA-${via.toUpperCase()}`);
  const alternatives = results.map(
    (r) => `${String(r.title).replace(/&quot;/g, '"').slice(0, 40)} [${r.more_info?.duration ?? '?'}s]`,
  );

  if (!song) {
    // Not automatically wrong: nothing confident means the caller uses YouTube.
    flags.push(results.length ? 'NO-PICK' : 'NO-RESULTS');
    return { ...c, query, picked: null, pickedArtist: '', declared: 0, real: 0, url: null, flags, alternatives };
  }

  const title = String(song.title ?? '').replace(/&quot;/g, '"');
  const artist = (song.more_info?.artistMap?.primary_artists ?? []).map((x) => x.name).join(', ');
  const declared = Number(song.more_info?.duration ?? 0);
  const real = await realSeconds(song);
  const url = mediaUrl(song);

  const nt = norm(title);
  const nw = norm(wantTitle);
  if (VARIANT_WORDS.test(nt) && !VARIANT_WORDS.test(nw)) flags.push('VARIANT');
  if (real > 0 && real < 90) flags.push('SHORT');
  if (real > 0 && declared > 0 && Math.abs(real - declared) / declared > 0.2) flags.push('LEN-MISMATCH');
  if (real < 0) flags.push('CDN-FAIL');
  // Every word of the wanted title should appear in the chosen title, or the
  // chosen title should be a prefix of it — otherwise it may be another song.
  const wantTokens = nw.split(' ').filter(Boolean);
  const ntTokens = nt.split(' ').filter(Boolean);
  const missing = wantTokens.filter(
    (w) =>
      w.length > 3 &&
      !nt.includes(w) &&
      // Transliteration wobble is not a miss: bhalobasho/bhalobaso,
      // shey/she. A shared five-character stem is the same word.
      !ntTokens.some((t) => t.slice(0, 5) === w.slice(0, 5) && w.length >= 5),
  );
  if (missing.length && !nw.includes(nt)) flags.push(`TOKENS-MISSING(${missing.join('/')})`);
  if (c.a) {
    const naTokens = norm(c.a).split(' ').filter((w) => w.length > 2);
    // What the scorer looks at today: primary_artists, else the subtitle.
    const narrow = norm(artist || String(song.subtitle ?? ''));
    // What it could look at: the full credit line too.
    const wide = norm(`${artist} ${song.subtitle ?? ''} ${song.more_info?.music ?? ''}`);
    if (naTokens.length && !naTokens.some((w) => narrow.includes(w))) flags.push('ARTIST-MISS-NARROW');
    if (naTokens.length && !naTokens.some((w) => wide.includes(w))) flags.push('ARTIST-MISS-WIDE');
  }
  return { ...c, query, picked: title, pickedArtist: artist, declared, real, url, flags, alternatives };
}

const cases: Case[] = JSON.parse(readFileSync(new URL('./cases.json', import.meta.url), 'utf8'));
const rows: Row[] = [];
// Serial with a small gap: this is one public endpoint and a burst gets throttled.
for (const c of cases) {
  rows.push(await run(c));
  await new Promise((r) => setTimeout(r, 120));
}

const pad = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s.padEnd(n));
console.log(pad('LANG', 13), pad('WANTED', 30), pad('PICKED', 40), 'DECL REAL  FLAGS');
for (const r of rows) {
  console.log(
    pad(r.lang, 13), pad(r.t, 30), pad(r.picked ?? '— none —', 40),
    String(r.declared).padStart(4), String(r.real).padStart(4), ' ', r.flags.join(' '),
  );
}
// VIA-* is informational (which fallback resolved it), not a problem.
const problems = (r: Row) => r.flags.filter((f) => !f.startsWith('VIA-'));
const bad = rows.filter((r) => problems(r).length);
const noPick = rows.filter((r) => !r.picked);
const rescued = rows.filter((r) => r.flags.some((f) => f.startsWith('VIA-')));
console.log(`\n${rows.length - bad.length}/${rows.length} clean, ${bad.length} flagged, ` +
  `${noPick.length} no-pick (→YouTube), ${rescued.length} resolved via fallback`);
writeFileSync(new URL('./last.json', import.meta.url), JSON.stringify(rows, null, 1));
process.exit(0);
