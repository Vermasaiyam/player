'use client';

import { useEffect, useState } from 'react';
import { usePlayer } from '@/store/player';
import { track } from '@/lib/firebase';
import { appOffer, type AppOffer } from '@/lib/appRelease';

/**
 * The sticky Android bar, at the foot of the phone screen: get the app, or
 * update the one you have.
 *
 * WHY THIS EXISTS SEPARATELY FROM <GetAppPrompt/>: that one's Android branch
 * only appeared when Chrome fired `beforeinstallprompt`, which it does at its
 * own discretion — not at all once the site is already installed, and never on
 * a browser that does not implement it. So the Android CTA was invisible to
 * most of the people it was for. GetAppPrompt still swallows that event (to
 * kill Chrome's own mini-infobar) and still owns the iOS Add-to-Home-Screen
 * nudge; Android is offered here instead, where it does not depend on the
 * browser volunteering anything.
 *
 * WHAT IT OFFERS IS NOT FIXED. lib/appRelease asks the account whether any
 * Android device of theirs is running the app and which build it is on, and
 * compares that to the published one:
 *   • no app     → "Get the Android app", every visit until they have it.
 *   • behind     → "Update Mehfil", pointing at the same APK the app's own
 *                  updater uses, because a sideloaded app can be left behind
 *                  for months if it is never opened.
 *   • up to date → nothing at all. This bar used to be sold to everybody
 *                  forever, including the people already running the thing.
 *
 * ANDROID ONLY. iOS has no app to install — the website IS the iOS product —
 * and a bar offering a download there would be a lie with a button on it.
 *
 * IT GETS OUT OF THE WAY. Hidden from `sm` up (a desktop cannot run an APK),
 * gone the moment a queue exists — the MiniPlayer owns the bottom of the
 * screen then — and dismissible for THIS VISIT. Not forever any more: somebody
 * who has not installed it is asked again next time they open the site, which
 * is the point of asking at all, and somebody who has is not asked again by
 * the rule above rather than by a flag in their browser.
 */
const APK_URL = process.env.NEXT_PUBLIC_APK_URL;

/**
 * sessionStorage, deliberately: "not now" means not now. It used to be
 * localStorage, shared with <GetAppPrompt/> — one dismissal silenced the offer
 * on that phone for good, including for people who never did install the app.
 * GetAppPrompt keeps its own permanent key for the iOS and desktop bars, which
 * this one never shows beside.
 */
const DISMISS_KEY = 'mehfil.getapp.dismissed';

export default function AppCta() {
  const [offer, setOffer] = useState<AppOffer>(null);
  const hasQueue = usePlayer((s) => s.tracks.length > 0);
  // Re-asked when they sign in: the account is what knows about the app, so
  // before sign-in the honest answer is always "offer it".
  const uid = usePlayer((s) => s.user?.uid ?? null);

  useEffect(() => {
    if (!APK_URL || !/Android/i.test(navigator.userAgent)) return;
    try {
      if (sessionStorage.getItem(DISMISS_KEY) === '1') return;
    } catch {
      /* private mode — showing it is the harmless side to err on */
    }
    let live = true;
    /**
     * A beat before it appears, for two reasons: the store rehydrates from
     * localStorage after first paint, so asking about the queue any earlier
     * gets the default empty answer and flashes the bar at someone who was
     * already mid-playlist; and a bar that slams in during load reads as an
     * ad, which is the one thing this site promises you will not get.
     */
    const t = window.setTimeout(() => {
      void appOffer().then((next) => {
        if (!live) return;
        setOffer(next);
        if (next?.kind === 'update') track('app_update_bar_shown', { version: next.versionName });
      });
    }, 1500);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [uid]);

  if (!offer || hasQueue) return null;

  const dismiss = () => {
    setOffer(null);
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* it simply offers again on the next page */
    }
  };

  const updating = offer.kind === 'update';
  const href = (updating ? offer.apkUrl : null) ?? APK_URL;

  return (
    <div
      /**
       * z-30: ABOVE the page, BELOW the sheets.
       *
       * At the sheets' own z-40 this floated on top of an open `aria-modal`
       * dialog — a promo bar sitting over the sign-in form, which is both ugly
       * and wrong about what has focus. A step down puts it under their scrim,
       * so it dims with everything else while a sheet is open, and the
       * MiniPlayer (also z-40) keeps the bottom of the screen to itself.
       */
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:hidden"
      // The page below keeps scrolling under it; nothing reflows when it goes.
      role="complementary"
      aria-label={updating ? 'Update the Android app' : 'Get the Android app'}
    >
      <div className="glass-strong pointer-events-auto flex items-center gap-3 rounded-full py-2 pl-4 pr-2 shadow-lift">
        <span className="flex-1 text-[0.8125rem] leading-tight text-cream-100">
          {updating ? 'A new version of the app' : 'Get the Android app'}
          <span className="block text-[0.6875rem] text-cream-400">
            {updating
              ? `Mehfil ${offer.versionName} is ready to install`
              : 'Offline playlists, and it plays with the screen off'}
          </span>
        </span>
        <a
          href={href}
          onClick={() => {
            // Same event name the top prompt sends, with a different source, so
            // the two placements can be compared rather than merged.
            track('get_app_click', {
              target: updating ? 'apk_update' : 'apk_sticky',
              ...(updating ? { version: offer.versionName } : {}),
            });
            dismiss();
          }}
          className="rounded-full bg-cream-50 px-4 py-1.5 text-[0.8125rem] font-semibold text-ink-900 transition hover:bg-white active:scale-[0.98]"
        >
          {updating ? 'Update' : 'Install'}
        </a>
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
