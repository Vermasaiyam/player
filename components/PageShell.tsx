import type { ReactNode } from 'react';
import { CONTENT_PAGES, findPage } from '@/lib/pages';
import { SITE_NAME, absolute } from '@/lib/site';

/**
 * The frame every static content page sits in.
 *
 * A SERVER COMPONENT, and everything it renders is one too — no 'use client'
 * anywhere in this file or the pages that use it. These pages exist to be
 * crawled and read, so they ship as HTML and add nothing to the JavaScript
 * bundle. That is also why the player's own chrome (TopBar, Backdrop, Footer)
 * is not reused here: all three are client components that read the store, and
 * pulling them in would drag the whole player onto a page that never plays
 * anything.
 *
 * The link back to `/` is a plain anchor rather than a router push for the same
 * reason, and because a crawler follows an href.
 */

export default function PageShell({
  slug,
  eyebrow,
  heading,
  lede,
  children,
}: {
  slug: string;
  eyebrow: string;
  heading: string;
  lede: string;
  children: ReactNode;
}) {
  const page = findPage(slug);
  if (!page) throw new Error(`No content page registered for ${slug}`);

  const others = CONTENT_PAGES.filter((p) => p.slug !== slug);

  /**
   * Breadcrumbs, so the search result reads "mehfil › How it works" instead of
   * a bare URL — and so Google understands these four as pages of one site
   * rather than four unrelated documents.
   */
  const breadcrumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: SITE_NAME, item: absolute('/') },
      { '@type': 'ListItem', position: 2, name: page.nav, item: absolute(page.slug) },
    ],
  };

  return (
    <div className="relative min-h-[100dvh]">
      <script
        type="application/ld+json"
        // eslint-disable-next-line react/no-danger
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(breadcrumbs).replace(/</g, '\\u003c'),
        }}
      />

      {/* A single quiet wash instead of the player's parallax backdrop: the
          same room of light, none of the JavaScript. */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'radial-gradient(120% 80% at 50% -10%, rgba(212,175,97,0.10), transparent 60%), radial-gradient(90% 60% at 50% 110%, rgba(184,124,58,0.09), transparent 65%)',
        }}
      />

      <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 px-6 pt-7">
        <a
          href="/"
          className="font-display text-[1.375rem] leading-none text-cream-50 transition hover:text-white"
        >
          {SITE_NAME}
        </a>
        <a href="/" className="pill !py-1.5 !text-[0.75rem]">
          Open the player
        </a>
      </header>

      <main className="mx-auto w-full max-w-3xl px-6 pb-4 pt-12 sm:pt-16">
        <p className="text-[0.625rem] font-medium uppercase tracking-[0.4em] text-gold-400/70">
          {eyebrow}
        </p>
        <h1 className="mt-4 text-balance font-display text-[2rem] leading-[1.12] text-cream-50 sm:text-[2.625rem]">
          {heading}
        </h1>
        <p className="mt-5 max-w-[38rem] text-[0.9375rem] leading-relaxed text-cream-200/80">
          {lede}
        </p>

        <div className="mt-12 flex flex-col gap-12">{children}</div>

        {/* One way in, at the end of the reading. */}
        <div className="card-3d mt-14">
          <div className="glass-strong rounded-2xl p-6 text-center sm:p-8">
            <p className="font-display text-[1.375rem] leading-snug text-cream-50">
              Paste a playlist and press play
            </p>
            <p className="mx-auto mt-2 max-w-sm text-[0.8125rem] leading-relaxed text-cream-400">
              Nothing to sign up for, nothing to pay, nothing to install.
            </p>
            <a
              href="/"
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-cream-50 px-6 py-3 text-[0.8125rem] font-semibold text-ink-900 transition hover:bg-white active:scale-[0.98]"
            >
              Open {SITE_NAME}
            </a>
          </div>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-3xl px-6 pb-14 pt-10">
        <div className="hairline h-px w-full" />
        <nav aria-label="More about Mehfil" className="mt-6 flex flex-wrap justify-center gap-2">
          {others.map((p) => (
            <a key={p.slug} href={p.slug} className="pill !py-1.5 !text-[0.75rem]">
              {p.nav}
            </a>
          ))}
        </nav>
        <p className="mt-8 text-center text-[0.6875rem] leading-relaxed text-cream-600/80">
          {SITE_NAME} plays playlists you already have. It is not connected to, or endorsed
          by, YouTube or Spotify.{' '}
          <a
            href="https://github.com/Vermasaiyam/player"
            target="_blank"
            rel="noreferrer noopener"
            className="text-cream-400 underline decoration-white/20 underline-offset-4 hover:text-cream-200"
          >
            Source
          </a>
          {' · MIT'}
        </p>
      </footer>
    </div>
  );
}

/** A titled block of prose. `id` so the section can be linked to directly. */
export function Section({
  title,
  id,
  children,
}: {
  title: string;
  id?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-h` : undefined}>
      <h2
        id={id ? `${id}-h` : undefined}
        className="text-balance font-display text-[1.5rem] leading-snug text-cream-50 sm:text-[1.75rem]"
      >
        {title}
      </h2>
      <div className="mt-4 flex flex-col gap-4 text-[0.875rem] leading-relaxed text-cream-200/75">
        {children}
      </div>
    </section>
  );
}

/**
 * Numbered steps. Numbers are used ONLY here, where the order is real — you
 * cannot paste a link you have not copied.
 */
export function Steps({ items }: { items: { title: string; body: string }[] }) {
  return (
    <ol className="flex flex-col gap-4">
      {items.map(({ title, body }, i) => (
        <li key={title} className="flex gap-4">
          <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-[0.75rem] font-semibold text-gold-400/90">
            {i + 1}
          </span>
          <div>
            <p className="text-[0.875rem] font-medium text-cream-50">{title}</p>
            <p className="mt-1 text-[0.8125rem] leading-relaxed text-cream-200/75">{body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** A grid of short claims. Unnumbered — these are a set, not a sequence. */
export function Points({ items }: { items: { title: string; body: string }[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4">
      {items.map(({ title, body }) => (
        <li key={title} className="card-3d">
          <div className="glass h-full rounded-2xl p-5">
            <p className="text-[0.8125rem] font-medium text-cream-50">{title}</p>
            <p className="mt-1.5 text-[0.78125rem] leading-relaxed text-cream-200/75">{body}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Works / does not work, as a real two-column table.
 *
 * A table rather than prose because this is the section people scan for one
 * specific answer, and because it is the honest way to put the limitations at
 * the same weight as the capabilities instead of burying them in a paragraph.
 */
export function Supports({ rows }: { rows: { what: string; yes: boolean; note: string }[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[26rem] border-collapse text-left text-[0.8125rem]">
        <thead>
          <tr className="text-[0.625rem] uppercase tracking-[0.25em] text-cream-600">
            <th scope="col" className="py-2 pr-4 font-medium">
              What
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Plays
            </th>
            <th scope="col" className="py-2 font-medium">
              Detail
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ what, yes, note }) => (
            <tr key={what} className="border-t border-white/[0.06] align-top">
              <td className="py-3 pr-4 text-cream-100">{what}</td>
              <td className="py-3 pr-4 whitespace-nowrap">
                <span className={yes ? 'text-emerald-300/90' : 'text-cream-600'}>
                  {yes ? 'Yes' : 'No'}
                </span>
              </td>
              <td className="py-3 text-cream-200/70">{note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
