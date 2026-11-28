import PageShell, { Points, Section, Steps } from '@/components/PageShell';
import { pageMeta } from '@/lib/pages';

const SLUG = '/privacy';

export const metadata = pageMeta(SLUG);

/**
 * EVERY CLAIM ON THIS PAGE WAS CHECKED AGAINST THE CODE, not written from
 * memory of what the app is supposed to do. Where the honest answer is
 * unflattering — Google sees your playback, the CDNs see your IP, nobody has
 * audited any of this — it is on the page rather than left out, because a
 * privacy page that omits the awkward half is worse than none: it is the part
 * people are actually trying to find out.
 *
 * If you change what leaves the browser, change this page in the same commit.
 * The specific things it promises:
 *   - analytics events carry counts and platform names, never titles/queries
 *     (lib/firebase.ts `track`, and every call site)
 *   - the rate limiter keys on IP in memory and never persists it
 *     (lib/ratelimit.ts)
 *   - playlist reads, name lookups and lyrics are proxied (app/api/*), but
 *     artwork and JioSaavn audio are direct from the browser (next.config.js
 *     img-src, and /api/stream's 302)
 */

const LOCAL = [
  {
    title: 'Your library',
    body: 'Saved playlists, your own lists and Mixes are written to your browser’s storage. There is no copy anywhere else unless you sign in — which also means clearing your browser data deletes them.',
  },
  {
    title: 'Where you stopped',
    body: 'The song and the exact second, so coming back picks up where you were instead of starting the list again.',
  },
  {
    title: 'The cache',
    body: 'Titles, artwork and lyrics for things you have already played, so a second listen is instant and works on a weak connection.',
  },
  {
    title: 'Your settings',
    body: 'Text size, whether you have seen the tour, the quality you chose. Small things, kept locally.',
  },
];

const LEAVES = [
  {
    title: 'Third-party services, for the music',
    body: 'Mehfil hosts no music. Audio and video are played from third-party music and video services, and the video player is theirs, in its privacy-enhanced form where one exists. Those services still receive the request, your IP address and which song. There is no way to play their media without them knowing.',
  },
  {
    title: 'Artwork and audio, straight from the source',
    body: 'Cover art — and for some songs the audio itself — loads directly from the services behind the music — Spotify, Apple, Gaana, Deezer and the audio and video providers. Those requests come from your browser, so those companies see your IP address and what you loaded.',
  },
  {
    title: 'Our server, for the boring parts',
    body: 'Reading a playlist, finding a song by name and fetching lyrics all go through Mehfil first — so the services behind them see our server, not you. Our host keeps ordinary web-server logs, as every host does. Mehfil adds no logging of its own, and the per-IP rate limit is a counter held in memory that is never written down.',
  },
  {
    title: 'Your rough area, to pick songs for you',
    body: 'When you open Mehfil, the country, state and city your internet connection appears to be in are used to choose songs that are popular around you, and, if you allow notifications, to send you news meant for your area. It is a rough guess from your connection, not your exact position — Mehfil never asks for your location and never reads your GPS. The area is not stored on our side and is not tied to who you are.',
  },
  {
    title: 'Google Analytics, for events',
    body: 'Counts and category names — that a playlist of 42 songs loaded, that an import from Spotify happened, that a player error had code 150. Never a song title, a search, or a link you pasted. Google’s own automatic events add device type, browser and country, plus an identifier stored in your browser.',
  },
];

const SIGNED_IN = [
  {
    title: 'Who you are',
    body: 'Signing in with Google gives Mehfil your email address, your name and your profile picture. Signing up with an email gives it the address. Firebase handles the password and Mehfil never sees it.',
  },
  {
    title: 'What syncs',
    body: 'Your saved playlists, your listening totals, a name for each device you use, and your text-size setting. That is the whole list, and it is what makes your library appear on your other phone.',
  },
  {
    title: 'Feedback you send',
    body: 'The message, the rating, and your name and email if you are signed in — so a reply is possible. Sent deliberately, never in the background.',
  },
  {
    title: 'A jam room',
    body: 'While a room is open it holds the code, who is in it, and what is playing, so every phone can stay on the same second. It is deleted when the room closes.',
  },
];

const REMOVE = [
  {
    title: 'Everything on this device',
    body: 'Your browser’s "clear site data" for mehfilmusic.vercel.app removes the library, the caches and the resume point in one go. Nothing survives it locally.',
  },
  {
    title: 'Stop syncing',
    body: 'Sign out. Nothing further is written to your account, and what is already on the device stays playable.',
  },
  {
    title: 'Delete the account itself',
    body: 'There is no button for this yet — an honest gap rather than a hidden one. Email vermasaiyam9@gmail.com from the address you signed up with and it will be deleted by hand, along with everything stored under it.',
  },
];

