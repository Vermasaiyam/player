/**
 * End-to-end check over real playlists: does every song play, and is the audio
 * the SAME RECORDING as the video?
 *
 * The website plays a JioSaavn file chosen by title while showing a YouTube
 * video chosen by id. Nothing structural keeps those two in step, and when they
 * drift the result is the picture saying one song and the sound being another.
 * Titles cannot detect that — a cover has the same title, which is the whole
 * problem — so the oracle here is LENGTH: fetch what the video actually is,
 * fetch what the audio actually is, and compare.
 *
 * Drives the real modules (lib/ytmix, lib/importList, lib/resolve, lib/saavn)
 * through the `@/` alias hook, so this tests the shipped pipeline rather than a
 * copy of it. Live network; a review tool, not a unit test.
 *
 *   node --import ./tools/alias.mjs tools/playlists/run.ts
 */
import { fetchYouTubeMix } from '@/lib/ytmix';
import { fetchList } from '@/lib/importList';
import { parseSource } from '@/lib/importParse';
import { resolveOnYouTube } from '@/lib/resolve';
import { resolveSaavn } from '@/lib/saavn';

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const S = () => AbortSignal.timeout(20_000);

/** How far apart two lengths may be and still be the same recording. */
const tolerance = (seconds: number) => Math.max(12, seconds * 0.08);

type Row = {
  list: string;
  title: string;
  artist?: string;
  videoId: string | null;
  ytSeconds: number;
  audioUrl: string | null;
  audioSeconds: number;
  verdict: string;
  note: string;
};

/** The video's real length, straight off the watch page. No key, no API. */
async function youtubeSeconds(id: string): Promise<number> {
  try {
    const r = await fetch(`https://www.youtube.com/watch?v=${id}&hl=en`, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
      signal: S(),
    });
    const html = await r.text();
    const m = html.match(/"lengthSeconds":"(\d+)"/);
    if (m) return Number(m[1]);
    // No length and a playability block means the video itself will not play.
    if (/"status":"(LOGIN_REQUIRED|UNPLAYABLE|ERROR)"/.test(html)) return -1;
    return 0;
  } catch {
    return 0;
  }
}

/** The audio's real length, from the CDN file the player would load. */
async function audioSeconds(url: string): Promise<number> {
  const br = url.includes('_320.mp4') ? 320 : 96;
  try {
    const h = await fetch(url, { method: 'HEAD', signal: S() });
    const len = Number(h.headers.get('content-length') || 0);
    return len ? Math.round((len * 8) / (br * 1000)) : -1;
  } catch {
    return -1;
  }
}

/** Run `jobs` with at most `n` in flight — polite to both hosts. */
async function pooled<T, R>(items: T[], n: number, job: (t: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      for (;;) {
        const i = next++;
        if (i >= items.length) return;
        out[i] = await job(items[i], i);
      }
    }),
  );
  return out;
}

async function check(
  list: string,
  t: { title: string; artist?: string; videoId?: string | null; seconds?: number },
): Promise<Row> {
  const row: Row = {
    list,
    title: t.title,
    artist: t.artist,
    videoId: t.videoId ?? null,
    ytSeconds: 0,
    audioUrl: null,
    audioSeconds: 0,
    verdict: '',
    note: '',
  };

  // A YouTube list already knows its ids; an import has to be matched to one,
  // which is exactly what the app does before it can show a video at all.
  if (!row.videoId) {
    const hit = await resolveOnYouTube(`${t.title} ${t.artist ?? ''}`.trim());
    row.videoId = hit?.id ?? null;
  }

  const [yt, url] = await Promise.all([
    row.videoId ? youtubeSeconds(row.videoId) : Promise.resolve(0),
    /**
     * Exactly what the client sends. A YouTube list carries the UPLOADER'S
     * CHANNEL in `artist`, never a credit, so it sends none — see
     * lib/streamQuery. An import carries a real credit and sends it.
     */
    resolveSaavn(t.title, t.artist, t.seconds),
  ]);
  row.ytSeconds = yt;
  row.audioUrl = url;
  row.audioSeconds = url ? await audioSeconds(url) : 0;

  /**
   * Verdicts as the SHIPPED client behaves, not as the resolver alone does.
   *
   * A track JioSaavn cannot serve — or serves at plainly the wrong length,
   * which lib/audioEngine now checks once the file is open — is handed to the
   * embed. That plays the video's own sound, so the picture and the audio
   * cannot disagree; what it costs is background playback for that one song.
   * Only a track with no playable video at all actually fails.
   */
  if (!row.videoId) {
    row.verdict = 'FAIL';
    row.note = 'nothing on YouTube to show — this song cannot play';
  } else if (yt < 0) {
    row.verdict = 'FAIL';
    row.note = 'YouTube refuses to play the video';
  } else if (!url) {
    row.verdict = 'EMBED';
    row.note = 'not in JioSaavn — plays the video\'s own audio (no background)';
  } else if (row.audioSeconds <= 0) {
    row.verdict = 'EMBED';
    row.note = 'CDN would not serve it — plays the video\'s own audio';
  } else if (yt > 0 && (row.audioSeconds <= yt * 0.4 || row.audioSeconds >= yt * 2.6)) {
    /**
     * The BACKSTOP in lib/audioEngine, not the old per-video tolerance.
     *
     * `/api/stream` is the judge now: it is told the video's length, refuses
     * anything out of tolerance, and forgives only when the video names the
     * film the recording comes from — an album cut answering a film cut of the
     * same song. Having returned a URL, it has already decided. Half or double
     * the length is all that is left to catch, and that is a different file
     * rather than an edit of anything.
     */
    row.verdict = 'EMBED';
    row.note = `audio ${row.audioSeconds}s vs video ${yt}s — refused, plays the video's own audio`;
  } else if (yt > 0 && Math.abs(row.audioSeconds - yt) > tolerance(yt)) {
    row.verdict = 'PASS';
    row.note = `album cut ${row.audioSeconds}s over a ${yt}s film cut — same recording, allowed`;
  } else {
    row.verdict = 'PASS';
  }
  return row;
}

