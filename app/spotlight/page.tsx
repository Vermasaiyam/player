import type { Metadata } from 'next';
import Reels from '@/components/Reels';

/**
 * THE SPOTLIGHT FEED — the website twin of the app's fourth tab.
 *
 * NOINDEX on purpose. The content here is promotional and changes whenever
 * the admin saves `config/ads`; an ad feed in Google's index is a page that
 * ranks for nothing and dilutes the pages that do. The URL is fixed even
 * though its NAME is configurable, so a link printed anywhere keeps working
 * when the merchant renames the feed.
 */
export const metadata: Metadata = {
  title: 'Spotlight',
  robots: { index: false, follow: false },
};

export default function SpotlightPage() {
  return <Reels />;
}
