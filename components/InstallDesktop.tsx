'use client';

import { useEffect, useState } from 'react';
import { track } from '@/lib/firebase';
import { MACHINE, OS_LABEL, osOrder, type DesktopOs, type InstallWay } from '@/lib/deviceOs';
import {
  captureInstallPrompt,
  desktopOs,
  installWay,
  isStandalone,
  onInstallPromptChange,
  showInstallPrompt,
} from '@/lib/installPrompt';

/**
 * "Install on this computer" — Mehfil as a desktop app on Mac, Windows and
 * Linux, for free, through the browser's own install (the site is a PWA: its
 * own window, a Start menu / Applications entry, a Dock or taskbar icon, and it
 * opens without the browser around it).
 *
 * The visitor's own system leads: a Mac sees Mac first, Linux sees Linux first,
 * and the other two sit behind it as tabs. On the machine in hand it is one
 * click where the browser offers the prompt (Chrome, Edge, Brave), the menu
 * path where it does not, and a plain "you already have it" when this IS the
 * installed window. Nothing at all on a phone, where the desktop app is not a
 * thing that can happen.
 */
type Way = InstallWay | 'installed';

const BROWSERS: Record<DesktopOs, string> = {
  mac: 'Chrome, Edge, Brave or Safari',
  windows: 'Chrome, Edge or Brave',
  linux: 'Chrome, Chromium, Edge or Brave',
  // BSD, Solaris and friends run the same Chromium builds; Firefox cannot
  // install a site as an app on any platform, so it is left out everywhere.
  unix: 'Chrome, Chromium or Brave',
};

const OPENS_FROM: Record<DesktopOs, string> = {
  mac: 'Launchpad or the Dock',
  windows: 'the Start menu or taskbar',
  linux: 'your app launcher',
  unix: 'your app launcher',
};

export default function InstallDesktop() {
  const [os, setOs] = useState<DesktopOs | null | undefined>(undefined);
  const [picked, setPicked] = useState<DesktopOs | null>(null);
  const [way, setWay] = useState<Way>('menu');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    captureInstallPrompt();
    const mine = desktopOs();
    setOs(mine);
    setPicked(mine ?? 'mac');
    const decide = () => setWay(isStandalone() ? 'installed' : installWay());
    decide();
    return onInstallPromptChange(decide);
  }, []);

  // Which install route the visitor was shown, once per visit to the page.
  useEffect(() => {
    if (os) track('desktop_install_shown', { way, os });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [os]);

  // Unknown yet, or a phone: the card is not for this device.
  if (!os || !picked) return null;

  const install = async () => {
    setBusy(true);
    track('get_app_click', { target: 'desktop_pwa', os });
    const ok = await showInstallPrompt();
    setBusy(false);
    track(ok ? 'desktop_install_accepted' : 'desktop_install_dismissed');
    if (ok) setWay('installed');
  };

  const here = picked === os; // the tab for the machine in hand
  const label = MACHINE[picked];

  return (
    <section className="card-3d">
      <div className="glass-strong rounded-2xl p-6 text-center sm:p-8">
        <p className="font-display text-[1.5rem] leading-snug text-cream-50">
          {way === 'installed' && here ? `Mehfil is installed on this ${label}` : `Mehfil on your ${label}`}
        </p>
        <p className="mx-auto mt-2 max-w-sm text-[0.8125rem] leading-relaxed text-cream-400">
          {way === 'installed' && here
            ? `Open it from ${OPENS_FROM[picked]} like any other app.`
            : 'Its own window, its own icon, opens without the browser. Free.'}
        </p>

        {/* The three systems, this one first. */}
        <div className="mt-5 flex flex-wrap justify-center gap-2" role="tablist" aria-label="Operating system">
          {osOrder(os).map((o) => (
            <button
              key={o}
              type="button"
              role="tab"
              aria-selected={o === picked}
              onClick={() => setPicked(o)}
              className={`pill ${o === picked ? '!bg-cream-50 !text-ink-900' : ''}`}
            >
              {OS_LABEL[o]}
              {o === os && <span className="text-[0.6875rem] opacity-70">this computer</span>}
            </button>
          ))}
        </div>

        {!here && (
          <p className="mx-auto mt-5 max-w-md text-[0.8125rem] leading-relaxed text-cream-200">
            Open <strong className="font-medium text-cream-50">mehfilmusic.vercel.app</strong> in {BROWSERS[picked]} on
            your {label} and press <em>Install</em> there. There is no file to carry across; the install happens
            on the machine it is for.
          </p>
        )}

        {here && way === 'prompt' && (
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
            {busy ? 'Installing…' : `Install on this ${label}`}
          </button>
        )}

        {here && way === 'menu' && (
          <p className="mx-auto mt-5 max-w-md text-[0.8125rem] leading-relaxed text-cream-200">
            In this browser, install from its menu: in <strong className="font-medium text-cream-50">Chrome</strong> open the
            ⋮ menu → <em>Cast, save and share</em> → <em>Install Mehfil</em>; in{' '}
            <strong className="font-medium text-cream-50">Edge</strong> open the … menu → <em>Apps</em> →{' '}
            <em>Install Mehfil</em>. Or look for the small install icon at the right end of the address bar.
          </p>
        )}

        {here && way === 'safari' && (
          <p className="mx-auto mt-5 max-w-md text-[0.8125rem] leading-relaxed text-cream-200">
            {picked === 'mac' ? (
              <>
                In Safari (macOS Sonoma or newer): open the <strong className="font-medium text-cream-50">File</strong>{' '}
                menu → <em>Add to Dock…</em>. Mehfil then opens from the Dock as its own app.
              </>
            ) : (
              <>This browser cannot install sites as apps here. Open this page in {BROWSERS[picked]} and press Install.</>
            )}
          </p>
        )}

        {here && way === 'firefox' && (
          <p className="mx-auto mt-5 max-w-md text-[0.8125rem] leading-relaxed text-cream-200">
            Firefox cannot install sites as apps. Open this page once in {BROWSERS[picked]} and the install button
            appears there; the site itself works fine in Firefox.
          </p>
        )}
      </div>
    </section>
  );
}
