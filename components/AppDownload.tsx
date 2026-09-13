'use client';

import { useEffect, useState } from 'react';
import { APP_EXTRAS } from '@/lib/appExtras';
import { track } from '@/lib/firebase';
import { MACHINE, type DesktopOs, type InstallWay } from '@/lib/deviceOs';
import {
  captureInstallPrompt,
  desktopOs,
  installWay,
  isStandalone,
  onInstallPromptChange,
  showInstallPrompt,
} from '@/lib/installPrompt';

/**
 * "Get the app" — a download for the Android app.
 *
 * The list of what the app adds lives in `lib/appExtras.ts`, shared with the
 * /download page so the two can never promise different things.
 *
 * The link is an env var so this repo never hard-codes a release URL, and so
 * the whole section simply disappears until an app has actually been published:
 * a download button that 404s is worse than no button. Set
 * `NEXT_PUBLIC_APK_URL` to the release APK (see the app repo's docs/APP_SETUP).
 *
 * Deliberately plain: no "APK", no "sideload", no version numbers — just what it
 * does and one honest line about the install prompt, so a non-technical listener
 * is not surprised by it.
 *
 * ON A COMPUTER the same card is the DESKTOP install instead: the phone file is
 * useless on a Mac, so the button installs Mehfil as its own window (Chrome,
 * Edge, Brave), or leads to the Download page's step-by-step where the browser
 * offers no prompt (Safari, Firefox). Nothing until the device is known, so a
 * Mac never flashes the phone card first.
 */
const APK_URL = process.env.NEXT_PUBLIC_APK_URL;

const DOWNLOAD_ICON = (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" aria-hidden>
    <path d="M12 4v11m0 0 4-4m-4 4-4-4" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M5 19h14" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

const BUTTON =
  'mt-6 inline-flex items-center gap-2 rounded-full bg-cream-50 px-6 py-3 text-[0.8125rem] font-semibold text-ink-900 transition hover:bg-white active:scale-[0.98] disabled:opacity-60';

export default function AppDownload() {
  const [os, setOs] = useState<DesktopOs | null | undefined>(undefined);
  const [way, setWay] = useState<InstallWay | 'installed'>('menu');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    captureInstallPrompt();
    setOs(desktopOs());
    const decide = () => setWay(isStandalone() ? 'installed' : installWay());
    decide();
    return onInstallPromptChange(decide);
  }, []);

  if (os === undefined) return null; // not known yet

  if (os) {
    const machine = MACHINE[os];
    const install = async () => {
      setBusy(true);
      track('get_app_click', { target: 'desktop_home', os });
      const ok = await showInstallPrompt();
      setBusy(false);
      track(ok ? 'desktop_install_accepted' : 'desktop_install_dismissed');
      if (ok) setWay('installed');
    };
    return (
      <section className="relative z-10 mx-auto w-full max-w-2xl px-6 py-10">
        <div className="glass-strong rounded-2xl p-6 text-center shadow-lift sm:p-8">
          <p className="text-[0.625rem] font-medium uppercase tracking-[0.4em] text-gold-400/70">
            For your computer
          </p>
          <h2
            className="mt-3 text-[1.375rem] leading-snug text-cream-50 sm:text-[1.625rem]"
            style={{ fontFamily: 'var(--font-display), serif' }}
          >
            {way === 'installed' ? `Mehfil is installed on this ${machine}` : `Mehfil on your ${machine}`}
          </h2>
          <p className="mx-auto mt-2.5 max-w-md text-balance text-[0.8125rem] leading-relaxed text-cream-400">
            {way === 'installed'
              ? 'Open it like any other app — it keeps playing while you work in other windows.'
              : 'Its own window, its own icon, opens without the browser around it. Music keeps playing while you work in other windows. Free, and nothing to download or unzip.'}
          </p>

          {way === 'prompt' && (
            <button type="button" onClick={() => void install()} disabled={busy} className={BUTTON}>
              {DOWNLOAD_ICON}
              {busy ? 'Installing…' : `Install on this ${machine}`}
            </button>
          )}
          {(way === 'menu' || way === 'safari' || way === 'firefox') && (
            <a href="/download#desktop" className={BUTTON} onClick={() => track('get_app_click', { target: 'desktop_home_steps', os })}>
              {DOWNLOAD_ICON}
              {`How to install on your ${machine}`}
            </a>
          )}

          {way !== 'installed' && (
            <p className="mx-auto mt-4 max-w-sm text-[0.6875rem] leading-relaxed text-cream-600">
              {way === 'prompt'
                ? 'One click — the browser installs the site as an app. It updates itself whenever the site does.'
                : way === 'safari'
                  ? 'In Safari: File → Add to Dock. Or open this page in Chrome, Edge or Brave for a one-click install.'
                  : way === 'firefox'
                    ? 'Firefox cannot install sites as apps — open this page in Chrome, Edge or Brave and the install button appears.'
                    : 'Or look for the small install icon at the right end of the address bar.'}
            </p>
          )}
          {APK_URL && (
            <p className="mx-auto mt-3 max-w-sm text-[0.6875rem] leading-relaxed text-cream-600">
              On an Android phone? Open this page there and the phone app is one tap away.
            </p>
          )}
        </div>
      </section>
    );
  }

  if (!APK_URL) return null;

  return (
    <section className="relative z-10 mx-auto w-full max-w-2xl px-6 py-10">
      <div className="glass-strong rounded-2xl p-6 text-center shadow-lift sm:p-8">
        <p className="text-[0.625rem] font-medium uppercase tracking-[0.4em] text-gold-400/70">
          For your phone
        </p>
        <h2
          className="mt-3 text-[1.375rem] leading-snug text-cream-50 sm:text-[1.625rem]"
          style={{ fontFamily: 'var(--font-display), serif' }}
        >
          Take the whole playlist with you
        </h2>
        <p className="mx-auto mt-2.5 max-w-md text-balance text-[0.8125rem] leading-relaxed text-cream-400">
          Everything on this page, and six things a browser is simply not
          allowed to do.
        </p>

        <ul className="mx-auto mt-7 grid max-w-xl gap-x-6 gap-y-5 text-left sm:grid-cols-2">
          {APP_EXTRAS.map(({ title, body }) => (
            <li key={title}>
              <p className="text-[0.8125rem] font-medium text-cream-50">{title}</p>
              <p className="mt-1 text-[0.75rem] leading-relaxed text-cream-400">{body}</p>
            </li>
          ))}
        </ul>

        <a href={APK_URL} className={BUTTON} onClick={() => track('get_app_click', { target: 'apk_home' })}>
          {DOWNLOAD_ICON}
          Get the app
        </a>

        <p className="mx-auto mt-4 max-w-sm text-[0.6875rem] leading-relaxed text-cream-600">
          It installs from the file you download, so your phone may ask you to
          allow it once — that is normal for an app you get outside the store.
        </p>

        <p className="mx-auto mt-3 max-w-sm text-[0.6875rem] leading-relaxed text-cream-600">
          On iPhone? The app is Android-only for now — open this page in Safari
          and choose <span className="text-cream-400">Add to Home Screen</span> to
          use Mehfil as an app.
        </p>
      </div>
    </section>
  );
}
