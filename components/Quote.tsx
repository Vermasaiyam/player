'use client';

import { useEffect, useState } from 'react';
import { QUOTES, nextQuote } from '@/lib/quotes';
import { Shuffle } from '@/components/icons';

/**
 * A line about listening, and a button for another one.
 *
 * Client-only for the same reason as the greeting: the first quote is picked at
 * random, and a server that picked a different one would be replaced a frame
 * later with a hydration warning. Nothing here is content anyone searches for.
 */
export default function Quote() {
  const [at, setAt] = useState<number | null>(null);

  useEffect(() => setAt(Math.floor(Math.random() * QUOTES.length)), []);

  if (at === null) return null;
  const quote = QUOTES[at];

  return (
    <figure className="animate-fade-up mt-7 flex items-start gap-3">
      <blockquote className="min-w-0 flex-1">
        <p
          // Devanagari without this is read out by an English voice, and gets
          // English line-breaking rules applied to it.
          lang={quote.hi ? 'hi' : 'en'}
          className={`font-display text-[15px] leading-relaxed text-cream-200 sm:text-[16px] ${
            quote.hi ? 'leading-loose' : ''
          }`}
        >
          {quote.text}
        </p>
        {quote.who && (
          <figcaption className="mt-1.5 text-[12px] text-cream-600">— {quote.who}</figcaption>
        )}
      </blockquote>

      <button
        type="button"
        onClick={() => setAt((n) => nextQuote(n ?? 0))}
        aria-label="Show another quote"
        className="icon-btn mt-0.5 h-8 w-8 shrink-0 text-cream-500"
      >
        <Shuffle className="text-[14px]" />
      </button>
    </figure>
  );
}
