'use client';

import { useEffect, useState } from 'react';
import { track } from '@/lib/firebase';
import { MACHINE, type DesktopOs } from '@/lib/deviceOs';
import {
  captureInstallPrompt,
  desktopOs,
  getInstallPrompt,
  onInstallPromptChange,
  showInstallPrompt,
} from '@/lib/installPrompt';

/**
 * Steer "install" to the right thing for the phone in hand.
 *
 * ANDROID: the site is a PWA, so Chrome offers to install THE WEBSITE — not what
 * we want now that the Android app exists. We can't repoint the browser's own
 * install to an APK, but we can swallow `beforeinstallprompt` (kills the auto
 * mini-infobar) and show a slim "Install the app" bar that downloads the APK.
 *
 * iOS: there is no app and no APK — the web app IS the iOS product. iPhone can't
 * sideload, and Safari fires no install event, so we proactively nudge "Add to
 * Home Screen", which gives the standalone window (background audio, see
 * CONTEXT.md). Safari only — other iOS browsers are WebKit too but cannot add to
 * the Home Screen — and only when not already installed.
 *
 * DESKTOP (Mac / Windows / Linux): a slim bar at the top, the twin of the
 * phone's — "Install Mehfil on your Mac". Where the browser has handed us its
 * install event (Chrome, Edge, Brave) the button installs on the spot; where
 * it has not (Safari, Firefox, or not yet) it goes to the Download page, whose
 * card knows this system's own route. Never inside the installed window, and
 * never on the Download page itself, where the card is already the whole point.
 */
const APK_URL = process.env.NEXT_PUBLIC_APK_URL;
const DISMISS_KEY = 'mehfil.getapp.dismissed';

type Mode = 'ios' | 'desktop';

export default function GetAppPrompt() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [os, setOs] = useState<DesktopOs | null>(null);
  // Re-render when the browser's install event arrives, so the button flips
  // from "open the Download page" to "install right here".
  const [, bump] = useState(0);
  useEffect(() => onInstallPromptChange(() => bump((n) => n + 1)), []);

  useEffect(() => {
    // Keep the browser's install offer for the Download page's desktop button
    // — it fires once, early, on whichever page was opened first.
    captureInstallPrompt();
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      /* private mode / blocked storage — just show it */
    }
    if (dismissed) return;

    const ua = navigator.userAgent;
    const isAndroid = /Android/i.test(ua);
    // iPadOS 13+ reports as a Mac; the touch-point check catches it.
    const isIOS =
      /iPhone|iPad|iPod/i.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    // Already added to the Home Screen → nothing to nudge.
    const standalone =
      (navigator as Navigator & { standalone?: boolean }).standalone === true ||
      window.matchMedia('(display-mode: standalone)').matches;

    /**
     * Android: swallow Chrome's own install offer, and OFFER NOTHING HERE.
     *
     * `preventDefault` still kills the mini-infobar, which would otherwise
     * invite people to install the WEBSITE now that a real app exists. What it
     * no longer does is decide whether the Android CTA appears — that event
     * fires at Chrome's discretion and not at all once the PWA is installed, so
     * gating on it hid the offer from most of the phones it was meant for.
     * <AppCta/> makes that offer instead, from the bottom of the home screen.
     * It keeps its own, visit-scoped dismissal — this key stays permanent, and
     * the two bars never appear on the same device anyway.
     */
    if (isAndroid && APK_URL) {
      const onPrompt = (e: Event) => e.preventDefault();
      window.addEventListener('beforeinstallprompt', onPrompt);
      return () => window.removeEventListener('beforeinstallprompt', onPrompt);
    }

    // iOS Safari, not yet installed → nudge Add to Home Screen (the iOS "app").
    if (isIOS && !standalone) {
      const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
      if (isSafari) setMode('ios');
      return;
    }

    // A computer, in a browser tab → offer the desktop app.
    const mine = desktopOs();
    if (mine && !standalone && window.location.pathname !== '/download') {
      setOs(mine);
      setMode('desktop');
      track('desktop_install_bar_shown', { os: mine });
    }
  }, []);

  if (!mode) return null;

  const dismiss = () => {
    setMode(null);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* nothing to do — it just shows again next time */
    }
  };

  const installHere = async () => {
    track('get_app_click', { target: 'desktop_bar', os, direct: Boolean(getInstallPrompt()) });
    if (!getInstallPrompt()) {
      window.location.href = '/download';
      return;
    }
    const ok = await showInstallPrompt();
    track(ok ? 'desktop_install_accepted' : 'desktop_install_dismissed');
    if (ok) setMode(null);
  };

  if (mode === 'desktop' && os) {
    // Below the header row on a computer, so it covers no pill; a narrow
    // window falls back to the phone bar's spot at the very top.
    //
    // `pointer-events-none` on the full-width wrapper, `pointer-events-auto` on
    // the card — the same pairing <Toasts/> uses, and for the same reason. The
    // wrapper is `inset-x-0 top-0` and its box runs from the very top of the
    // window down through that `pt-[5.75rem]`, so the strip it covers is mostly
    // empty space either side of a `max-w-lg` card. Solid, that empty space
    // swallowed every click in it — including the header's own Library, Queue
    // and Jam pills, which sit inside the padding. The bar looked harmless and
    // quietly disabled the top of the page for as long as it was up.
    return (
      <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex justify-center px-3 pt-[max(0.5rem,env(safe-area-inset-top))] sm:pt-[5.75rem]">
        <div className="glass-strong pointer-events-auto flex w-full max-w-lg items-center gap-3 rounded-full py-2 pl-4 pr-2 shadow-lift">
          <span className="min-w-0 flex-1 truncate text-[0.8125rem] text-cream-100">
            Install Mehfil on your {MACHINE[os]} — its own window, free.
          </span>
          <button
            type="button"
            onClick={() => void installHere()}
            className="shrink-0 rounded-full bg-cream-50 px-3.5 py-1.5 text-[0.75rem] font-semibold text-ink-900 transition hover:bg-white active:scale-[0.97]"
          >
            Install
          </button>
          <button
            onClick={dismiss}
            aria-label="Not now"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-cream-400 transition hover:text-cream-100"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex justify-center px-3 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <div className="glass-strong pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-full py-2 pl-4 pr-2 shadow-lift">
        <span className="flex flex-1 items-center gap-1 text-[0.8125rem] text-cream-100">
          Add Mehfil to your Home Screen — tap
          {/* the iOS Share glyph, so the instruction points at the real button */}
          <svg viewBox="0 0 24 24" className="mx-0.5 inline h-4 w-4 shrink-0" fill="none" stroke="currentColor" aria-label="Share">
            <path d="M12 15V4m0 0 3.5 3.5M12 4 8.5 7.5" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M7 11H5.5A1.5 1.5 0 0 0 4 12.5v6A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5v-6A1.5 1.5 0 0 0 18.5 11H17" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          then “Add to Home Screen”.
        </span>
        <button
          onClick={dismiss}
          aria-label="Not now"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-cream-400 transition hover:text-cream-100"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </div>
  );
}
