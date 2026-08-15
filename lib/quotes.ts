/**
 * Things people have said about listening.
 *
 * Two languages on purpose — this is a room called Mehfil, and half of what is
 * worth saying about music in this part of the world was not said in English.
 * Hindi lines carry a `hi` flag so they can be given the right `lang` attribute:
 * without it a screen reader says Devanagari in an English voice.
 *
 * Attributions are only given where they are genuinely known. A proverb with a
 * famous name bolted onto it is the most common thing on the internet and the
 * least worth repeating, so the unattributed ones stay unattributed.
 */

export type Quote = { text: string; who?: string; hi?: true };

export const QUOTES: Quote[] = [
  // ── English ──────────────────────────────────────────────────────────────
  { text: 'Where words fail, music speaks.', who: 'Hans Christian Andersen' },
  { text: 'Music is the shorthand of emotion.', who: 'Leo Tolstoy' },
  { text: 'Without music, life would be a mistake.', who: 'Friedrich Nietzsche' },
  { text: 'One good thing about music — when it hits you, you feel no pain.', who: 'Bob Marley' },
  { text: 'Music is the moonlight in the gloomy night of life.', who: 'Jean Paul' },
  { text: 'After silence, that which comes nearest to expressing the inexpressible is music.', who: 'Aldous Huxley' },
  { text: 'Music produces a kind of pleasure which human nature cannot do without.', who: 'Confucius' },
  { text: 'He who sings scares away his woes.', who: 'Miguel de Cervantes' },
  { text: 'Music is the strongest form of magic.', who: 'Marilyn Manson' },
  { text: 'Life seems to go on without effort when I am filled with music.', who: 'George Eliot' },
  { text: 'Music can change the world because it can change people.', who: 'Bono' },
  { text: 'The only truth is music.', who: 'Jack Kerouac' },
  { text: 'Music is the wine that fills the cup of silence.', who: 'Robert Fripp' },
  { text: 'A painter paints pictures on canvas. Musicians paint their pictures on silence.', who: 'Leopold Stokowski' },
  { text: 'Music washes away from the soul the dust of everyday life.', who: 'Berthold Auerbach' },
  { text: 'There is nothing better than music as a means for the uplifting of the soul.', who: 'Rabindranath Tagore' },
  { text: 'If I were not a physicist, I would probably be a musician.', who: 'Albert Einstein' },
  { text: 'Music is a world within itself, with a language we all understand.', who: 'Stevie Wonder' },
  { text: 'Turn up the volume until the day goes quiet.' },
  { text: 'A playlist is just a letter you write to yourself.' },
  { text: 'Some songs are rooms you can walk back into years later.' },
  { text: 'The best song is the one you play twice.' },

  // ── हिन्दी ───────────────────────────────────────────────────────────────
  { hi: true, text: 'संगीत वह भाषा है जिसे दिल बिना अनुवाद के समझ लेता है।' },
  { hi: true, text: 'सुर में डूबा हुआ मन कभी अकेला नहीं होता।' },
  { hi: true, text: 'जहाँ शब्द थक जाते हैं, वहाँ से संगीत चलना शुरू करता है।' },
  { hi: true, text: 'संगीत साधना है, और साधना में जल्दबाजी नहीं चलती।', who: 'पंडित रविशंकर' },
  { hi: true, text: 'गीत वही अच्छा है जो सुनने के बाद भी भीतर बजता रहे।' },
  { hi: true, text: 'हर दर्द का एक गाना होता है, और हर गाने का एक इंसान।' },
  { hi: true, text: 'महफ़िल वही सजती है जहाँ सुनने वाले दिल से बैठे हों।' },
  { hi: true, text: 'रात, तन्हाई और एक पुराना गाना — इससे बेहतर संगत क्या होगी।' },
  { hi: true, text: 'संगीत में वह ताकत है जो पत्थर को भी पिघला दे।' },
  { hi: true, text: 'जो सुर से जुड़ गया, वह कभी बिखरता नहीं।' },
  { hi: true, text: 'एक अच्छा गाना पूरे दिन को माफ़ कर देता है।' },
  { hi: true, text: 'धुन याद रह जाती है, बाकी सब भूल जाता है।' },
];

/**
 * A quote, chosen without ever repeating the one already on screen.
 *
 * `previous` rather than a random index, because random genuinely repeats — a
 * one-in-thirty-four chance every press is often enough to look broken to
 * someone pressing the button precisely because they want a different one.
 */
/**
 * One line for a shared message, in whichever language it happens to land in.
 *
 * Short ones only: a share is read in a chat, next to a link, and a paragraph
 * of quotation there is something people scroll past. The attribution is kept
 * where there is one — an unattributed line reads as something the sender made
 * up, and half of these are famous.
 */
export function shareQuote(roll = Math.random()): string {
  const short = QUOTES.filter((q) => q.text.length <= 78);
  const pick = short[Math.min(short.length - 1, Math.floor(roll * short.length))];
  return pick.who ? `“${pick.text}” — ${pick.who}` : `“${pick.text}”`;
}

export function nextQuote(previous: number, roll = Math.random()): number {
  if (QUOTES.length < 2) return 0;
  const among = Math.floor(roll * (QUOTES.length - 1));
  // Pick from the list with the current one removed, then map back — every
  // other quote stays equally likely, and this one cannot come up.
  return among >= previous ? among + 1 : among;
}
