import assert from 'node:assert/strict';
import test from 'node:test';
import { clean, isShort, namesTheFilm, pickBest, titleSides } from './saavnMatch.ts';

/**
 * The match scorer decides which JioSaavn hit actually plays. Getting it wrong
 * means the wrong song — a cover, a remix, or a different track that happens to
 * share a title — so it is worth pinning down. `enc` only needs to be present
 * for a hit to be considered playable.
 */

const song = (title: string, primary: string, opts: { enc?: string } = {}) => ({
  title,
  more_info: {
    encrypted_media_url: opts.enc ?? 'x',
    artistMap: { primary_artists: [{ name: primary }] },
  },
});

test('artist disambiguates two hits with the same title', () => {
  const results = [
    song('Long Way From Home', 'The Lumineers'), // ranked first, wrong artist
    song('Long Way From Home', 'MC Square'),
  ];
  const best = pickBest(results, 'Long Way from Home', 'MC Square');
  assert.equal(best?.more_info?.artistMap?.primary_artists?.[0]?.name, 'MC Square');
});

test('a remix does not win over the plain track', () => {
  const results = [
    song('Kesariya (Remix)', 'DJ Someone'), // ranked first
    song('Kesariya', 'Arijit Singh'),
  ];
  const best = pickBest(results, 'Kesariya', 'Arijit Singh');
  assert.equal(best?.title, 'Kesariya');
});

test('skips a hit with no playable media', () => {
  const results = [
    { title: 'Kesariya', more_info: { artistMap: { primary_artists: [{ name: 'Arijit Singh' }] } } },
    song('Kesariya', 'Arijit Singh', { enc: 'yes' }),
  ];
  const best = pickBest(results, 'Kesariya', 'Arijit Singh');
  assert.equal(best?.more_info?.encrypted_media_url, 'yes');
});

test('returns nothing when no hit matches well (so the caller uses YouTube)', () => {
  // A YouTube Short's title matches no real song — playing the top hit anyway
  // was a completely wrong song. Nothing should come back.
  const results = [song('Totally Different Song', 'Someone Else')];
  assert.equal(pickBest(results, 'Nothing Like It', 'Nobody'), undefined);
  // And a non-song title (a Short's caption) yields nothing, not a bogus hit.
  const shorts = [song('War', 'Vishal-Shekhar'), song('Movie Song', 'Someone')];
  assert.equal(pickBest(shorts, 'Best War Movie Dunkirk Christopher Nolan', 'Cinema Darshan'), undefined);
});

test('empty results yield nothing', () => {
  assert.equal(pickBest([], 'x', 'y'), undefined);
});

/**
 * Regression: a Spotify import of "Tere Vaaste" played 55 seconds and stopped.
 *
 * These are the real hits JioSaavn returns for that query, in its own order.
 * "Unplugged" beat the actual song by half a point — its shorter title earned
 * the substring bonus that the full official title, with its "(From …)" tail,
 * was too long to qualify for.
 */
const timed = (title: string, primary: string, duration: number, album?: string) => {
  const s = song(title, primary) as ReturnType<typeof song> & {
    more_info: { duration?: number; album?: string };
  };
  s.more_info.duration = duration;
  if (album) s.more_info.album = album;
  return s;
};

test('a short unplugged cut does not beat the full track', () => {
  const results = [
    timed('Tere Vaaste (From &quot;Zara Hatke Zara Bachke&quot;)', 'Varun Jain', 189),
    timed('Tere Vaaste - Unplugged', 'Varun Jain', 55),
    timed('Tere Vaaste - Akbar Sami Techno Mix', 'Varun Jain', 295),
    timed('Tere Vaaste - Chill Lofi', 'Varun Jain', 157),
    timed('Tere Vaaste - Jhankar Beats', 'Varun Jain', 189),
    timed('Tere Vaaste - Club Mix', 'Varun Jain', 169),
  ];
  const best = pickBest(results, 'Tere Vaaste', 'Varun Jain, Sachin-Jigar');
  assert.match(best?.title ?? '', /Zara Hatke/);
});

