/**
 * The radio's songs, chosen out of each seed artist's catalogue.
 *
 * The old radio took the first six hits of every seed, in order — a pure
 * function of the seeds, so the same twenty songs came back every single time
 * ("after 2–3 songs the same fixed list starts playing"). This keeps the
 * relevance: the lists are interleaved by rank, so each seed is represented
 * best-first. It then draws from the whole pool with a bias toward the front,
 * so every run is a different — still on-genre — set. Songs played recently
 * are left out, unless dropping them leaves too few to fill the radio.
 *
 * On top of that it keeps the station listenable: a song the listener walked
 * out of never comes back, the same artist never plays twice running, no
 * artist takes more than its share, and one slot in four goes to somebody
 * they have never played — so a radio widens instead of circling.
 *
 * Pure: `rand` is injectable, so the picking is testable without the store.
 * `keyOf`/`artistOf` are passed in rather than imported so this stays
 * dependency-free. The twin on the app is PlayerController.pickRadio.
 */
export function pickRadio<T>(
  lists: T[][],
  keyOf: (item: T) => string,
  recent: Set<string>,
  take = 20,
  rand: () => number = Math.random,
  {
    skipped = new Set<string>(),
    known = new Set<string>(),
    artistOf = () => '',
    maxPerArtist = 3,
  }: {
    skipped?: Set<string>;
    known?: Set<string>;
    artistOf?: (item: T) => string;
    maxPerArtist?: number;
  } = {},
): T[] {
  const seen = new Set<string>();
  const pool: T[] = [];
  const depth = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < depth; i++) {
    for (const l of lists) {
      const item = l[i];
      if (!item) continue;
      const k = keyOf(item);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      pool.push(item);
    }
  }
  // A song they walked out of does not come back round — not even to fill a
  // thin radio. Never relaxed: an unwanted song returning IS the complaint,
  // and silence is not what happens instead, the rest of the pool still plays.
  const wanted = pool.filter((item) => !skipped.has(keyOf(item)));
  // What was just heard is a weaker complaint — leave it out, unless that
  // leaves too little for a radio (a small catalogue), where repeats beat
  // running dry.
  let rest = wanted.filter((item) => !recent.has(keyOf(item)));
  if (rest.length < take) rest = wanted.slice();

  // Draw one index among the items `ok` allows, biased toward the front —
  // r² keeps the pick near the best-ranked songs while still reaching the
  // whole catalogue. -1 when nothing qualifies.
  const draw = (ok: (item: T) => boolean): number => {
    const eligible: number[] = [];
    for (let i = 0; i < rest.length; i++) if (ok(rest[i])) eligible.push(i);
    if (!eligible.length) return -1;
    const r = rand();
    return eligible[Math.floor(r * r * eligible.length)];
  };

  const out: T[] = [];
  const perArtist = new Map<string, number>();
  let last = '';
  // Three songs each is the aim, but a radio built from four artists cannot
  // honour it — the cap rises to whatever an even share would be, so the rule
  // shapes a wide pool and never starves a narrow one.
  const voices = new Set(rest.map(artistOf).filter(Boolean)).size;
  const cap = voices === 0 ? take : Math.max(maxPerArtist, Math.ceil(take / voices));

  while (out.length < take && rest.length) {
    // One slot in four goes to an artist this listener has never played, so a
    // radio widens instead of circling the same five names. Only when the
    // profile knows who the familiar ones ARE — with no history every artist
    // is new and the rule is a no-op.
    const exploring = known.size > 0 && out.length % 4 === 3;
    const spaced = (item: T) => {
      const a = artistOf(item);
      return !a || a !== last;
    };
    const under = (item: T) => (perArtist.get(artistOf(item)) ?? 0) < cap;
    let i = exploring
      ? draw((item) => spaced(item) && under(item) && !known.has(artistOf(item)))
      : -1;
    if (i < 0) i = draw((item) => spaced(item) && under(item));
    // Give up the share before the spacing: hearing the same artist twice
    // running is the thing a listener actually notices.
    if (i < 0) i = draw(spaced);
    if (i < 0) i = draw(() => true);
    const [picked] = rest.splice(i, 1);
    const a = artistOf(picked);
    perArtist.set(a, (perArtist.get(a) ?? 0) + 1);
    last = a;
    out.push(picked);
  }
  return out;
}
