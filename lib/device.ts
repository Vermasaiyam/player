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
  const cores = nav.hardwareConcurrency || 4;
  const memoryGb = nav.deviceMemory || 4;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  cached = {
    cores,
    memoryGb,
    saveData,
    slowNetwork,
    reducedMotion,
    lite: reducedMotion || slowNetwork || cores <= 4 || memoryGb <= 4,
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

  const handler = () => {
    cached = null; // force a fresh reading
    const next = caps();
    applyCaps();
    onChange?.(next);
  };

  conn.addEventListener('change', handler);
  return () => conn.removeEventListener('change', handler);
}
