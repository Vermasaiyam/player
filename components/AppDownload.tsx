'use client';

import { APP_EXTRAS } from '@/lib/appExtras';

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
 */
const APK_URL = process.env.NEXT_PUBLIC_APK_URL;

export default function AppDownload() {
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

        <a
          href={APK_URL}
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-cream-50 px-6 py-3 text-[0.8125rem] font-semibold text-ink-900 transition hover:bg-white active:scale-[0.98]"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" aria-hidden>
            <path d="M12 4v11m0 0 4-4m-4 4-4-4" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M5 19h14" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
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
