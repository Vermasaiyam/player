'use client';

/**
 * The browser's own "install this site as an app" offer, caught and kept.
 *
 * Chrome and Edge fire `beforeinstallprompt` ONCE, early in the page's life,
 * when the site meets the install rules (manifest, service worker, https). A
 * button that wants to call `prompt()` later has to have been listening at the
 * time — so the listener is registered the moment this module loads, from a
 * component that is on every page, and the event is kept here for whichever
 * button asks for it. Desktop only in practice: on Android GetAppPrompt steers
 * install to the APK instead, and iOS has no such event.
 */

export type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

let kept: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
let listening = false;

function notify() {
  for (const l of listeners) l();
}

/** Start catching the event. Safe to call many times; only the first registers. */
export function captureInstallPrompt(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('beforeinstallprompt', (e) => {
    // Kept for our button; the default mini-infobar is left to the browser on
    // desktop (it is small and honest there).
    kept = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    kept = null;
    notify();
  });
}

export function getInstallPrompt(): InstallPromptEvent | null {
  return kept;
}

/** Runs `fn` whenever the kept prompt appears or is spent; returns unsubscribe. */
export function onInstallPromptChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Show the browser's install dialog. Resolves to whether it was accepted. */
export async function showInstallPrompt(): Promise<boolean> {
  const e = kept;
  if (!e) return false;
  kept = null;
  notify();
  try {
    await e.prompt();
    const { outcome } = await e.userChoice;
    return outcome === 'accepted';
  } catch {
    return false;
  }
}

/** Whether this page is already running as an installed app window. */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}
