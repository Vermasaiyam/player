import type { Metadata } from 'next';
import NotifyAdmin from '@/components/NotifyAdmin';

/**
 * The broadcast-notification page.
 *
 * Not in the sitemap, not in the navigation, and `noindex, nofollow` — it is a
 * back office, not a page of the site. What keeps it private is the server:
 * `/api/push/send` checks the caller's ID token against `admin/{uid}` before
 * it will send anything. This page just declines to draw the form.
 */
export const metadata: Metadata = {
  title: 'Notifications',
  robots: { index: false, follow: false, nocache: true },
};

export default function Page() {
  return <NotifyAdmin />;
}
