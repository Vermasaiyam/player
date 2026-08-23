'use client';

/**
 * "Get the app" — a download for the Android app.
 *
 * EVERY LINE HERE IS SOMETHING THE BROWSER CANNOT DO, and every one was checked
 * against the app before it was written. That is the whole method: a page full
 * of things this page already does is not a reason to install anything, and a
 * claim that turns out to be false is worse than no page at all — the download
 * is the moment someone decides to trust this.
 *
 * Left out on purpose, because the website does them too: signing in and having
 * your library follow you, bringing a YouTube channel across, synced lyrics,
 * speed. Real features, no reason to install.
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

const EXTRAS: { title: string; body: string }[] = [
  {
    title: 'Download the whole playlist',
    body: 'One song, a handful, or every track in the list — as audio, or as the video. It downloads in the background and you can stop any of it at any point.',
  },
  {
    title: 'Then play it with no signal',
    body: 'On a flight, on the underground, out where there are no bars. What you have downloaded plays the same as it does here.',
  },
  {
    title: 'Search for any song at all',
    body: 'Not only the ones you have already played. Type a name, get the song, press play — no link to find, nothing to paste.',
  },
  {
    title: 'Every song survives a locked screen',
    body: 'Not most of them. Lock the phone or open something else and it carries on, with the song and the controls where you expect them.',
  },
  {
    title: 'Watch it, then walk away',
    body: 'Full screen, double-tap to skip, the same speed control. Leave the app mid-video and the song hands itself over to the audio and keeps going.',
  },
  {
    title: 'On your home screen',
    body: 'A small widget showing what is playing. Tap it and you are back where you were.',
  },
];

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
          {EXTRAS.map(({ title, body }) => (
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
      </div>
    </section>
  );
}
