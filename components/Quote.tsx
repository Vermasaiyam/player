'use client';

import { useEffect, useState } from 'react';
import { QUOTES, nextQuote } from '@/lib/quotes';
import { Shuffle } from '@/components/icons';
import { labelled } from '@/lib/labelled';

/** How long a line stays before the next one comes. Long enough to read twice. */
const DWELL_MS = 9000;

/**
 * A line about listening, changing on its own, and a button for another one.
 *
 * Client-only for the same reason as the greeting: the first quote is picked at
 * random, and a server that picked a different one would be replaced a frame
 * later with a hydration warning. Nothing here is content anyone searches for.
 */
export default function Quote() {
  const [at, setAt] = useState<number | null>(null);
  const [held, setHeld] = useState(false);

  useEffect(() => setAt(Math.floor(Math.random() * QUOTES.length)), []);

  /**
   * It changes by itself, but never under someone who is reading it: pointing
   * at it, or tabbing to the button, holds the current line. A quote that
   * vanishes mid-sentence is the whole reason auto-rotating text is usually a
   * bad idea, and it is the one thing that makes it fine.
   */
  useEffect(() => {
    if (at === null || held) return;
    const id = window.setInterval(() => setAt((n) => nextQuote(n ?? 0)), DWELL_MS);
    return () => window.clearInterval(id);
  }, [at, held]);

  if (at === null) return null;
  const quote = QUOTES[at];

  return (
    <figure
      className="mx-auto mt-7 max-w-md"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocusCapture={() => setHeld(true)}
      onBlurCapture={() => setHeld(false)}
    >
      {/*
        A fixed minimum height, because the lines are not the same length and a
        block that resizes every nine seconds shifts the whole page under
        whatever is being read below it.

        `key` is what replays the animation: React replaces the node, so the
        entry keyframes run again from the start. Cross-fading two absolutely
        positioned copies looked no better and needed a height to be right.
      */}
      <blockquote key={at} className="animate-quote-in flex min-h-[5.25rem] flex-col justify-center">
        <p
          // Devanagari without this is read out by an English voice, and gets
          // English line-breaking rules applied to it.
          lang={quote.hi ? 'hi' : 'en'}
          className={`text-balance font-display text-[0.9375rem] leading-relaxed text-cream-200 sm:text-[1rem] ${
            quote.hi ? 'leading-loose' : ''
          }`}
        >
          {quote.text}
        </p>
        {quote.who && (
          <figcaption className="mt-1.5 text-[0.75rem] text-cream-600">— {quote.who}</figcaption>
        )}
      </blockquote>

      <div className="mt-1 flex justify-center">
        <button
          type="button"
          onClick={() => setAt((n) => nextQuote(n ?? 0))}
          {...labelled('Show another quote')}
          className="icon-btn h-8 w-8 text-cream-600 transition hover:text-cream-300"
        >
          <Shuffle className="text-[0.8125rem]" />
        </button>
      </div>
    </figure>
  );
}
