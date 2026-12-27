import assert from 'node:assert/strict';
import test from 'node:test';
import { LIMITS, MAX_PER_SESSION, describe, errorText, fromExtension, isNoise, reportGroup, reportId, shapeReport, shouldSend } from './errorReport.ts';

/**
 * A report is the one document a stranger's browser may write without an
 * account, so the shaping must be the thing that keeps it small — the rules
 * only refuse what slips past. And a throwing render loop must cost one write.
 */

const base = { kind: 'error' as const, url: 'https://m.app/x?list=secret#frag', ua: 'UA', deploy: 'prod-1 abc', trace: [] };

test('bounds every field and keeps only the path of the url', () => {
  const doc = shapeReport({
    ...base,
    error: new Error('m'.repeat(2000)),
    ua: 'u'.repeat(1000),
    trace: Array.from({ length: 500 }, (_, i) => ({ t: i, kind: 'yt:state', detail: { s: 'BUFFERING' } })),
  });
  assert.equal(doc.url, '/x');
  assert.ok(doc.message.length <= LIMITS.message);
  assert.ok(doc.ua.length <= LIMITS.ua);
  assert.ok(doc.trace.length <= LIMITS.trace);
  // The END of the trace survives — the entries nearest the failure.
  assert.ok(doc.trace.endsWith(']'));
  assert.ok(doc.trace.includes('"t":499'));
});

test('describes non-Error throws without blowing up', () => {
  assert.equal(describe('boom').message, 'boom');
  assert.equal(describe({ message: 'obj' }).message, 'obj');
  assert.equal(describe(undefined).message, 'unknown');
  assert.equal(describe({ a: 1 }).message, '{"a":1}');
});

test('sends a distinct error once, and stops at the session cap', () => {
  const seen = new Set<string>();
  assert.equal(shouldSend({ kind: 'error', message: 'same' }, seen), true);
  assert.equal(shouldSend({ kind: 'error', message: 'same' }, seen), false);
  assert.equal(shouldSend({ kind: 'rejection', message: 'same' }, seen), true);
  for (let i = 0; i < MAX_PER_SESSION; i++) shouldSend({ kind: 'error', message: `n${i}` }, seen);
  assert.equal(shouldSend({ kind: 'error', message: 'one more' }, seen), false);
});

/**
 * A listener-pressed report. The one thing that must never happen is the same
 * complaint landing twice — one fault reading as several is worse than no
 * report at all — so the document id is derived rather than generated.
 */
test('the same report computes the same id', () => {
  const base = { issue: 'audio', song: 'Kesariya — Arijit Singh', installId: 'abc', now: 1_700_000_000_000 };
  assert.equal(reportId(base), reportId(base), 'a double tap is one document');
  // A retry a few minutes later, inside the same hour, is still the same press.
  assert.equal(reportId(base), reportId({ ...base, now: base.now + 5 * 60_000 }));
});

test('a different report computes a different id', () => {
  const base = { issue: 'audio', song: 'Kesariya — Arijit Singh', installId: 'abc', now: 1_700_000_000_000 };
  const ids = new Set([
    reportId(base),
    reportId({ ...base, issue: 'video' }),
    reportId({ ...base, song: 'Something Else — Another' }),
    reportId({ ...base, installId: 'xyz' }),
    // Tomorrow is a new fact about the same song, and must be recordable.
    reportId({ ...base, now: base.now + 26 * 3_600_000 }),
  ]);
  assert.equal(ids.size, 5, 'every one of those is a distinct report');
});

test('an id is the fixed width Firestore wants', () => {
  const id = reportId({ issue: 'audio', song: 's', installId: 'i', now: 1 });
  assert.match(id, /^[0-9a-f]{16}$/);
});

test('a report carries issue and song; an automatic one carries empty strings', () => {
  const report = shapeReport({
    kind: 'report', error: 'audio', url: 'https://x/y?s=secret', ua: 'UA',
    deploy: 'prod-1 abc', trace: [], issue: 'audio', song: 'Kesariya — Arijit',
  });
  assert.equal(report.issue, 'audio');
  assert.equal(report.song, 'Kesariya — Arijit');
  assert.equal(report.url, '/y', 'the query is still dropped — it can carry a share link');

  // The rules require both keys to be strings on EVERY document, so the
  // automatic path must emit them too rather than leaving them undefined.
  const auto = shapeReport({
    kind: 'error', error: new Error('boom'), url: 'https://x/y', ua: 'UA', deploy: 'd', trace: [],
  });
  assert.equal(auto.issue, '');
  assert.equal(auto.song, '');
});

test('issue and song are bounded like every other field', () => {
  const doc = shapeReport({
    kind: 'report', error: 'x', url: 'https://x/', ua: '', deploy: '', trace: [],
    issue: 'a'.repeat(200), song: 'b'.repeat(900),
  });
  assert.ok(doc.issue.length <= LIMITS.issue);
  assert.ok(doc.song.length <= LIMITS.song);
});

