'use client';

/**
 * The second screen. It exists for two reasons: to say plainly how playback
 * works (and what it does not claim), and to give the page enough height for
 * the 3D backdrop's parallax to be visible at all.
 */
const CARDS: { title: string; body: string }[] = [
  {
    title: 'Your playlist, start to finish',
    body: 'Paste a link from YouTube, YouTube Music or Spotify. It plays through in order — no feed, no suggested-next roulette, no thumbnail grid waiting to derail you.',
  },
  {
    title: "YouTube's own player, hidden",
    body: 'Playback runs through the privacy-enhanced embedded player. Nothing is downloaded, re-hosted or proxied — which also means ads are YouTube’s call, not something this app strips.',
  },
  {
    title: 'Built for a bad connection',
    body: 'Audio-only playback is pinned to the lowest rendition, thumbnails shrink, effects switch off on slow networks and modest hardware, and a dropped stream resumes where you were.',
  },
  {
    title: 'Keeps playing when you look away',
    body: 'Full media-session support: lockscreen art, headset buttons and notification controls. Install it to the home screen for the steadiest background playback.',
  },
];

export default function About() {
  return (
    <section className="relative z-10 mx-auto w-full max-w-4xl px-6 pb-20 pt-2 sm:pt-4">
      <p className="text-center text-[10px] font-medium uppercase tracking-[0.4em] text-gold-400/70">
        How it works
      </p>

      <div className="mt-8 grid gap-3 sm:grid-cols-2 sm:gap-4">
        {CARDS.map((card) => (
          <article
            key={card.title}
            className="glass rounded-2xl p-5 transition duration-300 hover:border-white/[0.14] sm:p-6"
          >
            <h3 className="font-display text-[20px] leading-snug text-cream-50">{card.title}</h3>
            <p className="mt-2.5 text-[13px] leading-relaxed text-cream-200/75">{card.body}</p>
          </article>
        ))}
      </div>

      <p className="mt-10 text-center text-[11px] leading-relaxed text-cream-600">
        Built by{' '}
        <a
          href="https://github.com/Vermasaiyam"
          target="_blank"
          rel="noreferrer noopener"
          className="text-cream-400 underline decoration-white/20 underline-offset-4 hover:text-cream-200"
        >
          Saiyam Verma
        </a>
        {' · '}
        <a
          href="https://github.com/Vermasaiyam/player"
          target="_blank"
          rel="noreferrer noopener"
          className="text-cream-400 underline decoration-white/20 underline-offset-4 hover:text-cream-200"
        >
          source
        </a>
      </p>
    </section>
  );
}