test('a snippet loses to the full track even when nothing in its title says so', () => {
  const results = [
    timed('Kesariya', 'Arijit Singh', 41), // ranked first, but 41 seconds
    timed('Kesariya', 'Arijit Singh', 268),
  ];
  assert.equal(pickBest(results, 'Kesariya', 'Arijit Singh')?.more_info?.duration, 268);
});

test('a genuinely short song still wins when it is the only match', () => {
  // An album interlude is honestly 50 seconds. The penalty must not bury it.
  const results = [timed('Interlude', 'Some Artist', 50)];
  assert.equal(pickBest(results, 'Interlude', 'Some Artist')?.title, 'Interlude');
});

/**
 * The rest of these come from `npm run accuracy`, which runs this scorer
 * against live JioSaavn over an 89-song corpus (tools/accuracy). Each one is a
 * real result set that was picked wrongly, reduced to the hits that mattered.
 */

test('another band with the same song title is not the song', () => {
  // Five of the first eight reports from the report button were this one
  // thing: another band's "Hysteria" runs 226 seconds against Muse's 227, so
  // the length gate waved it through and only the artist could tell them
  // apart. Refusing is safe — YouTube has the real one.
  assert.equal(pickBest([song('Hysteria', 'Some Other Band')], 'Hysteria', 'Muse', 227), undefined);
});

test('one name in common is enough when the credits are longer', () => {
  // The refusal above must not become "every credit must line up".
  const best = pickBest([song('Feel Good Inc.', 'Gorillaz')], 'Feel Good Inc.', 'Gorillaz, De La Soul');
  assert.equal(best?.title, 'Feel Good Inc.');
});

test('a cover does not stand in for an artist the catalogue lacks', () => {
  // Adele is not on JioSaavn. Every hit is a filler cover with her exact title,
  // and three of them are truncated files. Nothing is the right answer here —
  // the caller falls back to YouTube, which has the real recording.
  const results = [
    timed('Someone Like You', 'Nicola Farina', 280),
    timed('Someone Like You', 'Danielle Sanders', 285),
    timed('Someone Like You', 'Flor Soto', 284),
  ];
  assert.equal(pickBest(results, 'Someone Like You', 'Adele'), undefined);
});

test('a pasted YouTube title still finds the song', () => {
  // "Kesariya - Brahmastra | Ranbir Kapoor | …" cleans down to two words. The
  // right hit is far too long to clear the length ratio and used to score
  // under the bar on word overlap alone, so this resolved to nothing.
  const results = [
    timed('Kesariya', 'Arijit Singh', 268),
    timed('Kesariya Rangu', 'Someone', 278),
    timed('Kesariya (Dance Mix)', 'Someone', 197),
    timed('Kesariya Audio Teaser (From &quot;Brahmastra&quot;)', 'Arijit Singh', 44),
    timed('Kesariya (From &quot;Brahmastra&quot;)', 'Arijit Singh', 268),
  ];
  const best = pickBest(results, 'Kesariya - Brahmastra', undefined);
  assert.match(best?.title ?? '', /From/);
});

test('the same song spelled without the space is the same song', () => {
  // JioSaavn writes "Buttabomma"; Spotify writes "Butta Bomma". Word by word
  // those share nothing, and nothing shared is not a match.
  const results = [timed('Buttabomma', 'Armaan Malik', 198)];
  assert.equal(pickBest(results, 'Butta Bomma', 'Armaan Malik')?.title, 'Buttabomma');
});

test('the right artist alone is not a match', () => {
  // "Neene Modalu Sonu Nigam" returned "Falak Dekhun" — a different song that
  // happens to be his. The artist bonus on its own cleared the bar.
  const results = [timed('Falak Dekhun (Sonu Nigam)', 'Sonu Nigam', 313)];
  assert.equal(pickBest(results, 'Neene Modalu', 'Sonu Nigam'), undefined);
});