/**
 * Errors thrown by browser extensions. The first report this collection ever
 * received was one: an extension's `executors/200.js` failing on a property
 * called M_ID, stamped with our build and our user agent, which this codebase
 * has never had a line of.
 */
test("an error entirely inside an extension is not ours", () => {
  // Verbatim from the report.
  const stack =
    "TypeError: Cannot read properties of undefined (reading 'M_ID')\n" +
    '    at Y (chrome-extension://eppiocemhmnlbhjplcgkofciiegomcon/executors/200.js:1:761)\n' +
    '    at E (chrome-extension://eppiocemhmnlbhjplcgkofciiegomcon/executors/200.js:1:1442)';
  assert.equal(fromExtension(stack), true);
});

test('every browser spelling of an extension counts', () => {
  for (const scheme of ['chrome-extension', 'moz-extension', 'safari-web-extension']) {
    assert.equal(fromExtension(`at x (${scheme}://abc/f.js:1:1)`), true, scheme);
  }
});

test('an extension calling INTO our code is still our bug', () => {
  // The rule is "none of it is ours", not "any of it is theirs" — otherwise one
  // extension frame on top of a real fault would hide it.
  const stack =
    'TypeError: boom\n' +
    '    at Y (chrome-extension://abc/executors/200.js:1:761)\n' +
    '    at play (https://mehfilmusic.vercel.app/_next/static/chunks/main.js:2:9)';
  assert.equal(fromExtension(stack), false);
});

test('our own errors are never dropped', () => {
  assert.equal(
    fromExtension('at play (https://mehfilmusic.vercel.app/_next/static/chunks/x.js:1:1)'),
    false,
  );
  // No locations at all — a cross-origin script the browser will not describe.
  // Unknown is not the same as not-ours, so it is kept.
  assert.equal(fromExtension('Script error.'), false);
  assert.equal(fromExtension(''), false);
});

/**
 * NOISE. 29 of the first 49 reports read back were failures with nothing in
 * them to fix — and MAX_PER_SESSION means each one can cost a real report its
 * place. The test that matters is the one below it: a real fault that happens
 * to be stackless, or to mention one of these words, still gets through.
 */
test('drops the reports nothing can be done about', () => {
  assert.equal(isNoise({ message: 'Loading chunk 3532 failed.\n(timeout: https://x/_next/a.js)', stack: 'ChunkLoadError\n at b' }), true);
  assert.equal(isNoise({ message: 'Loading CSS chunk 7 failed.', stack: '' }), true);
  assert.equal(isNoise({ message: 'Permission denied to access property "correspondingUseElement"', stack: 'th@https://x/a.js:1:1' }), true);
  assert.equal(isNoise({ message: 'Script error.', stack: '' }), true);
  // Brave / Firefox on iOS injecting its reader script, and an IndexedDB
  // transaction aborted as the page goes away.
  assert.equal(isNoise({ message: "Can't find variable: __firefox__", stack: 'global code@https://x/:1:12' }), true);
  assert.equal(isNoise({ message: "undefined is not an object (evaluating 'window.__firefox__.reader')", stack: '' }), true);
  assert.equal(isNoise({ message: 'The transaction was aborted, so the request cannot be fulfilled.', stack: '' }), true);
  assert.equal(isNoise({ message: 'AbortError', stack: '' }), true);
  // Same shutdown race, the native wording — WITH a real stack this time, into
  // the Installations SDK (never thrown by this codebase, which never calls
  // IndexedDB directly), so the message alone is enough to drop it.
  assert.equal(
    isNoise({
      message: "Failed to execute 'transaction' on 'IDBDatabase': The database connection is closing.",
      stack: 'transaction@[native code]\n@https://x/_next/static/chunks/3169.js:1:2946',
    }),
    true,
  );
  // ...but an AbortError with one of OUR frames above it still reaches the list.
  assert.equal(isNoise({ message: 'AbortError', stack: 'at playAt (https://x/_next/app.js:1:1)' }), false);
  assert.equal(
    isNoise({ message: 'Installations: Could not process request. Application offline. (installations/app-offline).', stack: 'at x' }),
    true,
  );
  assert.equal(isNoise({ message: "undefined is not an object (evaluating 'window.ethereum.selectedAddress = undefined')", stack: '' }), true);
  // Outlook's link scanner talking to a host that has gone. Stackless, and no
  // part of this app has a MethodName or a ParamCount to be missing.
  assert.equal(
    isNoise({ message: 'Object Not Found Matching Id:2, MethodName:update, ParamCount:4', stack: '' }),
    true,
  );
  // A browser asking for a gesture before it will play. Every play() this app
  // makes is caught and the paused state is honoured, so this says only that
  // the rule applied. Both phrasings of the same NotAllowedError.
  assert.equal(
    isNoise({
      message:
        'The play method is not allowed by the user agent or the platform in the current context, possibly because the user denied permission.',
      stack: '',
    }),
    true,
  );
  assert.equal(
    isNoise({
      message: "play() failed because the user didn't interact with the document first.",
      stack: 'at m (https://m.app/main.js:1:2)',
    }),
    true,
  );
  // Only the browser's own gesture rule is dropped, not every word with
  // "play" in it: a play that broke for a reason of OURS still reports.
  assert.equal(
    isNoise({ message: "Cannot read properties of null (reading 'play')", stack: '' }),
    false,
  );
});

