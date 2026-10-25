import type { Metadata } from 'next';
import UpdatesAdmin from '@/components/UpdatesAdmin';

/**
 * The app-updates admin page.
 *
 * Not in the sitemap, not in the navigation, and `noindex, nofollow` — it is a
 * back office, not a page of the site. What actually keeps it private is the
 * Firestore rules (only `admin/{uid}` may write `config/updates`); this page
 * just declines to draw the form for anyone else.
 */
export const metadata: Metadata = {
  title: 'Updates',
  robots: { index: false, follow: false, nocache: true },
};

export default function Page() {
  return <UpdatesAdmin />;
}