test('a variant word inside an ordinary word is not a variant', () => {
  // 'live' sits inside "Alive" and 'mix' inside "Mixtape". Matched as bare
  // substrings these penalised the very song that was asked for.
  const results = [timed('Alive', 'Some Artist', 210)];
  assert.equal(pickBest(results, 'Alive', 'Some Artist')?.title, 'Alive');
});

test('asking for a variant gets you the variant', () => {
  const results = [
    timed('Tere Vaaste (From &quot;Zara Hatke Zara Bachke&quot;)', 'Varun Jain', 189),
    timed('Tere Vaaste - Unplugged', 'Varun Jain', 55),
  ];
  const best = pickBest(results, 'Tere Vaaste Unplugged', 'Varun Jain');
  assert.match(best?.title ?? '', /Unplugged/);
});

test('when every hit is a variant, none of them is the song', () => {
  // The original is simply not in the catalogue. A LoFi cut is not a
  // substitute for it — YouTube has the real one.
  const results = [
    timed('Amake Amar Moto Thakte Dao - LoFi', 'Anupam Roy', 141),
    timed('Amake Amar Moto Thakte Dao - Cover', 'Anupam Roy', 204),
  ];
  assert.equal(pickBest(results, 'Amake Amar Moto Thakte Dao', 'Anupam Roy'), undefined);
});


test('a title spelled with doubled letters is the same song', () => {
  // The mix that played one song and showed another: JioSaavn writes "Dil Kaa
  // Jo Haal Hai", YouTube writes "Dil Ka Jo Haal Hai". Four words of five
  // matched, scoring 4.0, and an 8D cover whose spelling happened to be exact
  // took it at 9.5.
  const results = [
    timed('Dil Kaa Jo Haal Hai', 'Abhijeet, Shreya Ghoshal', 302, 'Besharam'),
    timed('Dil Ka Jo Haal Hai', 'Kamran Alam', 204, '8d Fever Of Love'),
  ];
  const best = pickBest(results, 'Dil Ka Jo Haal Hai', undefined);
  assert.equal(best?.more_info?.artistMap?.primary_artists?.[0]?.name, 'Abhijeet, Shreya Ghoshal');
});

test('the album is read for what the title will not admit', () => {
  // Same title, same length, nothing in the name to tell them apart — but one
  // of them sits on an 8D compilation.
  const results = [
    timed('Some Song', 'Cover Artist', 200, '8d Fever Of Love'),
    timed('Some Song', 'Cover Artist', 200, 'The Original Film'),
  ];
  assert.equal(pickBest(results, 'Some Song', 'Cover Artist')?.more_info?.album, 'The Original Film');
});

test('a real song on a compilation is demoted, not rejected', () => {
  // Half weight on purpose: "Party Mix" is a compilation, not a remix, and when
  // it is the only pressing there is it still has to play.
  const results = [timed('Some Song', 'Real Singer', 240, 'Bollywood Party Mix')];
  assert.equal(pickBest(results, 'Some Song', 'Real Singer')?.title, 'Some Song');
});

test('length tells a song from a cover of it, which a title cannot', () => {
  // The real Besharam recording runs 302s; the 8D cover runs 204s and its
  // title is spelled exactly like the query. Only the length separates them.
  const results = [
    timed('Dil Ka Jo Haal Hai', 'Kamran Alam', 204, '8d Fever Of Love'),
    timed('Dil Kaa Jo Haal Hai', 'Abhijeet, Shreya Ghoshal', 302, 'Besharam'),
  ];
  const best = pickBest(results, 'Dil Ka Jo Haal Hai', undefined, 322);
  assert.equal(best?.more_info?.duration, 302);
});

test('a length that matches nothing does not veto the only recording there is', () => {
  // A signal, not a filter. On the website a track with no audio is not a
  // track with the wrong audio — it is a track that gets skipped.
  const results = [timed('Some Song', 'Real Singer', 240)];
  assert.equal(pickBest(results, 'Some Song', 'Real Singer', 600)?.title, 'Some Song');
});

