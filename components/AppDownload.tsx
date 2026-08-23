'use client';

/**
 * "Get the app" — a download for the Android app.
 *
 * The website plays in the background too now, so the pitch is no longer "this
 * is the only way": it is that the app manages it for EVERY song. A handful of
 * songs are only available to the website as a video, and a video stops the
 * moment you leave the page; the app has no such gap.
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
          Every song, still playing with the screen off
        </h2>
        <p className="mx-auto mt-2.5 max-w-md text-balance text-[0.8125rem] leading-relaxed text-cream-400">
          This page keeps most songs going when you lock your phone. The Android
          app manages it for all of them — with the song and controls on your
          lock screen, the way a music app should.
        </p>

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
      </div>
    </section>
  );
}
