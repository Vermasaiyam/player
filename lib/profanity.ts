/**
 * Blocks abusive, vulgar and sexual language in user-written text (the
 * feedback box), the way most apps do: the message is refused with a sentence,
 * nothing is stored, and the word list is never shown.
 *
 * A TRIPWIRE, not a moderation model. It normalises the usual dodges before
 * matching — leetspeak ("f0ck", "sh!t"), letters spaced or dotted apart
 * ("f u c k", "b.h.e.n.c.h.o.d"), stretched spellings ("fuuuuck"), plurals and
 * verb endings — then checks two lists:
 *   WORDS      — matched as whole words only, because they live inside ordinary
 *                words too ("ass" in "class", "cunt" in "Scunthorpe", "rape" in
 *                "grapes", "randi" in "grandiose").
 *   SUBSTRINGS — severe enough, and rare enough inside real words, to be caught
 *                anywhere ("fuck", "madarchod"). This list is ALSO enforced by
 *                `firestore.rules`, so a client that skips this file is still
 *                refused; `profanity.test.mts` keeps the two in step.
 * English and Hinglish (romanised Hindi/Punjabi/Urdu, plus Devanagari) — the
 * languages this app's listeners write in. Mirrors the app's
 * `lib/services/profanity.dart`; a word added here is added there.
 *
 * Errs toward respect: an ordinary review ("this sexy beat", "damn good",
 * "hell yes") is not blocked — only what a reader would call abuse.
 *
 * NO IMPORTS: `npm test` runs this file type-stripped under `node --test`.
 */

/** Caught anywhere in the text. KEEP IN STEP with the regex in firestore.rules. */
export const SEVERE_SUBSTRINGS: readonly string[] = [
  'fuck', 'nigger', 'nigga', 'faggot', 'asshole', 'bitch', 'pussy', 'slut', 'whore',
  'blowjob', 'handjob', 'dildo', 'masturbat', 'gangbang', 'cocksuck',
  'chutiy', 'bhosdi', 'bhosad', 'madarchod', 'maderchod', 'behenchod', 'bhenchod', 'betichod',
  'gandu', 'gaandu', 'haramkhor', 'bhadwa', 'chinal', 'kutiya',
  'चूतिया', 'चुतिया', 'मादरचोद', 'भोसड़ी', 'गांडू', 'रंडी', 'बहनचोद', 'भेनचोद', 'लौड़ा',
];

/** Matched as whole words (after normalising), with s/es/ed/ing/er endings. */
const WORDS: readonly string[] = [
  // English — abuse
  'shit', 'bullshit', 'ass', 'arse', 'bastard', 'cunt', 'dick', 'dickhead', 'cock', 'prick',
  'twat', 'wanker', 'bollocks', 'piss', 'hoe', 'fag', 'fags', 'retard', 'retarded', 'kys',
  'rape', 'rapist', 'raped', 'motherfucker', 'mf', 'stfu', 'wtf', 'fk', 'fck', 'fuk', 'fuq', 'fock', 'phuck',
  // English — sexual
  'sex', 'porn', 'porno', 'boob', 'boobs', 'tit', 'tits', 'titties', 'penis', 'vagina', 'anal',
  'orgasm', 'cum', 'cumming', 'jizz', 'horny', 'nude', 'nudes', 'naked', 'threesome', 'milf',
  'hentai', 'xxx', 'dildo',
  // Hinglish — abuse
  'chut', 'choot', 'chuth', 'chutad', 'bsdk', 'bhsdk', 'bkl', 'madarjaat', 'gaand', 'gand',
  'lauda', 'lavda', 'loda', 'lode', 'lund', 'randi', 'randwa', 'raand', 'harami', 'chod',
  'chodu', 'chodna', 'jhaat', 'jhant', 'tatte', 'hijra', 'bhadwe', 'gashti', 'kamine',
  // Devanagari (whole words)
  'गांड', 'लंड', 'लोड़ा', 'हरामी', 'भड़वा', 'चूत', 'रांड',
];

const LEET: Record<string, string> = {
  '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b',
  '@': 'a', '$': 's', '!': 'i', '+': 't',
};

const SUFFIXES = ['ing', 'ers', 'er', 'es', 'ed', 's'];

const SUBSTRINGS = new Set(SEVERE_SUBSTRINGS);
const WORD_SET = new Set(WORDS);

/** Lower-cased, leetspeak unwound, split into letter-only tokens. */
function tokens(text: string): string[] {
  const mapped = text
    .toLowerCase()
    .replace(/[01345784@$!+]/g, (c) => LEET[c] ?? c)
    .replace(/\*/g, MASK); // "f*ck", "ch*tiya": a starred letter stands for any letter
  const raw = mapped.split(/[^\p{L}\p{M}]+/u).filter(Boolean);
  // "f u c k" / "b.h.e.n.c.h.o.d": a run of single letters is one word.
  const out: string[] = [];
  let run = '';
  for (const t of raw) {
    if (t.length === 1) {
      run += t;
      continue;
    }
    if (run.length > 1) out.push(run);
    run = '';
    out.push(t);
  }
  if (run.length > 1) out.push(run);
  return out.concat(raw);
}

/** "fuuuuck" → "fuck"; runs of one letter collapsed to a single letter. */
function collapse(w: string): string {
  return w.replace(/(\p{L})\1+/gu, '$1');
}

/** A letter (so it survives tokenising) that no word contains. */
const MASK = '\u00f8';

/** "føck" against "fuck": every unmasked letter equal, over the whole word for
 *  the word list and over the stem for a severe substring ("chøtiya"/"chutiy"). */
function matchesMasked(w: string): boolean {
  if (!w.includes(MASK)) return false;
  const fits = (bad: string) => {
    for (let i = 0; i < bad.length; i++) {
      if (w[i] !== MASK && w[i] !== bad[i]) return false;
    }
    return true;
  };
  return (
    WORDS.some((bad) => bad.length === w.length && fits(bad)) ||
    SEVERE_SUBSTRINGS.some((bad) => bad.length <= w.length && fits(bad))
  );
}

function isBadWord(w: string): boolean {
  if (WORD_SET.has(w) || matchesMasked(w)) return true;
  for (const s of SUFFIXES) {
    if (w.length > s.length + 2 && w.endsWith(s) && WORD_SET.has(w.slice(0, -s.length))) return true;
  }
  return false;
}

export function containsProfanity(text: string): boolean {
  const words = tokens(text);
  if (words.length === 0) return false;
  for (const w of words) {
    if (isBadWord(w) || isBadWord(collapse(w))) return true;
  }
  const squashed = words.join('');
  const squashedCollapsed = collapse(squashed);
  for (const s of SUBSTRINGS) {
    if (squashed.includes(s) || squashedCollapsed.includes(s)) return true;
  }
  return false;
}

/** The sentence shown when a message is refused. */
export const PROFANITY_MESSAGE =
  'Please keep it respectful — that message has language we cannot accept. Edit it and send again.';