test('a title whose first segment is only junk still finds the song', () => {
  // "Lyrical | Tum Ho Toh Song | Saiyaara | …" used to clean to the EMPTY
  // STRING and search for nothing at all.
  assert.equal(clean('Lyrical | Tum Ho Toh Song | Saiyaara | Ahaan, Aneet'), 'Tum Ho Toh');
});

test('a title that opens with an artist initialism skips past it', () => {
  // "KK | Zara Sa …" refused to cut at all, because a two-letter first segment
  // tripped a guard meant to protect short titles, and searched the whole line.
  assert.equal(clean('KK | Zara Sa - Audio Lyrical | Emraan Hashmi | Pritam'), 'Zara Sa -');
});

test('a real three-letter title is kept, not dropped for the artist string', () => {
  // "WOH (…) - Ikka x Dino James x Badshah | Def Jam India": the 4-char floor
  // dropped "WOH" and searched the artists, which found a different song.
  assert.equal(clean('WOH (Official Video) - Ikka x Dino James x Badshah | Def Jam India'), 'WOH');
});

test('ordinary titles clean exactly as before', () => {
  assert.equal(clean('Kesariya - Brahmastra | Ranbir Kapoor | Alia Bhatt'), 'Kesariya - Brahmastra');
  assert.equal(clean('Shape of You (Official Music Video)'), 'Shape of You');
  assert.equal(clean('Tum Hi Ho [Lyrical Video] Aashiqui 2'), 'Tum Hi Ho');
});

test('a descriptor-first title skips to the real song, not a compilation', () => {
  // Real playlist titles that LEAD with a descriptor — the old rule searched
  // "90s Romantic" / "Best Bollywood" and picked a random compilation.
  assert.equal(
    clean('90s Romantic Song | Madhosh Dil Ki Dhadkan | Lata Mangeshkar | Salman Khan'),
    'Madhosh Dil Ki Dhadkan',
  );
  assert.equal(clean('Superhit Bollywood Song | Chaudhary | Amit Trivedi'), 'Chaudhary');
  // But a real song word inside a partly-generic segment is kept (not skipped):
  // "Ram Jaane" survives "Title Track".
  assert.equal(clean('Ram Jaane Title Track | Udit Narayan, Alka Yagnik'), 'Ram Jaane Title Track');
});

test('a hit whose every word is in the query is a match', () => {
  // "Tera Hone Laga Hoon Lyrical - Ajab Prem Ki Ghazab Kahani" against
  // JioSaavn's bare "Tera Hone Laga Hoon": four of nine words, which scored
  // 2.2 and lost, so the song was called missing and the queue skipped it.
  const results = [timed('Tera Hone Laga Hoon', 'Atif Aslam', 265)];
  const best = pickBest(results, 'Tera Hone Laga Hoon - Ajab Prem Ki Ghazab Kahani', undefined);
  assert.equal(best?.title, 'Tera Hone Laga Hoon');
});

/**
 * A Short is never in a music catalogue, and the search for one runs BEFORE
 * the video can start — so it is time spent looking at a stalled player for an
 * answer that cannot come.
 */
test('a Short is recognised and never searched for', () => {
  assert.ok(isShort('Cute dog dancing #shorts'));
  assert.ok(isShort('Kesariya dance #Shorts #viral'));
  assert.ok(isShort('trend #ytshorts'));
  assert.ok(isShort('one more #short'));
  assert.ok(isShort('spaced # shorts'));
});

test('the hash is required, so real titles are not mistaken for Shorts', () => {
  // Being wrong here is asymmetric: a false positive quietly costs that song
  // its background playback, a false negative only wastes one round trip.
  assert.ok(!isShort('Short Story'));
  assert.ok(!isShort('The Shorts — a song about summer'));
  assert.ok(!isShort('Kesariya (Lyrical) | Brahmastra'));
  assert.ok(!isShort('Shortsighted'));
});

test('a title that names its artist is offered as both of its halves', () => {
  // Three of these put the artist first and three put it last, and no rule
  // tells them apart — "Saiyyan" and "Kailash Kher" are both plausible song
  // titles. So both sides come back and the caller tries each.
  assert.deepEqual(titleSides('Anuv Jain - HUSN'), ['Anuv Jain', 'HUSN']);
  assert.deepEqual(titleSides('Zaroor – Aparshakti Khurana'), ['Zaroor', 'Aparshakti Khurana']);
  assert.deepEqual(titleSides('Saiyyan - Kailash Kher'), ['Saiyyan', 'Kailash Kher']);
});

