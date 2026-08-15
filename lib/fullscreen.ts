/**
 * Filling the screen with the video, and turning the phone sideways with it.
 *
 * Two separate things that people think of as one:
 *   - FULLSCREEN is a request on an element, and every browser spells it
 *     slightly differently — iOS Safari on iPhone does not implement it on
 *     arbitrary elements at all.
 *   - ORIENTATION LOCK only exists while something IS fullscreen, and only on
 *     Android. iOS has no API for it whatsoever.
 *
 * So this asks for both and cares about neither answer: a phone that refuses
 * the lock still gets a fullscreen picture, and one that refuses fullscreen
 * still has theater mode, which is sized to fill a landscape screen on its own
 * (see the `landscape:` rules in components/PlayerHost.tsx). Nothing here is
 * allowed to throw into a click handler.
 *
 * The ELEMENT MUST NOT BE THE IFRAME. Fullscreening the embed itself hands the
 * screen to YouTube's own player chrome — branding, its own controls, its own
 * "watch on YouTube" — which is the opposite of the point. It is the wrapper
 * that goes fullscreen, so what fills the screen is this app.
 */

type LegacyElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
};

type LegacyDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
};

type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: 'landscape' | 'portrait' | 'any') => Promise<void>;
  unlock?: () => void;
};

/** Whether anything is currently fullscreen, in any browser's spelling. */
export function fullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const d = document as LegacyDocument;
  return document.fullscreenElement ?? d.webkitFullscreenElement ?? null;
}

/** Is a fullscreen request worth offering at all on this device? */
export function canFullscreen(element?: HTMLElement | null): boolean {
  if (typeof document === 'undefined') return false;
  const target = (element ?? document.documentElement) as LegacyElement;
  return Boolean(
    (document.fullscreenEnabled || (document as LegacyDocument).webkitFullscreenElement !== undefined) &&
      (target.requestFullscreen || target.webkitRequestFullscreen || target.msRequestFullscreen),
  );
}

/**
 * Fullscreen the given element and, on a phone, turn it sideways.
 *
 * `await`ed in order on purpose: the orientation lock is rejected outright
 * unless something is already fullscreen.
 */
export async function enterLandscape(element: HTMLElement): Promise<void> {
  const target = element as LegacyElement;
  try {
    await (target.requestFullscreen?.({ navigationUI: 'hide' }) ??
      target.webkitRequestFullscreen?.() ??
      target.msRequestFullscreen?.());
  } catch {
    // Refused (iPhone Safari, or a browser that wants a fresher gesture).
    // Theater mode is still on, and still fills a rotated screen.
    return;
  }

  const orientation = screen.orientation as LockableOrientation | undefined;
  try {
    // Only worth asking on a screen that is actually taller than it is wide:
    // locking a laptop to landscape does nothing and can throw.
    if (window.innerHeight > window.innerWidth) await orientation?.lock?.('landscape');
  } catch {
    /* no orientation API here, or the OS rotation lock is on. Fine either way. */
  }
}

/** Leaves fullscreen and releases the rotation, if we ever had it. */
export async function exitLandscape(): Promise<void> {
  const d = document as LegacyDocument;
  try {
    (screen.orientation as LockableOrientation | undefined)?.unlock?.();
  } catch {
    /* never locked */
  }
  if (!fullscreenElement()) return;
  try {
    await (document.exitFullscreen?.() ?? d.webkitExitFullscreen?.() ?? d.msExitFullscreen?.());
  } catch {
    /* already gone */
  }
}
