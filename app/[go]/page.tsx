import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { OPENABLE, PAGE_LINKS } from '@/lib/pageLinks';

/**
 * The links that name a screen rather than a page — /recap, /insights,
 * /library … — land on the player and open that screen. Screens the website
 * does not have (settings, widgets …) show home, so a link from a
 * notification never dead-ends. Real pages (/spotlight, /faq …) have their own
 * folders and win over this route.
 */
const SLUGS = PAGE_LINKS.map((l) => l.path.slice(1)).filter(Boolean);

export const dynamicParams = false;
export const metadata: Metadata = { robots: { index: false, follow: false } };

export function generateStaticParams() {
  return SLUGS.map((go) => ({ go }));
}

export default async function Go({ params }: { params: Promise<{ go: string }> }) {
  const { go } = await params;
  if (!SLUGS.includes(go)) notFound();
  redirect((OPENABLE as readonly string[]).includes(go) ? `/?open=${go}` : '/');
}
