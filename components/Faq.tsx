import { FAQS } from '@/lib/faq';

/**
 * The visible half of the FAQPage structured data — same array, so the two can
 * never disagree.
 *
 * Native `<details>` rather than a JS accordion: it is keyboard-accessible and
 * screen-reader-correct for free, it needs no state, and crucially the answer
 * text is in the DOM whether or not it is expanded, so crawlers read all of it.
 *
 * A server component (no 'use client') — this is static text, so none of it
 * needs to reach the browser as JavaScript.
 */
export default function Faq() {
  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="relative z-10 mx-auto w-full max-w-3xl px-6 pb-16"
    >
      <p className="text-center text-[0.625rem] font-medium uppercase tracking-[0.4em] text-gold-400/70">
        Questions
      </p>
      <h2
        id="faq-heading"
        className="mt-4 text-center text-[1.625rem] leading-tight text-cream-50 sm:text-[1.875rem]"
        style={{ fontFamily: 'var(--font-display), serif' }}
      >
        Everything worth asking first
      </h2>

      <FaqList className="mt-8" />
    </section>
  );
}

/**
 * Just the questions, no section heading — shared with `/faq`, which supplies
 * its own. One copy of the markup, so the two can never look different.
 */
export function FaqList({ className = '' }: { className?: string }) {
  return (
    <div className={`flex flex-col gap-2.5 ${className}`}>
        {FAQS.map(({ q, a }) => (
          <div key={q} className="card-3d">
            <details className="glass group rounded-2xl px-5 py-4 sm:px-6">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[0.90625rem] font-medium text-cream-100 transition hover:text-cream-50">
              <h3 className="inline text-[0.90625rem] font-medium">{q}</h3>
              {/* A single rotating glyph, so open/closed needs no second icon. */}
              <svg
                viewBox="0 0 24 24"
                aria-hidden
                className="h-4 w-4 shrink-0 text-cream-500 transition-transform duration-300 group-open:rotate-45"
                fill="none"
                stroke="currentColor"
              >
                <path d="M12 5v14M5 12h14" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </summary>
              <p className="mt-3 text-[0.84375rem] leading-relaxed text-cream-200/75">{a}</p>
            </details>
          </div>
        ))}
    </div>
  );
}
