import PageShell, { Section, Supports } from '@/components/PageShell';
import { pageMeta } from '@/lib/pages';

const SLUG = '/alternatives';

export const metadata = pageMeta(SLUG);

const ROWS = [
  {
    what: 'Completely free, no subscription',
    yes: true,
    note: 'Nothing is held back behind a paid tier. There is no paid version of Mehfil to upgrade to.',
  },
  {
    what: 'No ads between songs',
    yes: true,
    note: 'Most songs play from a plain audio file that carries no ads at all. The few available only as a video carry whatever that video carries — Mehfil adds none of its own.',
  },
  {
    what: 'Plays in the background, screen off',
    yes: true,
    note: 'On the Android app: lock the phone and it keeps playing, with controls on the lock screen. In a browser tab it works for as long as the tab stays open.',
  },
  {
    what: 'No account required',
    yes: true,
    note: 'Nothing to sign up for to start listening. Signing in is optional, and all it does is carry your playlists to your other phone or laptop.',
  },
  {
    what: 'Streams the song itself, not a download first',
    yes: true,
    note: 'Press play and it starts — nothing to fetch as a file before you can hear it.',
  },
  {
    what: 'A catalogue of its own to browse',
    yes: false,
    note: 'Mehfil has no library to scroll through. Paste a Spotify, Apple Music, Gaana or Deezer playlist link instead, and it plays that.',
  },
  {
    what: 'Save songs for fully offline listening',
    yes: true,
    note: 'In the Android app, a saved playlist keeps playing with no connection at all. Not on the website — a browser tab cannot store audio that way.',
  },
];

export default function Page() {
  return (
    <PageShell
      slug={SLUG}
      eyebrow="Looking for a free alternative?"
      heading="A free alternative to Spotify and YouTube Music"
      lede="Mehfil has no catalogue of its own — it plays the playlist you already made, free, with no ads between songs, no shuffle lock and no account required."
    >
      <Section title="What that actually means" id="what">
        <p>
          Most free tiers of the big services trade something for &ldquo;free&rdquo;: ads between
          songs, playback that stops when the screen locks, or a shuffle you cannot turn off.
          Mehfil does not have a free tier to trade down from — this is the whole product.
        </p>
        <Supports rows={ROWS} />
      </Section>

      <Section title="How it is different from a downloaded-files player" id="streaming">
        <p>
          Some free Android players are genuinely ad-free because they only play audio files
          already saved on your phone — nothing to stream, so nothing to serve an ad against.
          Mehfil is the other kind: paste a playlist link and it streams the songs themselves, in
          order, start to finish. If what you actually want is a library of your own MP3s with no
          internet involved at all, that is a different kind of app than this one.
        </p>
      </Section>

      <Section title="What you paste" id="paste">
        <p>
          A public playlist, album or single song link from Spotify, Apple Music, Gaana, Deezer or
          most other big music and video services. See{' '}
          <a
            href="/spotify-playlist"
            className="text-cream-300 underline decoration-white/20 underline-offset-4 hover:text-cream-100"
          >
            playing a Spotify playlist
          </a>{' '}
          for the exact steps, or{' '}
          <a
            href="/how-it-works"
            className="text-cream-300 underline decoration-white/20 underline-offset-4 hover:text-cream-100"
          >
            how it works
          </a>{' '}
          for what is deliberately missing (no feed, no recommendations) and what stays (synced
          lyrics, picking up where you left off).
        </p>
      </Section>

      <Section title="Get it" id="get">
        <p>
          Works straight in a browser, anywhere — including India. For background playback that
          survives a locked screen and offline saving, there is also{' '}
          <a
            href="/download"
            className="text-cream-300 underline decoration-white/20 underline-offset-4 hover:text-cream-100"
          >
            an Android app
          </a>
          , free, no Play Store account needed to install it.
        </p>
      </Section>
    </PageShell>
  );
}
