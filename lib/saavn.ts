import { desEcbDecrypt } from './des';
import { singleflight } from './singleflight';
import { clean, isShort, namesTheFilm, pickBest, titleSides, type SaavnSong } from './saavnMatch';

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
 * call it, and the DES step (lib/des) belongs on the server anyway. The match
 * scorer lives in lib/saavnMatch so it can be unit-tested on its own.
 *
 * Catalogue is Indian-music-heavy — a miss is normal and the caller falls back
 * to YouTube. Audio only.
 */

const SEARCH =
  'https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=6&p=1&q=';

// JioSaavn encrypts every media URL with single DES-ECB under this fixed,
// public key (the same one their own web player uses).
const DES_KEY = Buffer.from('38346591', 'utf8');

/**
 * Best direct audio URL for a song, or null when JioSaavn has no confident
 * match / the request failed (caller then falls back to YouTube). [title] may be
 * a messy YouTube-style title; [artist] disambiguates covers and remixes.
 * Coalesced so a shared playlist's simultaneous plays of one track make one
 * upstream call.
 */
export async function resolveSaavn(
  title: string,
  artist?: string,
  /** The video's length in seconds, so a cover of the right name loses. */
  seconds?: number,
): Promise<string | null> {
  // A Short is never in a music catalogue, so the search cannot succeed —
  // and it runs before the video can start. See isShort.
  if (isShort(title)) return null;
  const wantTitle = clean(title);
  if (!wantTitle) return null;
  const found = await lookup(wantTitle, artist, seconds, title);
  if (found) return found;

  /**
   * NOTHING UNDER THE WHOLE TITLE — so try it as "artist - song".
   *
   * See `titleSides`. Only on a miss, so the common case still costs one
   * search, and a miss is otherwise a song that loses background playback for
   * the rest of the list. Sequential rather than in parallel: the first side is
   * right about half the time, and the second search is then never made.
   */
  for (const side of titleSides(wantTitle)) {
    const hit = await lookup(side, artist, seconds, title);
    if (hit) return hit;
  }

  /**
   * LAST RESORT: search by TITLE ALONE, but still SCORE with the artist.
   *
   * The imported credit is spliced into JioSaavn's search text, and a verbose
   * or oddly-tagged one ("Rasraj Ji Maharaj, Baljeet Singh Chahal", "Ravindra
   * Jain") dilutes the query enough to push the real recording out of the six
   * results the endpoint returns — so a song that IS in the catalogue is never
   * seen, and loses background playback for the rest of the list. The dilution
   * is purely a SEARCH-TEXT problem: the catalogue's credit for these tracks
   * still matches, so the artist stays in SCORING, where it keeps rejecting a
   * cover of an artist the catalogue lacks (Adele's "Someone Like You" is every
   * hit here, and none of them is her). Only after every artist-query attempt
   * missed, so nothing that resolves today pays the extra round trip.
   */
  if (artist) {
    const bare = await lookup(wantTitle, artist, seconds, title, '');
    if (bare) return bare;
  }
  return null;
}

async function lookup(
  wantTitle: string,
  artist?: string,
  seconds?: number,
  /** The untouched title, for the film-name check in pickBest. */
  context?: string,
  /**
   * What goes in the SEARCH text, when it must differ from the scoring artist.
   * Defaults to `artist`; passed `''` by the last resort so the credit still
   * scores the results without narrowing the search that has to find them.
   */
  searchArtist: string | undefined = artist,
): Promise<string | null> {
  const q = searchArtist ? `${wantTitle} ${searchArtist}` : wantTitle;
  return singleflight(`saavn:${q.toLowerCase()}`, async () => {
    let results: SaavnSong[];
    try {
      const res = await fetch(SEARCH + encodeURIComponent(q), {
        headers: { Accept: 'application/json' },
        next: { revalidate: 604_800 }, // a song's match does not move
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { results?: SaavnSong[] };
      results = body.results ?? [];
    } catch {
      return null;
    }
    /**
     * Length first, then without it.
     *
     * Weighing the video's length is what stops a cover of the right name
     * playing over the top of the song — but it can also push the ONLY
     * recording there is below the bar, and on the website a track with no
     * audio is not a track with the wrong audio, it is a track that gets
     * skipped. So the strict pass runs first and a lenient one catches what it
     * dropped: the right length wins whenever a right-length option exists,
     * and nothing that would have played stops playing.
     */
    const song =
      pickBest(results, wantTitle, artist, seconds, context) ??
      (seconds ? pickBest(results, wantTitle, artist) : undefined);
    if (!song) return null;

    /**
     * THE LAST WORD ON "IS THIS THE SAME RECORDING", AND IT IS HERE.
     *
     * The lenient second pass above deliberately accepts a wrong length, so
     * the only recording there is still plays. That was right when nothing
     * downstream could tell a film cut from a cover — and the client answered
     * it by refusing anything out of tolerance once the file was open, which
     * threw away the good case along with the bad.
     *
     * `pickBest` now has better evidence than a duration: whether the video
     * names the film this recording comes from. So the decision belongs here,
     * once, with all of it — and the client trusts a URL it is given.
     *
     * Out of tolerance and no film in common: no audio. Out of tolerance and
     * the same soundtrack: the album cut of a song trimmed for the screen, and
     * worth playing.
     */
    if (seconds && seconds > 0) {
      const got = Number(song.more_info?.duration ?? 0);
      const off = got > 0 && Math.abs(got - seconds) > Math.max(12, seconds * 0.08);
      if (off && !namesTheFilm(song, context ?? '', wantTitle)) return null;
    }

    const enc = song.more_info?.encrypted_media_url;
    if (!enc) return null;
    let url: string;
    try {
      url = desEcbDecrypt(DES_KEY, Buffer.from(enc, 'base64')).toString('utf8');
    } catch {
      return null;
    }
    if (!/^https:\/\/\S+\.mp4$/.test(url)) return null; // not the shape we expect

    // URLs come back as _96; upgrade when the song offers 320 kbps.
    const has320 = song.more_info?.['320kbps'] === true || song.more_info?.['320kbps'] === 'true';
    return has320 ? url.replace('_96.mp4', '_320.mp4') : url;
  });
}
