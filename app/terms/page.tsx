import PageShell, { Points, Section } from '@/components/PageShell';
import { pageMeta } from '@/lib/pages';

const SLUG = '/terms';

export const metadata = pageMeta(SLUG);

/**
 * PLAIN LANGUAGE, AND ONLY CLAIMS THAT ARE TRUE OF THE CODE.
 *
 * Written the same way as `/privacy`: no borrowed boilerplate, nothing
 * promising a guarantee a one-person free project cannot keep, and the
 * unflattering parts (it can break, it can stop, nothing is warranted) said
 * plainly rather than buried. Terms that overreach are worse than none — they
 * read as copied from somewhere else, which is exactly what they would be.
 *
 * If what the app does changes — it starts charging, it starts hosting audio,
 * it gains a Play Store listing — change this page in the same commit.
 */

/** Bumped by hand when the substance changes, not on every typo. */
const UPDATED = '13 September 2026';

const SHORT = [
  {
    title: 'It is free',
    body: 'No payment, no subscription, no trial that ends. There is no paid tier waiting and nothing is being upsold to you later.',
  },
  {
    title: 'No account needed',
    body: 'Everything works signed out. An account exists only so your library can follow you between the website and the app.',
  },
  {
    title: 'For your own listening',
    body: 'Personal use. Not for rebroadcast, not for playing to a paying audience, and not as the backend of another product.',
  },
  {
    title: 'Provided as it is',
    body: 'One person builds and maintains Mehfil. It can break, change or stop, and it comes with no guarantee of any kind.',
  },
];

const FAIR = [
  {
    title: 'Do not hammer it',
    body: 'No scripted bulk requests, no working around the rate limits, nothing that makes Mehfil slower or more expensive for everyone else using it.',
  },
  {
    title: 'Do not pass it off as yours',
    body: 'The source is public to read and learn from. That is not permission to republish it as your own product or to imply Mehfil endorses yours.',
  },
  {
    title: 'Do not use it to infringe',
    body: 'Mehfil is a player for music you are entitled to listen to. Using it to copy or distribute work you have no right to is on you, not on it.',
  },
  {
    title: 'Be civil in feedback',
    body: 'Anything you send through the feedback form is read by a person. Abuse, spam or someone else’s private information will simply be deleted.',
  },
];

export default function Page() {
  return (
    <PageShell
      slug={SLUG}
      eyebrow="Terms"
      heading="Terms of use"
      lede="Mehfil is free, built by one person, and provided as it is. This page says what that means in practice: what you may do with it, what it does not promise, and where the music actually comes from."
    >
      <Section title="The short version" id="short">
        <Points items={SHORT} />
        <p className="mt-5 text-[0.8125rem] leading-relaxed text-cream-200/75">
          Using Mehfil means these terms apply to you. If you do not agree with them, the
          remedy is simple and costs you nothing: close the tab, or uninstall the app.
        </p>
      </Section>

      <Section title="Using it fairly" id="fair">
        <Points items={FAIR} />
      </Section>

      <Section title="Where the music comes from" id="music">
        <p className="text-[0.8125rem] leading-relaxed text-cream-200/75">
          Mehfil hosts no music. It has no catalogue of its own, stores no audio library
          and sells no licences. What you hear is played from third-party music and
          video services — their player on the website, and on Android a stream resolved
          on your own device. When you use Mehfil you are also using those services, and their terms
          apply to that use alongside these.
        </p>
        <p className="mt-4 text-[0.8125rem] leading-relaxed text-cream-200/75">
          That also sets the limits of what Mehfil can promise. If a service removes a
          song, blocks a video or changes how it works, it changes here too, and there is
          nothing Mehfil can do about it. A song that will not play is far more often that
          than a bug.
        </p>
        <p className="mt-4 text-[0.8125rem] leading-relaxed text-cream-200/75">
          If you hold rights in something and believe Mehfil is doing something it should
          not, write to the address at the foot of this page and say what and where. A
          person reads it, and it is a great deal faster than a formal notice.
        </p>
      </Section>

      <Section title="Accounts, if you make one" id="accounts">
        <p className="text-[0.8125rem] leading-relaxed text-cream-200/75">
          An account is optional and adds exactly one thing: your playlists, likes and
          listening follow you between devices. Keep your sign-in details to yourself —
          anyone who has them has your library. Tell us if you think someone else is in
          your account.
        </p>
        <p className="mt-4 text-[0.8125rem] leading-relaxed text-cream-200/75">
          An account that is being used to attack the service can be closed without
          warning. Yours is otherwise yours; there is no delete button yet, so ask by
          email and it will be removed by hand. The{' '}
          <a href="/privacy" className="text-gold-400/90 underline-offset-2 hover:underline">
            privacy page
          </a>{' '}
          says exactly what an account stores.
        </p>
      </Section>

      <Section title="The Android app" id="app">
        <p className="text-[0.8125rem] leading-relaxed text-cream-200/75">
          The app is installed from this site rather than from the Play Store, so your
          phone will ask you to allow an install from an unknown source. That is your
          decision to make, and Android is right to ask. The app checks for new versions
          and can install them itself, which is how a sideloaded app stays current.
        </p>
        <p className="mt-4 text-[0.8125rem] leading-relaxed text-cream-200/75">
          Only download it from{' '}
          <a href="/download" className="text-gold-400/90 underline-offset-2 hover:underline">
            this website
          </a>
          . A Mehfil APK from anywhere else was not built here and could be anything.
        </p>
      </Section>

      <Section title="What this does not promise" id="warranty">
        <p className="text-[0.8125rem] leading-relaxed text-cream-200/75">
          Mehfil is provided as it is, with no warranty of any kind. There is no uptime
          commitment, no promise that a particular song or service will keep working, and
          no guarantee that your library cannot be lost — most of it lives in your own
          browser or phone storage, and clearing that clears it. If it matters to you,
          sign in, which keeps a copy.
        </p>
        <p className="mt-4 text-[0.8125rem] leading-relaxed text-cream-200/75">
          To the extent the law allows, Mehfil is not liable for any loss arising from
          using it. Nothing here takes away rights you have as a consumer that cannot be
          signed away. These terms are governed by Indian law.
        </p>
      </Section>

      <Section title="Changes, and how to reach a person" id="contact">
        <p className="text-[0.8125rem] leading-relaxed text-cream-200/75">
          These terms can change as the app does. The date below is the honest one — it
          moves when the substance moves, not when a typo is fixed. Carrying on using
          Mehfil after a change means the new version applies.
        </p>
        <p className="mt-4 text-[0.8125rem] leading-relaxed text-cream-200/75">
          Questions, complaints and rights enquiries all go to the same place:{' '}
          <a
            href="mailto:vermasaiyam9@gmail.com"
            className="text-gold-400/90 underline-offset-2 hover:underline"
          >
            vermasaiyam9@gmail.com
          </a>
          . Mehfil is run by Saiyam Verma, an individual in Meerut, India, not a company.
        </p>
        <p className="mt-6 text-[0.75rem] text-cream-600">Last updated: {UPDATED}</p>
      </Section>
    </PageShell>
  );
}
