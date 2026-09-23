/**
 * WHERE THE LISTENER IS, WITHOUT ASKING THEM ANYTHING.
 *
 * Mehfil's seed lists are India-first, because that is where it was written and
 * where most of its listeners are. Opened in Ohio that is simply wrong: the
 * first thing a new listener saw was a Bollywood picker, and "Popular right
 * now" was Arijit Singh. This decides, from what the browser or the phone
 * already knows, which of two shelves to lead with.
 *
 * NO LOCATION PERMISSION, and nothing sent anywhere. The signals are the clock
 * and the language the device is set to — both already in memory, both free,
 * both available before the first frame. (Firebase Analytics does work out a
 * country from the IP, but it keeps that on the server for its own reports and
 * never hands it to the client, so it is no use here.)
 *
 * TWO MARKETS ONLY, on purpose. The question this answers is "lead with Indian
 * music or with global?" — not "which of 190 countries is this". A third would
 * need its own curated seed lists to mean anything; the shape below takes one
 * whenever there is something real to put in it.
 *
 * Mirrors the app's lib/services/market.dart — keep the two rules identical, or
 * the same person gets a different home on their phone and their laptop.
 */

export type Market = 'in' | 'global';

/**
 * UTC offsets, in minutes, of the places where Indian music is the local music:
 * the Gulf (+4), Pakistan (+5), India and Sri Lanka (+5:30), Nepal (+5:45),
 * Bangladesh (+6). A range rather than a list of countries, because the clock
 * is all we have and it is enough to separate this band from the Americas,
 * Europe, Africa and East Asia.
 */
const SOUTH_ASIA_MIN = 240;
const SOUTH_ASIA_MAX = 360;

/**
 * THE CATALOGUE'S OWN LANGUAGES, by the language code a device asks in.
 *
 * Sixteen Indian languages, and that is the whole of it — checked one by one
 * against the live chart endpoint. There is no Spanish chart, no Korean, no
 * Japanese, French, Arabic or Portuguese: the source carries English and India,
 * so everywhere else gets English rather than an empty shelf or a pretence.
 *
 * `en` is deliberately absent. An English phone in Chennai is still in India —
 * most phones and browsers there report en-US or en-GB — so English is only
 * ever the market default, never something a language code can ask for.
 *
 * The NAMES are fixed because they are the catalogue's own spelling; nothing
 * about what plays is. Every chart is fetched live, and a language that stops
 * answering simply falls back to the market default.
 */
const CHART_LANGUAGE: Record<string, string> = {
  hi: 'hindi',
  pa: 'punjabi',
  ta: 'tamil',
  te: 'telugu',
  mr: 'marathi',
  gu: 'gujarati',
  bn: 'bengali',
  kn: 'kannada',
  ml: 'malayalam',
  ur: 'urdu',
  or: 'odia',
  ory: 'odia',
  as: 'assamese',
  bho: 'bhojpuri',
  raj: 'rajasthani',
  bgc: 'haryanvi',
};

/**
 * Languages that settle the MARKET whatever the clock says — see `marketFor`.
 * Every language with a chart, plus the South Asian ones the catalogue does not
 * carry (Nepali, Sinhala, Sindhi, Konkani, Maithili): somebody reading those
 * still belongs on the Indian shelves, they just get the Hindi chart.
 */
const SOUTH_ASIAN_LANGUAGES = new Set([...Object.keys(CHART_LANGUAGE), 'ne', 'si', 'sd', 'kok', 'mai']);

/** Regions, for the tie-break when there is no clock to read. */
const SOUTH_ASIAN_REGIONS = new Set([
  'IN', 'PK', 'BD', 'LK', 'NP', 'BT', 'MV', 'AE', 'SA', 'QA', 'KW', 'OM', 'BH', 'MU', 'FJ',
]);

/**
 * The market for a listener whose device is set to `locale` and whose clock is
 * `offsetMinutes` ahead of UTC (both may be unknown).
 *
 * THE ORDER OF THE THREE TESTS IS THE WHOLE DESIGN:
 *
 * 1. An Indian LANGUAGE settles it anywhere on earth. Somebody whose phone is
 *    in Hindi wants Hindi music in Ohio too.
 * 2. Otherwise the CLOCK, because it is the only signal that says where the
 *    person actually is. The language region cannot be trusted for this: plenty
 *    of phones and most browsers in India report en-US or en-GB, and taking
 *    that literally would have moved the entire home audience off Bollywood.
 * 3. Only with no clock at all does the locale's region get a say.
 *
 * Unknown everything → 'in', which is what Mehfil has always done.
 */
export function marketFor(offsetMinutes: number | null, locale: string | null): Market {
  const tag = (locale ?? '').replace(/_/g, '-');
  const language = tag.split('-')[0]?.toLowerCase() ?? '';
  if (SOUTH_ASIAN_LANGUAGES.has(language)) return 'in';

  if (offsetMinutes != null && Number.isFinite(offsetMinutes)) {
    return offsetMinutes >= SOUTH_ASIA_MIN && offsetMinutes <= SOUTH_ASIA_MAX ? 'in' : 'global';
  }

  // A region subtag is two letters ('en-US'); a four-letter one is a script
  // ('sr-Latn'), which says nothing about where anybody is.
  const region = tag.split('-').find((part) => /^[A-Za-z]{2}$/.test(part) && part === part.toUpperCase());
  if (region) return SOUTH_ASIAN_REGIONS.has(region) ? 'in' : 'global';

  return 'in';
}

let cached: Market | null = null;

/**
 * This browser's market, worked out once. Called during render, so it must
 * never throw: a browser that refuses either reading lands on 'in'.
 */
export function market(): Market {
  if (cached) return cached;
  try {
    // getTimezoneOffset counts the other way round — minutes to ADD to local
    // time to reach UTC — so India is -330 there and +330 here.
    const offset = -new Date().getTimezoneOffset();
    const locale = typeof navigator !== 'undefined' ? navigator.language : null;
    cached = marketFor(offset, locale);
  } catch {
    cached = 'in';
  }
  return cached;
}

/**
 * WHICH CHART TO SHOW SOMEBODY WHO HAS TOLD US NOTHING YET.
 *
 * The device's own language first: a phone set to Tamil gets the Tamil chart,
 * in Chennai or in Toronto, because that is a person telling us what they
 * listen to in the only way they have. Otherwise the market decides — Hindi
 * across South Asia, English everywhere else.
 *
 * ONE language, not a blend: a chart mixed out of five languages is nobody's
 * chart. And only until they have listened to something — after that the rows
 * are built from what they actually played.
 */
export function chartLanguageFor(locale: string | null, m: Market): string {
  const tag = (locale ?? '').replace(/_/g, '-');
  const own = CHART_LANGUAGE[(tag.split('-')[0] ?? '').toLowerCase()];
  if (own) return own;
  return m === 'global' ? 'english' : 'hindi';
}

/** This browser's chart language. Never throws; falls back to the market's. */
export function chartLanguage(): string {
  try {
    return chartLanguageFor(typeof navigator !== 'undefined' ? navigator.language : null, market());
  } catch {
    return market() === 'global' ? 'english' : 'hindi';
  }
}