test('a hyphen inside a word is not a credit', () => {
  // The space around the dash is the whole signal.
  assert.deepEqual(titleSides('Spider-Man Theme'), []);
  assert.deepEqual(titleSides('Lo-fi Beats'), []);
});

test('nothing worth splitting comes back empty', () => {
  assert.deepEqual(titleSides('Tum Se Hi'), [], 'no dash at all');
  assert.deepEqual(titleSides('A - B'), [], 'both sides too short to search for');
  assert.deepEqual(
    titleSides('Artist - Song - Remixer - Label'),
    [],
    'a string of credits is a guess not worth the round trips',
  );
});

/**
 * A film cut is shorter than its album track, and the two are the same
 * recording. Length alone cannot tell that from a cover; the film name can.
 */
const filmSong = (title: string, album: string, duration: number) =>
  ({ title, more_info: { album, duration: String(duration), encrypted_media_url: 'x' } }) as never;

test('the film being named is what tells an edit from a cover', () => {
  // "Bulleya | Full Song | Sultan": 186s on screen, 373s on the album. The
  // same official recording, cut down for the sequence — and a cover does not
  // come from the same soundtrack.
  const song = filmSong('Bulleya', 'Sultan', 373);
  assert.equal(namesTheFilm(song, 'Bulleya | Full Song | Sultan | Salman Khan', 'Bulleya'), true);
});

test('an unrelated soundtrack is not evidence', () => {
  // The album has to be named IN the video title. Another film's Bulleya is
  // exactly the wrong-song case this whole check exists to catch.
  const song = filmSong('Bulleya', 'Ae Dil Hai Mushkil', 320);
  assert.equal(namesTheFilm(song, 'Bulleya | Full Song | Sultan', 'Bulleya'), false);
});

test("a single's album is its own name, and proves nothing", () => {
  // Almost every single names its album after the song. Without this guard the
  // length check would be waved through for the entire singles catalogue —
  // which is what most covers are of.
  const song = filmSong('Husn', 'Husn', 400);
  assert.equal(namesTheFilm(song, 'Anuv Jain - HUSN (Official Video)', 'Husn'), false);
});

test('a two-letter album name is in every string, so it is refused', () => {
  const song = filmSong('Kal Ho Naa Ho', 'KHNH', 300);
  assert.equal(namesTheFilm(song, 'Kal Ho Naa Ho | Full Song', 'Kal Ho Naa Ho'), false);
});

test('a right-length cut still outscores a forgiven one', () => {
  // Forgiveness removes the penalty; it does not award a prize. So where the
  // exact cut exists it still wins.
  const results = [filmSong('Bulleya', 'Sultan', 373), filmSong('Bulleya', 'Sultan', 188)];
  const best = pickBest(results, 'Bulleya', undefined, 186, 'Bulleya | Sultan');
  assert.equal(best?.more_info?.duration, '188');
});

test('strict: a film-cut of a different length is refused, so the exact video plays', () => {
  // We hold the EXACT video (a YouTube-sourced track): a 373s album cut over a
  // 186s screen cut must not play as audio. Lenient forgives it; strict refuses.
  const results = [filmSong('Bulleya', 'Sultan', 373)];
  assert.ok(pickBest(results, 'Bulleya', undefined, 186, 'Bulleya | Sultan'));
  assert.equal(
    pickBest(results, 'Bulleya', undefined, 186, 'Bulleya | Sultan', true),
    undefined,
  );
});

test('strict: an exact-length match still plays', () => {
  const results = [filmSong('Bulleya', 'Sultan', 188)];
  assert.equal(
    pickBest(results, 'Bulleya', undefined, 186, 'Bulleya | Sultan', true)?.more_info?.duration,
    '188',
  );
});
