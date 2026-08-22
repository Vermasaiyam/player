import { desEcbDecrypt } from '../../lib/des.ts';
import { clean, pickBest, type SaavnSong } from '../../lib/saavnMatch.ts';
const SEARCH = 'https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=6&p=1&q=';
const KEY = Buffer.from('38346591', 'utf8');
const S = () => AbortSignal.timeout(12_000);
const [title, artist] = [process.argv[2], process.argv[3] ?? ''];
const wt = clean(title);
const q = artist ? `${wt} ${artist}` : wt;
const r = await fetch(SEARCH + encodeURIComponent(q), { headers: { Accept: 'application/json' }, signal: S() });
const results: any[] = ((await r.json()) as any).results ?? [];
const chosen = pickBest(results as SaavnSong[], wt, artist || undefined);
console.log('query:', q, '\n');
for (const s of results) {
  const has320 = s.more_info?.['320kbps'] === 'true';
  const br = has320 ? 320 : 96;
  let real = -1;
  try {
    const u = desEcbDecrypt(KEY, Buffer.from(s.more_info.encrypted_media_url, 'base64')).toString('utf8');
    const h = await fetch(has320 ? u.replace('_96.mp4', '_320.mp4') : u, { method: 'HEAD', signal: S() });
    real = Math.round((Number(h.headers.get('content-length') || 0) * 8) / (br * 1000));
  } catch {}
  console.log(
    (s === chosen ? '>>' : '  '),
    String(s.title).replace(/&quot;/g, '"').slice(0, 34).padEnd(36),
    'decl=' + String(s.more_info?.duration).padStart(4),
    'real=' + String(real).padStart(4),
    '| ' + ((s.more_info?.artistMap?.primary_artists ?? []).map((a: any) => a.name).join(', ') || s.more_info?.music || '?').slice(0, 40),
    '| album=' + String(s.more_info?.album ?? '').slice(0, 24),
  );
}
process.exit(0);
