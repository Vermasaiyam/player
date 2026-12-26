import type { ReactNode } from 'react';
import { SITE_NAME } from '@/lib/site';

/**
 * Shared frame for `/song/[slug]` and `/artist/[slug]` — same visual tokens as
 * `components/PageShell.tsx` (card-3d, glass, hairline, pill, the cream- and
 * gold- color scales), but NOT that component: its footer cross-links the
 * small fixed `CONTENT_PAGES`
 * set, which these 70 generated pages are not part of. A private folder
 * (`_catalog`) so Next does not treat this as a route.
 *
 * A server component, like PageShell — no 'use client', nothing here touches
 * the player store.
 */
export default function CatalogShell({
  eyebrow,
  heading,
  lede,
  schema,
  children,
}: {
  eyebrow: string;
  heading: string;
  lede: string;
  /** A JSON-LD object (or `@graph` of several) rendered as-is. */
  schema: object;
  children: ReactNode;
}) {
  return (
    <div className="relative min-h-[100dvh]">
      <script
        type="application/ld+json"
        // eslint-disable-next-line react/no-danger
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }}
      />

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

        <div className="mt-10 flex flex-col gap-10">{children}</div>
      </main>

      <footer className="mx-auto w-full max-w-3xl px-6 pb-14 pt-10">
        <div className="hairline h-px w-full" />
        <p className="mt-8 text-center text-[0.6875rem] leading-relaxed text-cream-600/80">
          {SITE_NAME} plays playlists you already have. It is not connected to, or endorsed
          by, any music service.
        </p>
      </footer>
    </div>
  );
}