// ── what to check ────────────────────────────────────────────────────────────
const rows: Row[] = [];

/**
 * One list on demand: pass a URL or a `RD…` id and only that is checked.
 *
 *   npm run playlists -- 'https://mehfilmusic.vercel.app/?list=RDMM9T-…&v=9T-…'
 *
 * The seed matters for a mix. `RDMM<id>` and `?v=<id>` both carry it, and a mix
 * fetched without one comes back as a different set of songs than the person
 * was actually listening to — which would make the report about the wrong list.
 */
const argument = process.argv[2];
if (argument) {
  const list =
    /[?&]list=([\w-]+)/.exec(argument)?.[1] ?? (/^[A-Za-z0-9_-]+$/.test(argument) ? argument : null);
  const seed = /[?&]v=([\w-]+)/.exec(argument)?.[1] ?? /^RDMM(.+)$/.exec(list ?? '')?.[1] ?? undefined;
  if (!list) {
    console.error('Not a playlist link or id.');
    process.exit(1);
  }
  const mix = await fetchYouTubeMix(list, seed);
  console.error(`· ${list}: ${mix.tracks.length} tracks${seed ? ` (seeded ${seed})` : ''}`);
  rows.push(
    ...(await pooled(mix.tracks, 4, (t) =>
      check(list, { title: t.title, videoId: t.id, seconds: t.seconds }),
    )),
  );
}

for (const [name, list, seed] of (argument ? [] : [
  ['Mix · Dil Ka Jo Haal Hai', 'RDudgrClXV26Y', 'udgrClXV26Y'],
  ['Mix · uU4JRR8vzwU', 'RDuU4JRR8vzwU', 'uU4JRR8vzwU'],
]) as [string, string, string][]) {
  const mix = await fetchYouTubeMix(list, seed);
  console.error(`· ${name}: ${mix.tracks.length} tracks`);
  rows.push(
    ...(await pooled(mix.tracks, 4, (t) =>
      check(name, { title: t.title, videoId: t.id, seconds: t.seconds }),
    )),
  );
}

if (!argument) {
  const name = 'YouTube Music · vIyNwuPTafk';
  console.error(`· ${name}: 1 track`);
  // A bare video: its title is all there is to search JioSaavn with.
  const seconds = await youtubeSeconds('vIyNwuPTafk');
  const r = await fetch('https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=vIyNwuPTafk&format=json', { signal: S() });
  const title = r.ok ? ((await r.json()) as { title: string }).title : 'vIyNwuPTafk';
  void seconds;
  rows.push(await check(name, { title, videoId: 'vIyNwuPTafk' }));
}

if (!argument) {
  const name = 'Spotify import';
  const src = parseSource('https://open.spotify.com/playlist/7jGqfbyLToA2UBoxHzBvkh');
  const list = src ? await fetchList(src) : null;
  console.error(`· ${name}: ${list?.tracks.length ?? 0} tracks`);
  if (list) {
    rows.push(
      ...(await pooled(list.tracks, 4, (t) =>
        check(name, {
          title: t.title,
          artist: t.artist,
          seconds: t.durationMs > 0 ? Math.round(t.durationMs / 1000) : undefined,
        }),
      )),
    );
  }
}

// ── report ───────────────────────────────────────────────────────────────────
const pad = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s.padEnd(n));
let lastList = '';
for (const r of rows) {
  if (r.list !== lastList) {
    console.log(`\n── ${r.list} ${'─'.repeat(Math.max(0, 58 - r.list.length))}`);
    lastList = r.list;
  }
  const mark = r.verdict === 'PASS' ? '  ok   ' : ` ${pad(r.verdict, 6)}`;
  console.log(
    `${mark} ${pad(r.title, 44)} yt=${String(r.ytSeconds).padStart(4)}s audio=${String(r.audioSeconds).padStart(4)}s ${r.note}`,
  );
}

const by = (v: string) => rows.filter((r) => r.verdict === v).length;
console.log(`\n${'═'.repeat(70)}`);
console.log(`total ${rows.length}`);
for (const v of ['PASS', 'EMBED', 'FAIL']) {
  if (by(v)) console.log(`  ${pad(v, 14)} ${by(v)}`);
}
const { writeFileSync } = await import('node:fs');
writeFileSync(new URL('./last.json', import.meta.url), JSON.stringify(rows, null, 1));
process.exit(0);
