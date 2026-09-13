import DeviceOnly from '@/components/DeviceOnly';
import InstallDesktop from '@/components/InstallDesktop';
import PageShell, { Points, Section, Steps } from '@/components/PageShell';
import { APP_EXTRAS } from '@/lib/appExtras';
import { pageMeta } from '@/lib/pages';

const SLUG = '/download';

export const metadata = pageMeta(SLUG);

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
    body: 'Open mehfilmusic.vercel.app in Chrome, Edge, Brave or Safari on your Mac, Windows or Linux computer and press Install. There is no file to download and nothing to unzip.',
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

export default function Page() {
  return (
    <PageShell
      slug={SLUG}
      eyebrow="Android, Mac, Windows and Linux"
      heading="Get Mehfil"
      lede="On a phone, the Android app does the six things a browser is simply not allowed to do. On a computer, Mehfil installs as its own app straight from the browser. Both free, and the website keeps working if you would rather not install anything."
    >
      {/* Desktop first for a visitor on a desktop; the card renders nothing on
          a phone, where the Android card below is the whole page. */}
      <InstallDesktop />

      {APK_URL ? (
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
              <svg
                viewBox="0 0 24 24"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                aria-hidden
              >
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
      ) : (
        <section className="glass rounded-2xl p-6">
          <p className="text-[0.875rem] leading-relaxed text-cream-200/80">
            The app is not published for download yet, so there is nothing here to press
            — deliberately, rather than a button that leads nowhere. Everything below is
            what it will do. In the meantime the website plays the same playlists in your
            phone&rsquo;s browser.
          </p>
        </section>
      )}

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

      {APK_URL && (
        <Section title="Installing it" id="install">
          <Steps items={INSTALL} />
          <p>
            <strong className="font-medium text-cream-100">
              Not being on the Play Store is a cost, not a feature.
            </strong>{' '}
            A Play Store listing costs a one-off developer fee, and until that is paid
            the app is distributed as a file — which is why your phone shows a warning.
            The app is built from{' '}
            <a
              href="https://github.com/Vermasaiyam/mehfil-app"
              target="_blank"
              rel="noreferrer noopener"
              className="text-cream-300 underline decoration-white/20 underline-offset-4 hover:text-cream-100"
            >
              this public source
            </a>
            , so the warning is about how it reached you, not what is in it.
          </p>
        </Section>
      )}

      {/* Only on a computer — desktop install steps are noise on a phone. */}
      <DeviceOnly kind="desktop">
      <Section title="On a Mac, Windows or Linux computer" id="desktop">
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
