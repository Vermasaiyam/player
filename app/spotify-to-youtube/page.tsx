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
      lede="Paste the link and Mehfil plays your Spotify playlist in order on one quiet screen. No Spotify account, no Premium, and nothing to install."
    >
      <Section title="Three steps" id="steps">
        <Steps items={STEPS} />
      </Section>

      <Section title="No account, no Premium" id="how">
        <p>
          You do not need a Spotify account, and you never sign in to one. Paste a public
          playlist link and Mehfil plays it for you — free, on one quiet screen, from the
          first song to the last.
        </p>
        <p>
          One thing to expect: now and then a song plays as a slightly different copy —
          usually the official one, occasionally a live version or one of a slightly
          different length. If the wrong one comes up you can skip it, and the rest of
          the list carries on.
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

      <Section title="One honest limit" id="limits">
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
