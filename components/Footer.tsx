'use client';

import { useAds } from '@/components/Ads';
import ShareButton from '@/components/ShareButton';
import { creativesFor } from '@/lib/adsConfig';
import { CONTENT_PAGES } from '@/lib/pages';

/**
 * Who made this, and how to reach them. Brand marks are inline paths rather
 * than an icon package — three SVGs are not worth a dependency, and this keeps
 * the CSP free of any external script.
 */

type Link = {
  label: string;
  handle: string;
  href: string;
  icon: (props: { className?: string }) => JSX.Element;
};

const GitHubMark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden>
    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
  </svg>
);

const LinkedInMark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden>
    <path d="M3.6 5.3H.9V15h2.7V5.3ZM2.25 1a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2ZM15 9.5c0-2.6-1.4-3.8-3.2-3.8-1.5 0-2.2.8-2.6 1.4V5.3H6.5c.04.8 0 9.7 0 9.7h2.7V9.6c0-.25.02-.5.09-.67.2-.5.65-1 1.4-1 1 0 1.38.75 1.38 1.85V15H15V9.5Z" />
  </svg>
);

const MailMark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" aria-hidden>
    <rect x="3" y="5" width="18" height="14" rx="2.5" strokeWidth="1.5" />
    <path d="m3.5 7 8.5 6 8.5-6" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const GlobeMark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" aria-hidden>
    <circle cx="12" cy="12" r="9" strokeWidth="1.5" />
    <path d="M3 12h18M12 3c2.5 2.6 2.5 15.4 0 18M12 3c-2.5 2.6-2.5 15.4 0 18" strokeWidth="1.5" />
  </svg>
);

/**
 * Email first: it is the one that says "write to me", and the rest are
 * profiles. `mailto:` opens whatever the reader already uses, and on a machine
 * with no mail client set up the address is still right there to copy.
 */
const LINKS: Link[] = [
  {
    label: 'Email',
    handle: 'vermasaiyam9@gmail.com',
    href: 'mailto:vermasaiyam9@gmail.com',
    icon: MailMark,
  },
  {
    label: 'GitHub',
    handle: '@Vermasaiyam',
    href: 'https://github.com/Vermasaiyam',
    icon: GitHubMark,
  },
  {
    label: 'Portfolio',
    handle: 'saiyam05.vercel.app',
    href: 'https://saiyam05.vercel.app/',
    icon: GlobeMark,
  },
  {
    label: 'LinkedIn',
    handle: 'in/saiyam05',
    href: 'https://www.linkedin.com/in/saiyam05/',
    icon: LinkedInMark,
  },
];

export default function Footer() {
  // The promo feed's name, or '' when there is no feed to link to.
  const ads = useAds();
  const spotlight = creativesFor(ads, 'reels').length ? ads.reels.label : '';

  return (
    <footer className="relative z-10 mx-auto w-full max-w-4xl px-6 pb-12">
      <div className="hairline h-px w-full" />

      {/* Sharing lives here rather than in the hero: offering to pass Mehfil on
          before a single note has played was asking too early, and it was one
          more thing standing between arriving and the paste box. */}
      <div className="mt-6 flex justify-center">
        <ShareButton
          kind="app"
          label="Share Mehfil"
          className="pill inline-flex items-center !px-3.5 !py-1.5 !text-[0.71875rem] text-cream-300"
        />
      </div>

      {/*
        THE ONLY PATH TO THE CONTENT PAGES, for a person and for a crawler.
        Four pages nothing links to are four pages Google treats as orphans and
        largely ignores, so this row is not decoration — it is what makes them
        worth having. Plain anchors, from the registry in lib/pages.ts.
      */}
      <nav aria-label="More about Mehfil" className="mt-6 flex flex-wrap justify-center gap-2">
        {CONTENT_PAGES.map((page) => (
          <a
            key={page.slug}
            href={page.slug}
            className="pill !px-3.5 !py-1.5 !text-[0.71875rem] text-cream-300"
          >
            {page.nav}
          </a>
        ))}
        {/*
          The promo feed, and ONLY while there is one. It is not in the page
          registry on purpose: that registry is the site's own content, and a
          link that appears and disappears with an ad document does not belong
          in the sitemap.
        */}
        {spotlight && (
          <a
            href="/spotlight"
            className="pill !px-3.5 !py-1.5 !text-[0.71875rem] text-cream-300"
          >
            {spotlight}
          </a>
        )}
      </nav>

      <div className="mt-8 flex flex-col items-center gap-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="text-center sm:text-left">
          <p className="text-[0.625rem] font-medium uppercase tracking-[0.4em] text-gold-400/70">
            Get in touch
          </p>
          <p
            className="mt-3 text-[1.375rem] leading-tight text-cream-50"
            style={{ fontFamily: 'var(--font-display), serif' }}
          >
            Saiyam Verma
          </p>
          <p className="mt-1.5 max-w-[24rem] text-[0.75rem] leading-relaxed text-cream-600">
            Built Mehfil, from Meerut, India. Open to collaborating, or to a conversation
            about any of it — write to{' '}
            <a
              href="mailto:vermasaiyam9@gmail.com"
              className="text-cream-400 underline decoration-white/20 underline-offset-4 hover:text-cream-200"
            >
              vermasaiyam9@gmail.com
            </a>
            .
          </p>
        </div>

        <nav aria-label="Social links" className="flex flex-col gap-2">
          {LINKS.map(({ label, handle, href, icon: Icon }) => (
            <a
              key={label}
              href={href}
              // A mailto opens a mail client, not a page — a blank tab left
              // behind after it fires is the browser's most pointless artefact.
              {...(href.startsWith('mailto:')
                ? {}
                : {
                    target: '_blank',
                    // noopener is what actually matters: without it the opened
                    // tab can reach back through window.opener and navigate
                    // this one.
                    rel: 'noreferrer noopener',
                  })}
              className="group flex min-w-0 items-center gap-3 rounded-xl px-3 py-2 transition duration-200 hover:bg-white/[0.06]"
            >
              <Icon className="h-4 w-4 shrink-0 text-cream-400 transition group-hover:text-gold-400" />
              <span className="min-w-[68px] text-[0.78125rem] text-cream-200 group-hover:text-cream-50">
                {label}
              </span>
              <span className="min-w-0 truncate text-[0.75rem] text-cream-600 group-hover:text-cream-400">
                {handle}
              </span>
            </a>
          ))}
        </nav>
      </div>

      <p className="mt-10 text-center text-[0.6875rem] leading-relaxed text-cream-600/80">
        Mehfil plays playlists you already have. It is not connected to, or endorsed by,
        any music service.
      </p>

      {/* Branded sign-off — the "Crafted with ❤️ in India" wordmark that closes
          the home feed, matching the app's home footer. */}
      <div className="mt-10 flex flex-col items-center">
        <div className="hairline mb-5 h-px w-full max-w-[220px]" />
        <p
          className="select-none text-[2.125rem] font-black leading-none tracking-tight text-cream-50/[0.14]"
          style={{ fontFamily: 'var(--font-display), serif' }}
        >
          महफ़िल
        </p>
        <p className="mt-2.5 flex items-center gap-1 text-[0.78125rem] font-semibold text-cream-200/60">
          Crafted with <span className="text-[#E53935]">♥</span> in India
        </p>
        <p className="mt-1 text-[0.6875rem] text-cream-400/55">Your everyday music companion</p>
        <p className="mt-2.5 text-[0.65625rem] tracking-wide text-cream-400/45">
          © {new Date().getFullYear()} महफ़िल
        </p>
      </div>
    </footer>
  );
}
