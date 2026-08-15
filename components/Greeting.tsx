'use client';

import { useEffect, useState } from 'react';
import { greetingFor, type Greeting as GreetingText } from '@/lib/greeting';

/**
 * "Good evening" and a line under it, from the visitor's own clock.
 *
 * Rendered only after mount, on purpose. The server has no idea what time it is
 * where you are, so anything it guessed would be replaced a moment later — and
 * React would rightly complain that the two do not match. Nothing here is
 * content a search engine needs, so appearing a frame late costs nothing.
 *
 * It re-reads the clock every minute: leaving the page open through midnight,
 * or across the turn of an evening, should not leave yesterday's greeting up.
 */
export default function Greeting() {
  const [text, setText] = useState<GreetingText | null>(null);

  useEffect(() => {
    // The rotating line changes with the hour rather than at random, so a line
    // does not jump around while you are reading it.
    const read = () => setText(greetingFor(new Date(), new Date().getHours()));
    read();
    const id = window.setInterval(read, 60_000);
    return () => window.clearInterval(id);
  }, []);

  if (!text) return null;

  return (
    <div className="animate-fade-up">
      <p className="font-display text-[1.1875rem] leading-tight text-cream-100 sm:text-[1.375rem]">
        {text.hello}
      </p>
      <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-cream-400">{text.line}</p>
    </div>
  );
}
