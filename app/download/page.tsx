import DeviceOnly from '@/components/DeviceOnly';
import InstallDesktop from '@/components/InstallDesktop';
import PageShell, { Points, Section, Steps } from '@/components/PageShell';
import { APP_EXTRAS } from '@/lib/appExtras';
import { pageMeta } from '@/lib/pages';

const SLUG = '/download';

export const metadata = pageMeta(SLUG);

/**
 * ONE ACTION, MATCHED TO THE DEVICE IN HAND.
 *
 * This page used to show every route to everyone: the Android file, the
 * desktop install and the iPhone note, stacked. Two of the three were always
 * wrong for the person reading, and one of them was a dead end — an iPhone
 * cannot sideload an APK at all, so the biggest button on the page could never
 * work for an iPhone visitor.
 *
 * So the CARDS are branched and the PROSE is not. Which button you are offered
 * depends on your device; the explanations stay in the served HTML for
 * everyone, because they are what the page is meant to rank for and because
 * hiding them would make the page thinner for no one's benefit. The other
 * platforms are still reachable at the foot — quietly — since downloading on a
 * laptop to move to a phone is a real thing people do.
 */

/**
 * Same env var as the homepage section: the page exists either way, but the
 * button only appears once an APK has actually been published. A download link
 * that 404s is worse than no link, and this page is where someone has already
 * decided to trust it.
 */
const APK_URL = process.env.NEXT_PUBLIC_APK_URL;

const INSTALL = [
  {
    title: 'Download the file',
    body: 'The button above saves mehfil.apk to your phone. It is about the size of a couple of songs.',
  },
  {
    title: 'Allow the install, once',
    body: 'Your phone will ask whether to allow an app from outside the Play Store, because that is exactly what this is. Say yes and it will not ask again.',
  },
  {
    title: 'Open it and paste a playlist',
    body: 'No account, no setup screen. If you already use Mehfil in a browser, sign in and your saved playlists are there.',
  },
];

const DESKTOP = [
  {
    title: 'Install from the browser',
    body: 'Open mehfilmusic.vercel.app in Chrome, Edge, Brave or Safari on your Mac, Windows, Linux or Unix computer and press Install. There is no file to download and nothing to unzip.',
  },
  {
    title: 'It gets its own window and icon',
    body: 'Mehfil appears in the Start menu, Applications or your app launcher, pinned to the taskbar or Dock if you like, and opens without the browser around it. Music keeps playing while you work in other windows.',
  },
  {
    title: 'Sign in once, if you want',
    body: 'Your saved playlists follow you from the phone app or the website. Remove it like any other app.',
  },
];

const IOS = [
  {
    title: 'Open this page in Safari',
    body: 'It has to be Safari. Chrome and Firefox on an iPhone are Safari underneath, but only Safari itself is allowed to add a site to your Home Screen.',
  },
  {
    title: 'Share, then Add to Home Screen',
    body: 'Press the share button — the square with an arrow out of it — and scroll to “Add to Home Screen”. Mehfil gets an icon like any other app.',
  },
  {
    title: 'Open it from the icon, not the browser',
    body: 'Opened that way it runs in its own window with no address bar, and the music keeps playing with the screen off for longer than a browser tab would.',
  },
];

/** The Android file, and the only device that can do anything with it. */
function ApkCard() {
  if (!APK_URL) {
    return (
      <section className="glass rounded-2xl p-6">
        <p className="text-[0.875rem] leading-relaxed text-cream-200/80">
          The app is not published for download yet, so there is nothing here to press —
          deliberately, rather than a button that leads nowhere. Everything below is what
          it will do. In the meantime the website plays the same playlists in your
          phone&rsquo;s browser.
        </p>
      </section>
    );
  }
  return (
    <section className="card-3d">
      <div className="glass-strong rounded-2xl p-6 text-center sm:p-8">
        <p className="font-display text-[1.5rem] leading-snug text-cream-50">
          Take the whole playlist with you
        </p>
        <p className="mx-auto mt-2 max-w-sm text-[0.8125rem] leading-relaxed text-cream-400">
          Android 6 and newer. No Play Store account needed.
        </p>
        <a
          href={APK_URL}
          className="mt-5 inline-flex items-center gap-2 rounded-full bg-cream-50 px-6 py-3 text-[0.8125rem] font-semibold text-ink-900 transition hover:bg-white active:scale-[0.98]"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" aria-hidden>
            <path
              d="M12 4v11m0 0 4-4m-4 4-4-4"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path d="M5 19h14" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          Download the app
        </a>
      </div>
    </section>
  );
}

/** An iPhone cannot run the file above, so it is never offered one. */
function IosCard() {
  return (
    <section className="card-3d">
      <div className="glass-strong rounded-2xl p-6 text-center sm:p-8">
        <p className="font-display text-[1.5rem] leading-snug text-cream-50">
          On iPhone, Mehfil is this page
        </p>
        <p className="mx-auto mt-2 max-w-md text-[0.8125rem] leading-relaxed text-cream-400">
          There is no App Store version — Apple charges a yearly fee to put an app on a
          phone at all. Add this site to your Home Screen instead and it behaves as
          closely to an app as iOS permits: its own icon, its own window, no address bar.
        </p>
      </div>
    </section>
  );
}

