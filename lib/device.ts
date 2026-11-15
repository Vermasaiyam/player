/**
 * Capability probe. One read at boot, cached. Drives "lite mode": no backdrop
 * blur, no ambient animation, smaller thumbnails, lowest video quality.
 *
 * ponytail: static snapshot at boot. Re-probe on `connection.change` only if
 * users on flaky networks complain — a mid-session downgrade is rare enough.
 */

export type Caps = {
  lite: boolean;
  slowNetwork: boolean;
  saveData: boolean;
  reducedMotion: boolean;
  cores: number;
  memoryGb: number;
};

type NavigatorWithHints = Navigator & {
  deviceMemory?: number;
  connection?: { effectiveType?: string; saveData?: boolean; downlink?: number };
};

let cached: Caps | null = null;

/**
 * Is this genuinely a small device? See the note in `caps()` for why 0 — "the
 * browser would not say" — can never be an answer on its own.
 *
 * Exported so the rule can be tested without a browser: getting it wrong is
 * invisible, and was, for every Safari, Firefox and Brave user.
 */
export function modestDevice(cores: number, memoryGb: number): boolean {
  /**
   * A REPORTED 2GB OR LESS DECIDES ON ITS OWN, whatever the core count says.
   *
   * The rule below this used to be the whole test, and it missed the single
   * most common cheap phone there is. `hardwareConcurrency` counts cores, not
   * power: a budget Snapdragon or Helio ships eight small ones and reports 8,
   * exactly like a laptop. So a 2GB Android running an entry-level chip scored
   * `cores > 4` and was called capable — and got the full 3D scene, the blur
   * layers and the grain, which is precisely the device that cannot paint them.
   *
   * `deviceMemory` is rounded DOWN to a power of two, so a reading of 2 means
   * under 4GB of real RAM and there is no capable device hiding behind it. That
   * is not true one step up: 4 is what a 6GB phone reports, which is why the
   * rule below still wants both signals before it acts on that one.
   */
  if (memoryGb > 0 && memoryGb <= 2) return true;
  return cores > 0 && cores <= 4 && memoryGb > 0 && memoryGb <= 4;
}

export function caps(): Caps {
  if (cached) return cached;
  if (typeof window === 'undefined') {
    return {
      lite: false,
      slowNetwork: false,
      saveData: false,
      reducedMotion: false,
      cores: 8,
      memoryGb: 8,
    };
  }

  const nav = navigator as NavigatorWithHints;
  const conn = nav.connection;
  const effective = conn?.effectiveType ?? '4g';
  const saveData = conn?.saveData === true;
  const slowNetwork = saveData || effective === 'slow-2g' || effective === '2g' || effective === '3g';
  /**
   * UNKNOWN IS NOT THE SAME AS LOW-END, and treating it as low-end turned the
   * whole app black in three browsers.
   *
   * `deviceMemory` is Chrome's alone. Safari and Firefox have never shipped it,
   * and Brave REMOVES it as a fingerprinting surface — the same reason it
   * farbles `hardwareConcurrency`. Both used to fall back to 4, and the test
   * below was `memoryGb <= 4`, so "this browser will not tell me" was read as
   * "this is a cheap phone": lite mode, `[data-lite] .ambient { display: none }`
   * in globals.css, and every colour layer of the backdrop deleted. A Brave user
   * saw a black page with the "Saving data" note under it, on a fast desktop.
   *
   * So 0 means "not told" and is never evidence of anything, and it takes BOTH
   * readings agreeing to call a device modest. A phone that really is small
   * reports few cores AND little memory; one signal on its own is either a
   * browser being private or a number too coarse to act on — `deviceMemory` is
   * capped at 8 and rounded down, so a 6GB phone reports 4.
   */
  const cores = nav.hardwareConcurrency || 0;
  const memoryGb = nav.deviceMemory || 0;
  const modest = modestDevice(cores, memoryGb);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  cached = {
    cores,
    memoryGb,
    saveData,
    slowNetwork,
    reducedMotion,
    lite: reducedMotion || slowNetwork || modest,
  };
  return cached;
}

/** Sets `data-lite` / `data-slow` on <html> so CSS can drop expensive effects. */
export function applyCaps(): Caps {
  const c = caps();
  const root = document.documentElement;
  // Sticky: once the effects are off they stay off. Reinstating blur and the 3D
  // scene mid-song because the signal improved is a jarring change to make to
  // someone who is just listening.
  if (c.lite) root.setAttribute('data-lite', '');
  // Not sticky — this one only gates cheap decisions (thumbnail size), so it is
  // free to follow the connection in both directions.
  root.toggleAttribute('data-slow', c.slowNetwork);
  return c;
}

/**
 * Re-probes when the connection actually changes, instead of trusting the one
 * reading taken at boot.
 *
 * Mobile networks move: a listener walks out of Wi-Fi onto 3G, or a train goes
 * into a tunnel. With a boot-only snapshot the app kept behaving as though the
 * good connection were still there — full-size thumbnails, large metadata
 * batches, no quality floor — which is exactly when playback starts stalling.
 *
 * Deliberately one-way for the visual degradations: `lite` turns ON when things
 * get worse, and is NOT turned back off if the connection recovers. Tearing the
 * 3D scene and blur back up mid-song is a jarring reward for walking back into
 * Wi-Fi, and the flat version is not a downgrade anyone notices. `slowNetwork`
 * itself does track both ways, since batch sizes and quality floors should ease
 * off once there is bandwidth again.
 *
 * Returns an unsubscribe function.
 */
export function watchConnection(onChange?: (caps: Caps) => void): () => void {
  const nav = navigator as NavigatorWithHints;
  const conn = nav.connection as (EventTarget & { effectiveType?: string }) | undefined;
  if (!conn?.addEventListener) return () => {};

  /**
   * ONLY REAL CHANGES REACH THE CALLER.
   *
   * The `change` event fires on ANY hint moving — `downlink` drifts constantly
   * on a phone — and almost every reading repeats the last one. Unfiltered, it
   * filled the flight recorder with `connection:change` and pushed the playback
   * it was meant to explain out of the report: in an 11 Nov listener report,
   * 28 of the last 40 entries were this event and nothing of the song was left.
   * `applyCaps` still runs on every event; only the notification is deduped.
   */
  let last = `${caps().slowNetwork}|${caps().lite}`;

  const handler = () => {
    cached = null; // force a fresh reading
    const next = caps();
    applyCaps();
    const key = `${next.slowNetwork}|${next.lite}`;
    if (key === last) return;
    last = key;
    onChange?.(next);
  };

  conn.addEventListener('change', handler);
  return () => conn.removeEventListener('change', handler);
}

/**
 * A browser that freezes a backgrounded tab — phone or tablet.
 *
 * This is the whole reason the audio engine exists. A laptop keeps the YouTube
 * embed playing behind another window, so there it needs neither the engine nor
 * the skipping that goes with a JioSaavn miss; the embed always has the song.
 *
 * Same test `<NowPlaying/>` uses to decide whether the "won't play in the
 * background" line is even true. Read live rather than cached: a tablet
 * switching between touch and a keyboard case changes the answer.
 */
export function touchDevice(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(hover: none) and (pointer: coarse)').matches
  );
}
