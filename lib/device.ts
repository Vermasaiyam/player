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
  if (c.lite) root.setAttribute('data-lite', '');
  if (c.slowNetwork) root.setAttribute('data-slow', '');
  return c;
}
