/**
 * One-off: fetch a real YouTube playlist and run every song through the SAME
 * resolution the app uses for a YouTube track — JioSaavn searched by title
 * (the uploader is not the artist), pickBest, then compare the picked audio's
 * length to the VIDEO's length (the app's length gate) and HEAD the CDN file.
 *
 * Reports, per song, what the app would actually play and whether it looks like
 * the right recording. Not a unit test; talks to live JioSaavn + YouTube.
 *
 *   node --import ./tools/alias.mjs tools/accuracy/playlist.ts <listId>
 */
import { desEcbDecrypt } from '../../lib/des.ts';
import { clean, pickBest, titleSides, norm, type SaavnSong } from '../../lib/saavnMatch.ts';
import { fetchYouTubeList } from '../../lib/ytlist.ts';

const SEARCH =
  'https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=6&p=1&q=';
const KEY = Buffer.from('38346591', 'utf8');
const S = () => AbortSignal.timeout(12_000);

function mediaUrl(song: SaavnSong): string | null {
  const enc = song.more_info?.encrypted_media_url;
  if (!enc) return null;
  let url: string;
  try {
    url = desEcbDecrypt(KEY, Buffer.from(enc, 'base64')).toString('utf8');
  } catch {
    return null;
  }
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
  } catch {
    return -1;
  }
}

async function search(q: string): Promise<SaavnSong[]> {
  try {
    const r = await fetch(SEARCH + encodeURIComponent(q), {
      headers: { Accept: 'application/json' },
      signal: S(),
    });
    return ((await r.json()) as { results?: SaavnSong[] }).results ?? [];
  } catch {
    return [];
  }
}

// The app searches a YouTube track by TITLE only (its "artist" is the uploader).
async function resolve(title: string): Promise<SaavnSong | null> {
  const wantTitle = clean(title);
  let song = pickBest(await search(wantTitle), wantTitle, undefined);
  if (!song) {
    for (const side of titleSides(wantTitle)) {
      const hit = pickBest(await search(side), side, undefined);
      if (hit) {
        song = hit;
        break;
      }
    }
  }
  return song;
}

async function main() {
  const listId = process.argv[2];
  if (!listId) throw new Error('pass a playlist id');
  process.stdout.write(`Fetching playlist ${listId}…\n`);
  const tracks = await fetchYouTubeList(listId, 500);
  process.stdout.write(`Got ${tracks.length} videos.\n\n`);

  let plays = 0;
  let toYouTube = 0;
  const problems: string[] = [];

  for (let i = 0; i < tracks.length; i++) {
    const t = tracks[i];
    const song = await resolve(t.title);
    const n = String(i + 1).padStart(3, ' ');
    if (!song) {
      toYouTube++;
      process.stdout.write(`${n}. ▶ YT   ${t.title}\n`); // plays via the YouTube video — always correct
      continue;
    }
    const pickedTitle = String(song.title ?? '').replace(/&quot;/g, '"');
    const declared = Number(song.more_info?.duration ?? 0);
    const real = await realSeconds(song);
    const flags: string[] = [];

    // The app's length gate: JioSaavn audio vs the VIDEO length. A big gap on a
    // music video is usually a different (wrong) recording — the app now drops
    // the gate for a LONE search track, but in a PLAYLIST the gate still applies.
    if (t.seconds && declared > 0 && Math.abs(declared - t.seconds) / t.seconds > 0.2) {
      flags.push(`LEN(vid ${t.seconds}s vs saavn ${declared}s)`);
    }
    if (real < 0) flags.push('CDN-FAIL');
    if (real > 0 && real < 90) flags.push('SHORT');
    // Wanted title words missing from the pick → possibly another song.
    const nw = norm(clean(t.title));
    const nt = norm(pickedTitle);
    const missing = nw
      .split(' ')
      .filter((w) => w.length > 3 && !nt.includes(w));
    if (missing.length >= 2) flags.push(`TITLE?(${missing.join(',')})`);

    plays++;
    const mark = flags.length ? '⚠' : '✓';
    process.stdout.write(
      `${n}. ${mark} SAAVN ${t.title}\n        → ${pickedTitle} [${declared}s]` +
        (flags.length ? `  ${flags.join(' ')}` : '') +
        `\n`,
    );
    if (flags.length) problems.push(`${t.title} → ${pickedTitle}: ${flags.join(' ')}`);
  }

  process.stdout.write(
    `\n── SUMMARY ──\n${tracks.length} videos · ${plays} via JioSaavn · ${toYouTube} via YouTube video\n`,
  );
  process.stdout.write(`${problems.length} JioSaavn picks flagged:\n`);
  for (const p of problems) process.stdout.write(`  • ${p}\n`);
}

void main();
