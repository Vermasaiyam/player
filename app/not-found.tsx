import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Not found', robots: { index: false } };

/**
 * A branded 404 for unknown paths — the default Next fallback is unstyled and
 * reads as the site being broken rather than a wrong URL. Server component, so
 * it needs no client JS; the only way out is a plain link home.
 */
export default function NotFound() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-6 bg-ink-900 px-6 text-center">
      <div className="max-w-sm">
        <p className="font-display text-5xl font-black text-gold-400">404</p>
        <h1 className="mt-4 font-display text-2xl text-cream-50">This page isn&apos;t here</h1>
        <p className="mt-3 text-[0.9375rem] leading-relaxed text-cream-400">
          The link may be old or mistyped. The music is still where you left it.
        </p>
      </div>
      <Link
        href="/"
        className="rounded-full bg-gold-400 px-6 py-2.5 text-[0.875rem] font-semibold text-ink-900 transition hover:brightness-105 active:scale-[0.98]"
      >
        Back to Mehfil
      </Link>
    </main>
  );
}
