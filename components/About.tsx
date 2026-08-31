'use client';

/**
 * The second screen. It exists for two reasons: to say plainly how playback
 * works (and what it does not claim), and to give the page enough height for
 * the 3D backdrop's parallax to be visible at all.
 */
const CARDS: { title: string; body: string }[] = [
  {
    title: 'Your playlist, start to finish',
    body: 'Paste a link from YouTube, Spotify, Apple Music, JioSaavn, Gaana or Deezer. It plays in order, all the way through — no suggestions, no thumbnails begging to be clicked, nothing pulling you off course.',
  },
  {
    title: 'One screen, and that is all',
    body: 'No sign-up needed, nothing to pay, and no feed to fall into — just the song that is playing, the words if you want them, and the controls you actually reach for. Signing in is optional, and only makes your saved playlists follow you to your other devices.',
  },
  {
    title: 'Made for a patchy signal',
    body: 'Effects switch off and artwork gets lighter when the signal is weak, so the music keeps going. If a song does stop, it carries on from where you were instead of starting the track again.',
  },
  {
    title: 'Keeps playing when you look away',
    body: 'The song and its artwork show on your lock screen, and your headphone buttons work. Add Mehfil to your home screen and it keeps going while you use something else.',
  },
];

export default function About() {
  return (
    <section className="relative z-10 mx-auto w-full max-w-4xl px-6 pb-20 pt-2 sm:pt-4">
      <p className="text-center text-[0.625rem] font-medium uppercase tracking-[0.4em] text-gold-400/70">
        How it works
      </p>

      <div className="mt-8 grid gap-3 sm:grid-cols-2 sm:gap-4">
        {CARDS.map((card) => (
          <div key={card.title} className="card-3d">
            <article className="glass h-full rounded-2xl p-5 transition duration-300 hover:border-white/[0.14] sm:p-6">
            <h3 className="font-display text-[1.25rem] leading-snug text-cream-50">{card.title}</h3>
              <p className="mt-2.5 text-[0.8125rem] leading-relaxed text-cream-200/75">{card.body}</p>
            </article>
          </div>
        ))}
      </div>

      {process.env.NEXT_PUBLIC_DEPLOY_TAG && (
        <p className="mt-10 text-center text-[0.625rem] tracking-[0.2em] text-cream-200/35">
          {process.env.NEXT_PUBLIC_DEPLOY_TAG} · IST
        </p>
      )}
    </section>
  );
}