test('keeps a real fault that merely looks quiet', () => {
  // A described "Script error." is a real one the browser could name, and a
  // bare network failure reads the same under analytics as under playback.
  assert.equal(isNoise({ message: 'Script error.', stack: 'at play (https://m.app/main.js:2:9)' }), false);
  assert.equal(isNoise({ message: 'Failed to fetch', stack: '' }), false);
  assert.equal(isNoise({ message: 'Cannot read properties of undefined', stack: '' }), false);
});

test('a fetch an extension cancelled is theirs, not ours', () => {
  // Measured, twice, in the live error list: the extension's shim throws and
  // our own frames sit underneath it because our code called the shim.
  const stack = [
    'TypeError: Failed to fetch',
    '    at OnFj (chrome-extension://bkkbcggnhapdmkeljlodobbkopceiche/injectScriptAdjust.js:1:3271)',
    '    at window.fetch (chrome-extension://bkkbcggnhapdmkeljlodobbkopceiche/injectScriptAdjust.js:1:5405)',
    '    at c (https://mehfilmusic.vercel.app/_next/static/chunks/9671.js:1:5829)',
  ].join('\n');
  assert.equal(isNoise({ message: 'Failed to fetch', stack }), true);
  // …and the same failure in OUR OWN code is still reported.
  assert.equal(
    isNoise({
      message: 'Failed to fetch',
      stack: 'at c (https://mehfilmusic.vercel.app/_next/static/chunks/9671.js:1:1)',
    }),
    false,
  );
});

test("the Firestore SDK's own abort is not a bug report", () => {
  assert.equal(
    isNoise({ message: 'signal is aborted without reason', stack: 'AbortError: …' }),
    true,
  );
  assert.equal(isNoise({ message: 'Failed to fetch', stack: '' }), false);
});

/**
 * The console triages these three differently, so it has to tell them apart.
 * One collection, three meanings — and `song` is the only thing separating a
 * report about a song from a report about the app.
 */
test('a report about a song is a song report', () => {
  assert.equal(reportGroup({ kind: 'report', issue: 'audio', song: 'Tum Hi Ho (a1)' }), 'song');
});

test('a report with no song is about the app', () => {
  assert.equal(reportGroup({ kind: 'report', issue: 'app-broken', song: '' }), 'app');
  assert.equal(reportGroup({ kind: 'report', issue: 'account' }), 'app');
});

test('anything nobody pressed a button for is a crash', () => {
  for (const kind of ['error', 'rejection', 'boundary']) {
    assert.equal(reportGroup({ kind, song: 'Tum Hi Ho' }), 'crash', kind);
  }
});

test('copying a report gives plain text, with the empty fields left out', () => {
  const text = errorText({
    kind: 'report',
    issue: 'audio',
    song: 'Tum Hi Ho (a1)',
    url: '/',
    deploy: 'abc123',
    ua: 'Firefox',
    message: 'no sound',
    at: Date.UTC(2026, 10, 18, 12, 0, 0),
  });
  assert.match(text, /^\[song\] report · audio · 2026-11-18T12:00:00\.000Z/);
  assert.match(text, /song: Tum Hi Ho \(a1\)/);
  assert.match(text, /no sound/);
  // Nothing was given for these, so nothing is printed for them.
  assert.doesNotMatch(text, /stack:/);
  assert.doesNotMatch(text, /trace:/);
});

test('a report with nothing in it still copies as something readable', () => {
  const text = errorText({});
  assert.match(text, /^\[crash\] error · just now/);
  assert.match(text, /\(no message\)/);
});

test("Firefox's stackless network failure is noise, one with a stack is not", () => {
  const msg = 'NetworkError when attempting to fetch resource.';
  assert.equal(isNoise({ message: msg, stack: '' }), true);
  // Raised from our own code it always has a stack, and must still reach the admin.
  assert.equal(isNoise({ message: msg, stack: 'at load (https://mehfilmusic.vercel.app/_next/x.js:1:1)' }), false);
  assert.equal(isNoise({ message: 'Failed to fetch', stack: '' }), false, 'the bare Chrome wording stays logged');
});
