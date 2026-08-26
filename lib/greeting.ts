/**
 * What the room says when you walk in.
 *
 * Three parts, in order of how much they matter: a festival if there is one
 * today, otherwise the time of day, and under it a line that changes so the
 * page never feels like a screenshot of itself.
 *
 * Everything here reads the visitor's OWN clock and calendar. No timezone
 * guessing, no location, nothing sent anywhere.
 */

export type Greeting = { hello: string; line: string };

/**
 * Festivals, by date.
 *
 * The lunar ones move every year, so they are listed year by year rather than
 * computed — a wrong Diwali is worse than no Diwali. Fixed-date entries use a
 * `*` year and apply every year. Dates are local, written as MM-DD.
 *
 * NEEDS EXTENDING each year: entries for a year that has passed simply stop
 * matching, and the greeting quietly falls back to the time of day.
 */
const FESTIVALS: { year: string; date: string; hello: string; line: string }[] = [
  // Every year. These fall on the same date whatever the year, so they need no
  // maintenance and will still be right long after the dated ones below expire.
  { year: '*', date: '01-01', hello: 'Happy New Year', line: 'A new year, and a fresh playlist to go with it.' },
  { year: '*', date: '01-26', hello: 'Happy Republic Day', line: 'A good day for something with a bit of pride in it.' },
  { year: '*', date: '02-14', hello: 'Happy Valentine’s Day', line: 'Every love song ever written is waiting. Pick one.' },
  { year: '*', date: '02-21', hello: 'Happy Mother Language Day', line: 'Play something in the language you dream in.' },
  { year: '*', date: '04-14', hello: 'Happy Ambedkar Jayanti', line: 'A day for the songs that ask for something better.' },
  { year: '*', date: '05-01', hello: 'Happy Labour Day', line: 'A day off, and a playlist that knows it.' },
  { year: '*', date: '06-21', hello: 'Happy World Music Day', line: 'It is literally the point of today. Put something on.' },
  { year: '*', date: '08-15', hello: 'Happy Independence Day', line: 'Turn something patriotic up a little louder today.' },
  { year: '*', date: '09-05', hello: 'Happy Teachers’ Day', line: 'Play the song someone taught you to love.' },
  { year: '*', date: '10-02', hello: 'Happy Gandhi Jayanti', line: 'Something gentle today. A bhajan, perhaps.' },
  { year: '*', date: '10-31', hello: 'Happy Halloween', line: 'The spooky playlist has been waiting all year for this.' },
  { year: '*', date: '11-14', hello: 'Happy Children’s Day', line: 'Play the songs you loved when you were small.' },
  { year: '*', date: '12-25', hello: 'Merry Christmas', line: 'Carols, or absolutely anything but carols. Both are traditional.' },
  { year: '*', date: '12-31', hello: 'Happy New Year’s Eve', line: 'One last playlist before the year turns.' },

  // 2026
  { year: '2026', date: '01-14', hello: 'Happy Makar Sankranti', line: 'Kites up, music louder.' },
  { year: '2026', date: '03-03', hello: 'Happy Holi', line: 'Colours everywhere. This is the one day the volume knob has no top.' },
  { year: '2026', date: '03-20', hello: 'Eid Mubarak', line: 'Sweetness, family, and something beautiful playing underneath.' },
  { year: '2026', date: '09-04', hello: 'Happy Janmashtami', line: 'A flute somewhere in the mix would not go amiss.' },
  { year: '2026', date: '09-14', hello: 'Happy Ganesh Chaturthi', line: 'Bappa is here. So are the dhols.' },
  { year: '2026', date: '10-20', hello: 'Happy Dussehra', line: 'Good over evil, with a soundtrack.' },
  { year: '2026', date: '11-08', hello: 'Happy Diwali', line: 'Lamps lit, house full, playlist on. Mehfil is the word for exactly this.' },

  // 2027
  { year: '2027', date: '01-14', hello: 'Happy Makar Sankranti', line: 'Kites up, music louder.' },
  { year: '2027', date: '03-22', hello: 'Happy Holi', line: 'Colours everywhere. This is the one day the volume knob has no top.' },
  { year: '2027', date: '03-10', hello: 'Eid Mubarak', line: 'Sweetness, family, and something beautiful playing underneath.' },
  { year: '2027', date: '09-03', hello: 'Happy Ganesh Chaturthi', line: 'Bappa is here. So are the dhols.' },
  { year: '2027', date: '10-09', hello: 'Happy Dussehra', line: 'Good over evil, with a soundtrack.' },
  { year: '2027', date: '10-28', hello: 'Happy Diwali', line: 'Lamps lit, house full, playlist on. Mehfil is the word for exactly this.' },
];

/** The ordinary days, by hour. */
const TIMES: { until: number; hello: string; lines: string[] }[] = [
  {
    until: 5,
    hello: 'Still up',
    lines: [
      'The quiet hours. Headphones, probably.',
      'Nobody else is awake. The good playlists know it.',
      'Late is when the sad ones sound best.',
    ],
  },
  {
    until: 12,
    hello: 'Good morning',
    lines: [
      'Start the day with something you already love.',
      'Coffee first, then the playlist. Or both at once.',
      'A gentle one to begin with?',
    ],
  },
  {
    until: 17,
    hello: 'Good afternoon',
    lines: [
      'Something to get you through the middle of the day.',
      'Put the phone down. This one screen is enough.',
      'Work sounds better with the right playlist behind it.',
    ],
  },
  {
    until: 21,
    hello: 'Good evening',
    lines: [
      'The day is done. Pick something you actually want to hear.',
      'Evenings were made for long playlists.',
      'Wind it down, one song at a time.',
    ],
  },
  {
    until: 24,
    hello: 'Good night',
    lines: [
      'One more song. It is always one more song.',
      'Something soft to end on.',
      'The last playlist of the day is the best one.',
    ],
  },
];

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * `now` is a parameter so this is testable without waiting for a festival.
 * `rotate` picks which of the day's lines to show; the caller passes something
 * that changes, so a long visit is not stuck on one sentence.
 */
export function greetingFor(now: Date, rotate = 0): Greeting {
  const date = `${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const year = String(now.getFullYear());

  const festival =
    FESTIVALS.find((f) => f.date === date && f.year === year) ??
    FESTIVALS.find((f) => f.date === date && f.year === '*');
  if (festival) return { hello: festival.hello, line: festival.line };

  const hour = now.getHours();
  const slot = TIMES.find((t) => hour < t.until) ?? TIMES[TIMES.length - 1];
  return { hello: slot.hello, line: slot.lines[Math.abs(rotate) % slot.lines.length] };
}
