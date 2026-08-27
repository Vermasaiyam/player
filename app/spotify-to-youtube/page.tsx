import PageShell, { Section, Steps, Supports } from '@/components/PageShell';
import { pageMeta } from '@/lib/pages';

const SLUG = '/spotify-to-youtube';

export const metadata = pageMeta(SLUG);

const STEPS = [
  {
    title: 'Copy the playlist link',
    body: 'In Spotify: open the playlist, tap the ⋯ menu, then Share → Copy link. On a computer it is right-click → Share → Copy link to playlist. An album or a single song works exactly the same.',
  },
  {
    title: 'Paste it into Mehfil',
    body: 'There is one box on the home page. Paste and it starts reading the playlist straight away — no account, no permissions screen, nothing to authorise.',
  },
  {
    title: 'Press play',
    body: 'It plays from the first song to the last, in the order the playlist has them. The words appear alongside when they are available, and your lock screen shows the song and the controls.',
  },
];

const ROWS = [
  {
    what: 'A public playlist',
    yes: true,
    note: 'However long the playlist is — for most, the whole thing in one go.',
  },
  {
    what: 'An album, or one song',
    yes: true,
    note: 'Same link, same box.',
  },
  {
    what: 'A private or collaborative playlist',
    yes: false,
    note: 'Spotify does not publish those to anyone who is not signed in, so there is nothing for Mehfil to read. Set it to public and paste it again.',
  },
  {
    what: 'Songs you uploaded yourself',
    yes: false,
    note: 'Local files exist only on your own device. There is no song to go and find.',
  },
  {
    what: 'Podcasts and audiobooks',
    yes: false,
    note: 'Mehfil looks for music by its title and artist. It will not find an episode.',
  },
  {
    what: 'Apple Music, JioSaavn, Gaana, Deezer',
    yes: true,
    note: 'The same three steps. Paste a link from any of them.',
  },
];

export default function Page() {
  return (
    <PageShell
      slug={SLUG}
      eyebrow="Spotify to YouTube"
      heading="Play a Spotify playlist on YouTube, free"
      lede="Paste the link. Mehfil reads the song names, finds each one, and plays the list in order on one quiet screen. No Spotify account, no Premium, and nothing to install."
    >
      <Section title="Three steps" id="steps">
        <Steps items={STEPS} />
      </Section>

      <Section title="Where the music actually comes from" id="how">
        <p>
          Not from Spotify, and it cannot be. Spotify only lets its own app play its
          songs — that is how the licensing works, and no website can get around it
          honestly.
        </p>
        <p>
          So Mehfil reads the one thing a public playlist does make available: the song
          names and the artists. Then it finds each song and plays that instead. Your
          Spotify account is never touched, never asked for and never signed in to,
          because none of this needs it.
        </p>
        <p>
          Which also explains the one thing to expect: what plays is a different copy of
          the same song. Usually the official one, occasionally a live version or an
          upload with a slightly different length. If the wrong song comes up you can
          skip it, and the rest of the list carries on.
        </p>
      </Section>

      <Section title="What works, and what does not" id="supports">
        <Supports rows={ROWS} />
        <p>
          If a song genuinely cannot be found — taken down, never uploaded, or blocked
          where you are — Mehfil passes over it and says so on the queue, rather than
          quietly dropping it and leaving you to notice a shorter playlist later.
        </p>
      </Section>

      <Section title="Two honest limits" id="limits">
        <p>
          <strong className="font-medium text-cream-100">It does not remove ads.</strong>{' '}
          Mehfil blocks nothing. Most songs play from a plain audio file, which carries
          no ads at all; the few that exist only as a video play that way instead, and
          those carry whatever the video carries.
        </p>
        <p>
          <strong className="font-medium text-cream-100">
            A phone browser will stop the music eventually.
          </strong>{' '}
          Mehfil holds the page open for as long as something is playing, and the lock
          screen controls work — but a phone that decides to sleep the page will win.
          Adding Mehfil to your home screen makes it more reliable, and{' '}
          <a
            href="/download"
            className="text-cream-300 underline decoration-white/20 underline-offset-4 hover:text-cream-100"
          >
            the Android app
          </a>{' '}
          removes the problem altogether.
        </p>
      </Section>
    </PageShell>
  );
}
