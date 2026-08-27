import { FAQS } from '@/lib/faq';
import { absolute } from '@/lib/site';

/**
 * The FAQPage half of the structured data.
 *
 * WHY THIS IS A COMPONENT AND NOT PART OF THE LAYOUT'S GRAPH: Google requires
 * every answer in FAQPage markup to be visible on the page a person lands on.
 * In the root layout this rendered on every route, so the moment `/how-it-works`
 * and `/download` existed, three pages were describing ten answers that were
 * not on them — which gets the block ignored at best. Now it is rendered only
 * by the two pages that actually show the FAQ: the homepage and `/faq`.
 *
 * The `@id` is deliberately the same on both, because it is the same set of
 * answers, not two competing ones.
 */
const faqSchema = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  '@id': absolute('/#faq'),
  mainEntity: FAQS.map(({ q, a }) => ({
    '@type': 'Question',
    name: q,
    acceptedAnswer: { '@type': 'Answer', text: a },
  })),
};

export default function FaqSchema() {
  return (
    <script
      type="application/ld+json"
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(faqSchema).replace(/</g, '\\u003c'),
      }}
    />
  );
}
