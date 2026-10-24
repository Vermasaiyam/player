import type { Metadata } from 'next';
import AdsAdmin from '@/components/AdsAdmin';

/**
 * The ads admin page.
 *
 * Not in the sitemap, not in the navigation, and `noindex, nofollow` — it is a
 * back office, not a page of the site. What actually keeps it private is the
 * Firestore rules (only `admin/{uid}` may write `config/ads`); this page just
 * declines to draw the form for anyone else.
 */
export const metadata: Metadata = {
  title: 'Ads',
  robots: { index: false, follow: false, nocache: true },
};

export default function Page() {
  return <AdsAdmin />;
}
