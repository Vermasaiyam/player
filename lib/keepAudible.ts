/**
 * KEEPING THE PAGE ALIVE — AND KEEPING THE MEDIA KEYS.
 *
 * Measured, and the original reason this file exists: a hidden page keeps
 * playing perfectly — 13s to 44s of a song with the page hidden the entire
 * time. What stops the music is the page being FROZEN, which is what a phone
 * does to a background tab, and a frozen page comes back with its video reset
 * to 0:00 and paused.
 *
 * Chrome does not freeze a page that is making a sound. Ours is making one —
 * but from inside a cross-origin YouTube iframe, and the top-level page it
 * belongs to is, as far as the browser's own audio monitor is concerned,
 * silent. So the page gets frozen while the music is playing out of it.
 *
 * The fix is to make the page genuinely audible in its own right: a 60Hz tone
 * at about -56 dBFS, which is a fraction of a percent of full scale and cannot
 * be heard on any speaker at any volume anyone listens at, but is loud enough
 * to be above the browser's silence threshold. It runs ONLY while the listener
 * has music playing and stops the moment they pause, so nothing holds the
 * phone's audio session open in the background for no reason.
 *
 * ── WHY AN <audio> ELEMENT AND NOT WEB AUDIO ──────────────────────────────
 *
 * This was an oscillator, and the tone did keep the page awake. What it could
 * not do was give the page the OS media controls, and that is a second thing
 * the same sound has to buy.
 *
 * Chrome routes the F7/F8/F9 media keys — and the lock screen, and the
 * headset buttons — to whichever frame holds a CONTROLLABLE player. An
 * AudioContext is audible but has no transport: nothing to play, pause or
 * seek. So the browser took the page's word that it was making a sound and
 * still refused to route a single key to it, and the keys went wherever they
 * went before — very often to Spotify, which is what "the lock screen is
 * showing Spotify" was. The handlers in <PlayerHost/> were registered
 * correctly the whole time; nothing was listening to them.
 *
 * A looping <audio> element of the same inaudible tone is controllable, so the
 * page becomes the routed frame and every one of those handlers comes alive.
 * It matters most on a laptop, where the sound comes from the YouTube iframe
 * and there is otherwise no media element on the page at all.
 *
 * The tone is generated rather than shipped: no asset to download, no
 * `media-src` to widen, and nothing that can 404.
 *
 * NOT VERIFIABLE IN A HEADLESS BROWSER — a freeze forced through the DevTools
 * protocol ignores the audible exemption that this relies on, and media keys
 * are an OS-level event. The only real tests are a phone with the screen
 * locked and a hand on the keyboard.
 */

/** Low enough to be silent to a person, high enough not to be silence to Chrome. */
const LEVEL = 0.0015;
const HZ = 60;
const RATE = 8000;

/**
 * One second of the tone as a WAV, which at 8kHz is exactly 60 whole cycles of
 * 60Hz — so the loop point lands mid-silence and there is no click.
 *
 * Exported for the test: a malformed header is refused by the element and
 * caught below, which would take the media keys away without saying a word.
 */
export function toneWav(): ArrayBuffer {
  const frames = RATE;
  const buf = new ArrayBuffer(44 + frames * 2);
  const bytes = new Uint8Array(buf);
  const dv = new DataView(buf);
  const tag = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i);
  };
  tag(0, 'RIFF');
  dv.setUint32(4, 36 + frames * 2, true);
  tag(8, 'WAVEfmt ');
  dv.setUint32(16, 16, true); // PCM header length
  dv.setUint16(20, 1, true); // PCM
  dv.setUint16(22, 1, true); // mono
  dv.setUint32(24, RATE, true);
  dv.setUint32(28, RATE * 2, true); // bytes per second
  dv.setUint16(32, 2, true); // block align
  dv.setUint16(34, 16, true); // bits per sample
  tag(36, 'data');
  dv.setUint32(40, frames * 2, true);
  for (let i = 0; i < frames; i++) {
    dv.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * HZ * i) / RATE) * LEVEL * 32767), true);
  }
  return buf;
}

let live: HTMLAudioElement | null = null;

function create(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  try {
    const wav = new Blob([toneWav()], { type: 'audio/wav' });
    const el = new Audio(URL.createObjectURL(wav));
    el.loop = true;
    // In the document rather than detached: an element the page never adopted
    // is a player the media session is not obliged to notice, and being
    // noticed is half the point of it.
    el.setAttribute('aria-hidden', 'true');
    el.style.display = 'none';
    document.body.appendChild(el);
    return el;
  } catch {
    // No media element, or the browser refused one without a gesture. The app
    // is unaffected; this is an improvement, not a dependency.
    return null;
  }
}

/**
 * `on` follows whether music is WANTED — see the `intent` note at the call
 * site in <PlayerHost/>.
 *
 * Paused rather than torn down when it stops: a paused element keeps the OS
 * media controls on screen showing "paused", which is exactly the state in
 * which someone reaches for the play key. Destroying it would take the
 * controls away at the one moment they are needed.
 */
export function keepAudible(on: boolean): void {
  if (on) {
    live ??= create();
    void live?.play().catch(() => {});
    return;
  }
  live?.pause();
}

/** For diagnostics: what the keep-alive is doing, if anything. */
export function audibleState(): string {
  return live ? (live.paused ? 'paused' : 'playing') : 'not started';
}
