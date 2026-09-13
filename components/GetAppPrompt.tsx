'use client';

import { useEffect, useState } from 'react';
import { track } from '@/lib/firebase';
import { captureInstallPrompt } from '@/lib/installPrompt';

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
 * Desktop is left alone here: an APK is useless there. The Download page
 * offers the browser's own install instead (see InstallDesktop) — the event is
 * caught from this component because it is on every page.
 */
const APK_URL = process.env.NEXT_PUBLIC_APK_URL;
const DISMISS_KEY = 'mehfil.getapp.dismissed';

type Mode = 'android' | 'ios';

export default function GetAppPrompt() {
  const [mode, setMode] = useState<Mode | null>(null);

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

    // Android + a published APK → steer to the real app, swallowing the PWA prompt.
    if (isAndroid && APK_URL) {
      const onPrompt = (e: Event) => {
        e.preventDefault();
        setMode('android');
      };
      window.addEventListener('beforeinstallprompt', onPrompt);
      return () => window.removeEventListener('beforeinstallprompt', onPrompt);
    }

    // iOS Safari, not yet installed → nudge Add to Home Screen (the iOS "app").
    if (isIOS && !standalone) {
      const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
      if (isSafari) setMode('ios');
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

  return (
    <div className="fixed inset-x-0 top-0 z-[60] flex justify-center px-3 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <div className="glass-strong flex w-full max-w-md items-center gap-3 rounded-full py-2 pl-4 pr-2 shadow-lift">
        {mode === 'android' ? (
          <>
            <span className="flex-1 text-[0.8125rem] text-cream-100">
              Get the real Mehfil app
            </span>
            <a
              href={APK_URL}
              onClick={() => {
                // The web→app conversion event: pair with the app's own
                // first_open (auto) to see how many site visitors got the app.
                track('get_app_click', { target: 'apk' });
                dismiss();
              }}
              className="rounded-full bg-cream-50 px-4 py-1.5 text-[0.8125rem] font-semibold text-ink-900 transition hover:bg-white active:scale-[0.98]"
            >
              Install
            </a>
          </>
        ) : (
          <span className="flex flex-1 items-center gap-1 text-[0.8125rem] text-cream-100">
            Add Mehfil to your Home Screen — tap
            {/* the iOS Share glyph, so the instruction points at the real button */}
            <svg viewBox="0 0 24 24" className="mx-0.5 inline h-4 w-4 shrink-0" fill="none" stroke="currentColor" aria-label="Share">
              <path d="M12 15V4m0 0 3.5 3.5M12 4 8.5 7.5" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M7 11H5.5A1.5 1.5 0 0 0 4 12.5v6A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5v-6A1.5 1.5 0 0 0 18.5 11H17" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            then “Add to Home Screen”.
          </span>
        )}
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
