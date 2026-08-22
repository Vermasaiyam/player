import { desEcbDecrypt } from '@/lib/des';
import { singleflight } from '@/lib/singleflight';

/**
 * A song name → a direct, playable audio URL from JioSaavn's own catalogue.
 *
 * WHY THIS EXISTS. The `<audio>` engine (lib/audioEngine) needs a real audio
 * URL to give a phone background playback, and YouTube does not hand those out
 * — which is what `/api/stream` used a self-hosted cobalt instance for. JioSaavn
 * returns one directly: search its public endpoint, and each hit carries an
 * `encrypted_media_url` that decrypts to a plain `aac.saavncdn.com` file. No
 * extraction service to run, no datacenter-IP blocking, and the URL plays
 * straight through `<audio>` (and so, in the background) on any network.
 *
 * Server-only: JioSaavn's endpoint sends no CORS headers, so a browser cannot
 * call it, and the DES step (lib/des) belongs on the server anyway.
 *
 * Catalogue is Indian-music-heavy — a miss is normal and the caller falls back
 * to YouTube. Audio only.
 */

const SEARCH =
  'https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=4&p=1&q=';

// JioSaavn encrypts every media URL with single DES-ECB under this fixed,
// public key (the same one their own web player uses).
const DES_KEY = Buffer.from('38346591', 'utf8');

type SaavnSong = {
  title?: string;
  more_info?: { encrypted_media_url?: string; '320kbps'?: string | boolean };
};

/**
 * Best direct audio URL for [query] (a song name, optionally + artist), or null
 * when JioSaavn has no match / the request failed. Coalesced so a shared
 * playlist's simultaneous plays of the same track make one upstream call.
 */
export async function resolveSaavn(query: string): Promise<string | null> {
  const q = clean(query);
  if (!q) return null;
  return singleflight(`saavn:${q.toLowerCase()}`, async () => {
    let song: SaavnSong | undefined;
    try {
      const res = await fetch(SEARCH + encodeURIComponent(q), {
        headers: { Accept: 'application/json' },
        next: { revalidate: 604_800 }, // a song's match does not move
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { results?: SaavnSong[] };
      song = body.results?.[0];
    } catch {
      return null;
    }
    const enc = song?.more_info?.encrypted_media_url;
    if (!enc) return null;

    let url: string;
    try {
      url = desEcbDecrypt(DES_KEY, Buffer.from(enc, 'base64')).toString('utf8');
    } catch {
      return null;
    }
    if (!/^https:\/\/\S+\.mp4$/.test(url)) return null; // not the shape we expect

    // URLs come back as _96; upgrade when the song offers 320 kbps.
    const has320 = song?.more_info?.['320kbps'] === true || song?.more_info?.['320kbps'] === 'true';
    return has320 ? url.replace('_96.mp4', '_320.mp4') : url;
  });
}

/**
 * Trim a messy, YouTube-style title into a clean search query: drop
 * "(Official Video)", "Lyrical", everything after a | / [ separator. The queue
 * usually passes "title artist", which JioSaavn matches well.
 */
function clean(raw: string): string {
  let t = raw.slice(0, 200);
  const cut = t.search(/[|(\[]/);
  if (cut > 3) t = t.slice(0, cut);
  t = t.replace(
    /\b(full video song|full video|video song|official video|official audio|official music video|lyrical video|lyric video|lyrical|official|video|audio|song|hd|4k)\b/gi,
    ' ',
  );
  return t.replace(/\s+/g, ' ').trim();
}
