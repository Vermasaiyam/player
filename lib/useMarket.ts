'use client';

import { useEffect, useState } from 'react';
import { chartLanguage, market, type Market } from '@/lib/market';

/**
 * THE MARKET, SAFE TO RENDER ON A SERVER.
 *
 * `market()` reads `getTimezoneOffset()` and `navigator.language`, and the
 * server has neither: on Vercel the clock is UTC and there is no navigator, so
 * every page was built with `'global'` and then hydrated by a browser in India
 * that said `'in'`. The shelves that lead with it — "Artists for you", "Daily
 * Mixes", "Made for you", "Recommended playlists" — therefore came back with
 * different NAMES in them than the server had written.
 *
 * React does not patch that up. A text mismatch (#425) fails the hydration
 * (#418) and the whole root is thrown away and re-rendered on the client
 * (#423), which is what was happening on every visit to the live site.
 *
 * So the first render is the same everywhere: `'in'`, which is what this file
 * has always fallen back to when it knows nothing, and what most of Mehfil's
 * listeners are. The real market arrives in an effect, a frame later, and from
 * then on nothing here is guessing. A listener outside India sees the Indian
 * shelf for that one frame — the same swap the greeting and the quote already
 * make, and cheaper than the page rebuilding itself from scratch.
 */
export function useMarket(): Market {
  const [m, setM] = useState<Market>('in');
  useEffect(() => setM(market()), []);
  return m;
}

/**
 * THE CHART'S LANGUAGE, on the same terms — `null` until the browser has said.
 *
 * Unlike the market there is no safe first guess here: rendering the Hindi
 * chart and then swapping it for the Tamil one is two requests and a visible
 * change of songs. `null` means "not decided yet", and the shelf that reads it
 * waits one frame rather than fetching the wrong chart.
 */
export function useChartLanguage(): string | null {
  const [lang, setLang] = useState<string | null>(null);
  useEffect(() => setLang(chartLanguage()), []);
  return lang;
}
