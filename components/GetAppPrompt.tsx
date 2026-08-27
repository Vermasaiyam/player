'use client';

import { useEffect, useState } from 'react';

/**
 * Steer "install" to the real app, not the website.
 *
 * The site is a PWA (manifest + service worker), so on Android Chrome the
 * browser offers to install THE WEBSITE — which is not what we want people to
 * install now that the Android app exists. We can't repoint the browser's own
 * install to an APK, but we can stop it from firing its prompt and offer the
 * app instead: swallow `beforeinstallprompt` (kills the auto mini-infobar) and
 * show a slim "Install the app" bar that downloads the real APK.
 *
 * Android only. On desktop an Android APK is useless, so we leave the browser's
 * normal PWA install alone there. The manifest stays installable either way, so
 * a web-only user who really wants the standalone window (background audio, see
 * CONTEXT.md) can still add it from the browser menu.
 */
const APK_URL = process.env.NEXT_PUBLIC_APK_URL;
const DISMISS_KEY = 'mehfil.getapp.dismissed';

export default function GetAppPrompt() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!APK_URL) return;
    const isAndroid = /Android/i.test(navigator.userAgent);
    if (!isAndroid) return;

    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      /* private mode / blocked storage — just show it */
    }
    if (dismissed) return;

    const onPrompt = (e: Event) => {
      // Stop the browser from offering to install the website.
      e.preventDefault();
      setShow(true);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  if (!show || !APK_URL) return null;

  const dismiss = () => {
    setShow(false);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* nothing to do — it just shows again next time */
    }
  };

  return (
    <div className="fixed inset-x-0 top-0 z-[60] flex justify-center px-3 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <div className="glass-strong flex w-full max-w-md items-center gap-3 rounded-full py-2 pl-4 pr-2 shadow-lift">
        <span className="flex-1 text-[0.8125rem] text-cream-100">
          Get the real Mehfil app
        </span>
        <a
          href={APK_URL}
          onClick={dismiss}
          className="rounded-full bg-cream-50 px-4 py-1.5 text-[0.8125rem] font-semibold text-ink-900 transition hover:bg-white active:scale-[0.98]"
        >
          Install
        </a>
        <button
          onClick={dismiss}
          aria-label="Not now"
          className="grid h-8 w-8 place-items-center rounded-full text-cream-400 transition hover:text-cream-100"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </div>
  );
}
