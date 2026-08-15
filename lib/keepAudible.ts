/**
 * KEEPING THE PAGE ALIVE WHILE THE PHONE IS AWAY.
 *
 * Measured, and this is the whole reason this file exists: a hidden page keeps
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
 * Web Audio rather than a looping silent file: no asset to download, no
 * `media-src` to widen, and nothing that can 404.
 *
 * NOT VERIFIABLE IN A HEADLESS BROWSER — a freeze forced through the DevTools
 * protocol ignores the audible exemption that this relies on, so the only real
 * test is a phone with the screen locked.
 */

/** Low enough to be silent to a person, high enough not to be silence to Chrome. */
const LEVEL = 0.0015;
const HZ = 60;

type Live = { ctx: AudioContext; osc: OscillatorNode; gain: GainNode };

let live: Live | null = null;

function create(): Live | null {
  const Ctor =
    typeof window === 'undefined'
      ? undefined
      : window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;

  try {
    const ctx = new Ctor();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = HZ;
    gain.gain.value = LEVEL;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    return { ctx, osc, gain };
  } catch {
    // No Web Audio, or the browser refused a context without a gesture. The
    // app is unaffected; this is an improvement, not a dependency.
    return null;
  }
}

/**
 * `on` follows whether music is actually playing.
 *
 * The context is suspended rather than closed when it stops: a closed one
 * cannot be reopened, and the next track would need a fresh user gesture to
 * build another — which is exactly the moment there is no gesture to be had.
 */
export function keepAudible(on: boolean): void {
  if (on) {
    live ??= create();
    if (!live) return;
    // A context built before the first gesture starts suspended, and resuming
    // it is what the gesture is for.
    void live.ctx.resume().catch(() => {});
    live.gain.gain.value = LEVEL;
    return;
  }

  if (!live) return;
  live.gain.gain.value = 0;
  void live.ctx.suspend().catch(() => {});
}

/** For diagnostics: what the keep-alive is doing, if anything. */
export function audibleState(): string {
  return live ? `${live.ctx.state} @${live.gain.gain.value}` : 'not started';
}
