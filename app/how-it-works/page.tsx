import PageShell, { Points, Section } from '@/components/PageShell';
import { pageMeta } from '@/lib/pages';

const SLUG = '/how-it-works';

export const metadata = pageMeta(SLUG);

const ABSENT = [
  {
    title: 'No recommendations',
    body: 'Nothing is picked for you and nothing is ranked by how long it might keep you here. The list that plays is the list you pasted.',
  },
  {
    title: 'No feed to fall into',
    body: 'There is no home page of thumbnails, no trending row, no "because you watched". One screen, and the song on it.',
  },
  {
    title: 'No account needed',
    body: 'Nothing to sign up for. Your saved playlists live on your own device; signing in is optional and all it does is carry them to your other phone or laptop.',
  },
  {
    title: 'Nothing to pay, and no ads of ours',
    body: 'Mehfil is free and shows you no advertising. It also does not block anyone else’s — see the honest note further down.',
  },
];

const KEEPS = [
  {
    title: 'The words, as they are sung',
    body: 'Each line lights up in time, and you can tap any line to jump to that moment. Some songs have no lyrics to show, and a few are untimed, so those appear as plain text.',
  },
  {
    title: 'Made for a patchy signal',
    body: 'Effects switch off and artwork gets lighter when the connection is weak, so the music keeps going. If a song does stop, it carries on from where you were rather than starting again.',
  },
  {
    title: 'It stays where you left it',
    body: 'Come back an hour later, or on another device once you have signed in, and it picks up at the second it stopped.',
  },
  {
    title: 'It plays behind your lock screen',
    body: 'The song, the artwork and the controls appear there, and your headphone buttons work. Phones are strict about this — the app is the version that never gives up.',
  },
];

export default function Page() {
  return (
    <PageShell
      slug={SLUG}
      eyebrow="How it works"
      heading="A music player with no suggestions"
      lede="You open something to play one playlist, and forty minutes later you are watching a video about a submarine. That is not an accident — the suggestions are the product. Mehfil has none of them."
    >
      <Section title="What you do" id="what">
        <p>
          Paste a link. A YouTube or YouTube Music playlist, a YouTube Mix, or a
          playlist, album or single song from Spotify, Apple Music, JioSaavn, Gaana or
          Deezer. Press play. It runs from the first song to the last.
        </p>
        <p>
          That is the whole interaction. There is no library to build first, no
          onboarding, no "what do you like?" — because the playlist you already made is
          a better answer to that question than anything a form could collect.
        </p>
      </Section>

      <Section title="What is deliberately missing" id="missing">
        <Points items={ABSENT} />
      </Section>

      <Section title="Where the music comes from" id="source">
        <p>
          YouTube, and Mehfil is honest about that. A YouTube or YouTube Music playlist
          plays directly. A playlist from any of the other services cannot — each of
          them only lets its own app play its songs — so Mehfil reads the song names and
          the artists from your playlist, finds each song, and plays that instead. You
          do not need an account anywhere and you never sign in to any of them.
        </p>
        <p>
          <strong className="font-medium text-cream-100">
            It does not remove ads, and would rather say so.
          </strong>{' '}
          Mehfil blocks nothing. Most songs play from a plain audio file, which carries
          no ads at all; the few that exist only as a video play that way, and carry
          whatever the video carries.
        </p>
      </Section>

      <Section title="What it does while you are not looking" id="keeps">
        <Points items={KEEPS} />
      </Section>

      <Section title="What it costs, and what it knows about you" id="cost">
        <p>
          It is free, and there is no paid version waiting behind it. There is no
          database: your library, your playback position and everything cached lives in
          your own browser, on your own device. Sign in and that list syncs between your
          devices — that is the only thing an account does.
        </p>
        <p>
          The whole thing is{' '}
          <a
            href="https://github.com/Vermasaiyam/player"
            target="_blank"
            rel="noreferrer noopener"
            className="text-cream-300 underline decoration-white/20 underline-offset-4 hover:text-cream-100"
          >
            open source under the MIT licence
          </a>
          , so none of the above has to be taken on trust.
        </p>
      </Section>
    </PageShell>
  );
}