export default function Page() {
  return (
    <PageShell
      slug={SLUG}
      eyebrow="Privacy"
      heading="What Mehfil knows about you"
      lede="Short version: there is no database of what you listen to, nothing about you is sold, and there is no advertising. The longer version is below, including the parts that are not flattering."
    >
      <Section title="Nothing here is a business model" id="short">
        <p>
          Mehfil makes no money. There is no advertising to target, no analytics
          product to sell, and no investor expecting either — which is the real reason
          the list below is short, rather than any promise of virtue.
        </p>
        <p>
          The site has no database of listening. Your library, your place in a song and
          everything cached live in your own browser, on your own device.
        </p>
      </Section>

      <Section title="What stays on your device" id="local">
        <Points items={LOCAL} />
      </Section>

      <Section title="What leaves it, and who sees it" id="leaves">
        <Points items={LEAVES} />
        <p>
          The distinction worth understanding: the things Mehfil routes through its own
          server hide you from the service behind them, and the things your browser
          loads directly do not. Playing music from a third-party service means that service
          sees you. No player can honestly claim otherwise.
        </p>
      </Section>

      <Section title="Only if you sign in" id="account">
        <Points items={SIGNED_IN} />
        <p>
          Signing in is optional, and everything except syncing between devices works
          without it. Signed out, Mehfil has no idea who you are.
        </p>
      </Section>

      <Section title="What Mehfil never does" id="never">
        <p>
          It does not sell anything about you, show advertising, share anything with
          data brokers, or follow you across other websites. There is no advertising
          SDK, no third-party tracker beyond the Google tools described above, and no
          fingerprinting.
        </p>
        <p>
          It also does not read your Spotify, Apple Music or any other account. Mehfil has
          no permission on any of them and never asks you to sign in to one — it reads
          the public playlist you paste, and nothing else.
        </p>
      </Section>

      <Section title="Nobody independent has audited this" id="audit">
        <p>
          Everything above is a description of how Mehfil is built, written by the
          person who built it. No outside party has verified it. A privacy page is a
          promise, and you have no particular reason to take a stranger&rsquo;s promise
          at face value — so here is how to check it yourself instead.
        </p>
        <p>
          <strong className="font-medium text-cream-100">Watch what actually leaves.</strong>{' '}
          Open your browser&rsquo;s developer tools, go to the Network tab, and use
          Mehfil normally. Every request it makes is listed there. That is a real audit,
          it takes two minutes, and it does not require trusting this page at all.
        </p>
        <p>
          <strong className="font-medium text-cream-100">
            What you cannot do is read the code.
          </strong>{' '}
          Mehfil&rsquo;s source is not public, so you cannot check any of this by
          reading it. Saying otherwise would ask for exactly the trust this section is
          trying not to need. The network tab is the stronger check in any case: it
          shows what actually leaves your device, which is what matters, rather than
          what some code claims it does.
        </p>
        <p>
          If you check and find something on this page that is wrong, write to{' '}
          <a
            href="mailto:vermasaiyam9@gmail.com"
            className="text-cream-300 underline decoration-white/20 underline-offset-4 hover:text-cream-100"
          >
            vermasaiyam9@gmail.com
          </a>
          . A correction goes up rather than an argument.
        </p>
        <p>
          Mehfil is run by Saiyam Verma, an individual in Meerut, India — not a company.
          Anything on this page, including a request to see or delete what is held about
          you, goes to that same address and is answered by a person.
        </p>
      </Section>

      <Section title="Getting your data out, or gone" id="remove">
        <Steps items={REMOVE} />
      </Section>

      <Section title="The Android app" id="app">
        <p>
          The same, with two additions. Downloads are saved to the app&rsquo;s own
          private storage on your phone, where no other app can read them and
          uninstalling removes them along with everything else.
        </p>
        <p>
          And when the build has crash reporting switched on, a crash sends the error
          and where in the code it happened — with user identifiers explicitly turned
          off and performance tracing set to zero, so it carries no account, no song and
          no browsing.
        </p>
        <p>
          The permissions it asks for are all about playing music: internet; a
          foreground service, so playback survives you leaving the app; notifications,
          which is what puts the controls on your lock screen; a wake lock while
          something is playing; and permission to install its own updates. It never asks
          for contacts, location, the microphone, the camera or your files.
        </p>
      </Section>
    </PageShell>
  );
}
