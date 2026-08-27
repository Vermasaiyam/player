import { FaqList } from '@/components/Faq';
import FaqSchema from '@/components/FaqSchema';
import PageShell, { Section } from '@/components/PageShell';
import { pageMeta } from '@/lib/pages';

const SLUG = '/faq';

export const metadata = pageMeta(SLUG);

/**
 * The same ten answers as the homepage, from the same array — and the only
 * other page allowed to carry the FAQPage markup, because it is the only other
 * page that shows them.
 */
export default function Page() {
  return (
    <PageShell
      slug={SLUG}
      eyebrow="Questions"
      heading="Everything worth asking first"
      lede="Including the answers that are not flattering. Someone finding out about a limitation after ten minutes of trying is worse than reading it here."
    >
      <FaqSchema />

      <Section title="Ten questions" id="questions">
        <FaqList />
      </Section>

      <Section title="Something not here?" id="ask">
        <p>
          Write to{' '}
          <a
            href="mailto:vermasaiyam9@gmail.com"
            className="text-cream-300 underline decoration-white/20 underline-offset-4 hover:text-cream-100"
          >
            vermasaiyam9@gmail.com
          </a>
          , or open an issue on{' '}
          <a
            href="https://github.com/Vermasaiyam/player/issues"
            target="_blank"
            rel="noreferrer noopener"
            className="text-cream-300 underline decoration-white/20 underline-offset-4 hover:text-cream-100"
          >
            GitHub
          </a>
          . If a playlist link will not open, sending the link itself is the single most
          useful thing — most of these answers exist because someone did.
        </p>
      </Section>
    </PageShell>
  );
}
