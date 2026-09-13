'use client';

import { useEffect, useState } from 'react';
import { track } from '@/lib/firebase';
import {
  captureInstallPrompt,
  getInstallPrompt,
  isStandalone,
  onInstallPromptChange,
  showInstallPrompt,
} from '@/lib/installPrompt';

/**
 * "Install on this computer" — Mehfil as a desktop app on Windows and Mac, for
 * free, through the browser's own install (the site is a PWA: its own window,
 * a Start menu / Applications entry, a Dock or taskbar icon, and it opens
 * without the browser around it). One click where the browser offers the
 * prompt (Chrome, Edge, Brave); the menu path where it does not; and a plain
 * "you already have it" when this IS the installed window.
 */
type Way = 'prompt' | 'menu' | 'safari' | 'firefox' | 'installed' | 'phone';

export default function InstallDesktop() {
  const [way, setWay] = useState<Way | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    captureInstallPrompt();
    const decide = () => {
      const ua = navigator.userAgent;
      const phone =
        /Android|iPhone|iPad|iPod/i.test(ua) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      if (phone) return setWay('phone');
      if (isStandalone()) return setWay('installed');
      if (getInstallPrompt()) return setWay('prompt');
      if (/Firefox/i.test(ua)) return setWay('firefox');
      if (/Safari/i.test(ua) && !/Chrome|Chromium|Edg/i.test(ua)) return setWay('safari');
      setWay('menu');
    };
    decide();
    return onInstallPromptChange(decide);
  }, []);

  // Which install route the visitor was shown (prompt button vs menu / Safari /
  // Firefox text, or "already installed"), once per visit to the page.
  useEffect(() => {
    if (way && way !== 'phone') track('desktop_install_shown', { way });
  }, [way]);

  if (!way || way === 'phone') return null;

  const install = async () => {
    setBusy(true);
    track('get_app_click', { target: 'desktop_pwa' });
    const ok = await showInstallPrompt();
    setBusy(false);
    track(ok ? 'desktop_install_accepted' : 'desktop_install_dismissed');
    if (ok) setWay('installed');
  };

  const isMac = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform);

  return (
    <section className="card-3d">
      <div className="glass-strong rounded-2xl p-6 text-center sm:p-8">
        <p className="font-display text-[1.5rem] leading-snug text-cream-50">
          {way === 'installed' ? 'Mehfil is installed on this computer' : 'Mehfil on your computer'}
        </p>
        <p className="mx-auto mt-2 max-w-sm text-[0.8125rem] leading-relaxed text-cream-400">
          {way === 'installed'
            ? `Open it from ${isMac ? 'Launchpad or the Dock' : 'the Start menu or taskbar'} like any other app.`
            : 'Windows and Mac. Its own window, its own icon, opens without the browser. Free.'}
        </p>

        {way === 'prompt' && (
          <button
            type="button"
            onClick={() => void install()}
            disabled={busy}
            className="mt-5 inline-flex items-center gap-2 rounded-full bg-cream-50 px-6 py-3 text-[0.8125rem] font-semibold text-ink-900 transition hover:bg-white active:scale-[0.98] disabled:opacity-60"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" aria-hidden>
              <path d="M12 4v11m0 0 4-4m-4 4-4-4" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M5 19h14" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            {busy ? 'Installing…' : 'Install on this computer'}
          </button>
        )}

        {way === 'menu' && (
          <p className="mx-auto mt-5 max-w-md text-[0.8125rem] leading-relaxed text-cream-200">
            In this browser, install from its menu: in <strong className="font-medium text-cream-50">Chrome</strong> open the
            ⋮ menu → <em>Cast, save and share</em> → <em>Install Mehfil</em>; in{' '}
            <strong className="font-medium text-cream-50">Edge</strong> open the … menu → <em>Apps</em> →{' '}
            <em>Install Mehfil</em>. Or look for the small install icon at the right end of the address bar.
          </p>
        )}

        {way === 'safari' && (
          <p className="mx-auto mt-5 max-w-md text-[0.8125rem] leading-relaxed text-cream-200">
            In Safari on a Mac (macOS Sonoma or newer): open the <strong className="font-medium text-cream-50">File</strong>{' '}
            menu → <em>Add to Dock…</em>. Mehfil then opens from the Dock as its own app.
          </p>
        )}

        {way === 'firefox' && (
          <p className="mx-auto mt-5 max-w-md text-[0.8125rem] leading-relaxed text-cream-200">
            Firefox cannot install sites as apps. Open this page once in Chrome, Edge or Safari and the install
            button appears there; the site itself works fine in Firefox.
          </p>
        )}
      </div>
    </section>
  );
}