export default function Page() {
  return (
    <PageShell
      slug={SLUG}
      eyebrow="Android, Mac, Windows and Linux"
      heading="Get Mehfil"
      lede="On a phone, the Android app does the six things a browser is simply not allowed to do. On a computer, Mehfil installs as its own app straight from the browser. Both free, and the website keeps working if you would rather not install anything."
    >
      {/* ── The one action, for the device reading the page ──────────────── */}

      {/* Android leads, and is the one the SERVER sends: it is the common case,
          nobody sees an empty space where the button belongs, and the APK link
          stays in the HTML a crawler reads. The two below replace it after the
          browser says which device this is. */}
      <DeviceOnly on={['android']} showBeforeKnown>
        <ApkCard />
      </DeviceOnly>

      <DeviceOnly on={['ios']}>
        <IosCard />
      </DeviceOnly>

      <DeviceOnly on={['desktop']}>
        <InstallDesktop />
      </DeviceOnly>

      {/* ── The explanations, for everyone ───────────────────────────────── */}

      <Section title="What the app adds" id="extras">
        <Points items={APP_EXTRAS} />
      </Section>

      <Section title="Why a browser cannot do these" id="why">
        <p>
          Two reasons, and neither is fixable in a website. A phone browser is not
          allowed to keep a page running once you leave it — it gets suspended, which is
          what stops the music. And a page cannot save a song to your phone for later in
          any way that survives clearing your browser data.
        </p>
        <p>
          The website works around the first one as far as a website is permitted to: it
          holds the page open while something is playing, and the lock screen controls
          restart it if your phone stops it anyway. The app does not have to work around
          anything.
        </p>
      </Section>

      {/* ── The steps, for the devices they apply to ─────────────────────── */}

      {/* Android and computers alike: a laptop is where plenty of people fetch
          the file to move across. Never on an iPhone, which cannot use it. */}
      {APK_URL && (
        <DeviceOnly on={['android', 'desktop']} showBeforeKnown>
          <Section title="Installing it on Android" id="install">
            <Steps items={INSTALL} />
            <p>
              <strong className="font-medium text-cream-100">
                Not being on the Play Store is a cost, not a feature.
              </strong>{' '}
              A Play Store listing costs a one-off developer fee, and until that is paid
              the app is distributed as a file — which is why your phone shows a warning.
              Every build is published openly, with its version and date, on{' '}
              <a
                href="https://github.com/Vermasaiyam/mehfil-releases/releases"
                target="_blank"
                rel="noreferrer noopener"
                className="text-cream-300 underline decoration-white/20 underline-offset-4 hover:text-cream-100"
              >
                this public release page
              </a>
              , which is where the button above downloads from and where the app looks
              when it updates itself. The warning is about how the file reached you, not
              what is in it.
            </p>
          </Section>
        </DeviceOnly>
      )}

      <DeviceOnly on={['ios']}>
        <Section title="Adding it to your Home Screen" id="ios">
          <Steps items={IOS} />
        </Section>
      </DeviceOnly>

      <DeviceOnly on={['desktop']}>
        <Section title="On a Mac, Windows, Linux or Unix computer" id="desktop">
          <Steps items={DESKTOP} />
          <p>
            This is the website installed as an app — the same way Chrome, Edge and Safari
            install any site that is built for it — so there is no separate download, no
            installer to trust, and it updates itself whenever the site does. Everything the
            website plays, it plays; what it cannot do is download songs for offline
            listening, which a browser is not permitted to do.
          </p>
        </Section>
      </DeviceOnly>

      {/* ── The other devices, kept quiet but reachable ──────────────────── */}

      <Section title="On your other devices" id="others">
        <p>
          The page offers whichever install suits the thing you are reading it on. The
          others are all still here:{' '}
          {APK_URL ? (
            <>
              <a
                href={APK_URL}
                className="text-cream-300 underline decoration-white/20 underline-offset-4 hover:text-cream-100"
              >
                the Android file
              </a>{' '}
              downloads from a computer just as well, if it is easier to move across.{' '}
            </>
          ) : null}
          On a Mac, Windows, Linux or Unix machine, open this site in Chrome, Edge, Brave
          or Safari and install it from the browser. On an iPhone, open it in Safari and
          add it to your Home Screen. Nothing is hidden from you — it is only ordered so
          the thing that works here comes first.
        </p>
      </Section>

      <Section title="What it does not do" id="limits">
        <p>
          There are no ads between songs, and it is not a way to get paid music for
          nothing — it plays the public playlists you already have. Songs that exist only
          as a video still carry whatever that video carries.
        </p>
        <p>
          There is no iPhone version. Apple requires an annual developer subscription to
          put an app on a phone at all, so for now iPhone means the website — add Mehfil
          to your home screen and it behaves as closely to an app as iOS allows.
        </p>
      </Section>
    </PageShell>
  );
}
