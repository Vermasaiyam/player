/**
 * The shape of one client-side error report, and the two pure decisions around
 * it: how a raw error is cut down to a bounded document, and whether this
 * session should send it at all.
 *
 * WHY THIS EXISTS: a tester's "the page broke" carried nothing — Crashlytics
 * has no web SDK, and the only record was a console nobody had open. The
 * browser writes these to Firestore's `errors` collection (admin-readable,
 * write-only for the world, exactly like `feedback`), so the site's failures
 * are visible in the same place as its messages, for free.
 *
 * Every field is bounded here AND in `firestore.rules`: a report is the one
 * document a stranger's browser can create without an account, so an unbounded
 * one is a way to burn the free tier.
 *
 * NO IMPORTS: `npm test` runs this file type-stripped under `node --test`.
 */

export type ErrorKind = 'error' | 'rejection' | 'boundary' | 'report';

/**
 * What the listener said was wrong. Four buttons, because the point is that
 * reporting costs one tap — a free-text box would be answered by almost nobody
 * and would carry less than the trace does anyway.
 */
export type IssueKind =
  | 'audio'
  | 'video'
  | 'wrong-song'
  | 'app-broken'
  | 'account'
  | 'looks-wrong'
  | 'other';

/** The four shown for "something is wrong with this SONG". */
export const ISSUES: { id: IssueKind; label: string }[] = [
  { id: 'audio', label: 'No sound or it keeps stopping' },
  { id: 'video', label: 'The video will not play' },
  { id: 'wrong-song', label: 'This is the wrong song' },
  { id: 'other', label: 'Something else' },
];

/**
 * The four shown for "something is wrong with the SITE" — a report that is not
 * about any song, which the song sheet had no way to make. Reached from the
 * library, so it does not need anything to be playing.
 */
export const APP_ISSUES: { id: IssueKind; label: string }[] = [
  { id: 'app-broken', label: 'The site is slow, freezes or crashes' },
  { id: 'account', label: 'Sign in, sync or my playlists' },
  { id: 'looks-wrong', label: 'Something looks wrong on screen' },
  { id: 'other', label: 'Something else' },
];

export type ErrorDoc = {
  kind: ErrorKind;
  message: string;
  stack: string;
  /** Path only — never the query string, which could carry a shared link. */
  url: string;
  ua: string;
  /** The deploy stamp (`prod-… sha`), so a report maps to a build. */
  deploy: string;
  /** The playback flight recorder's tail, as JSON. */
  trace: string;
  /** Only on a `report`: which of the four buttons was pressed. '' otherwise. */
  issue: string;
  /** Only on a `report`: the song it was pressed on. '' otherwise. */
  song: string;
};

export const LIMITS = {
  message: 500,
  stack: 4000,
  url: 200,
  ua: 300,
  deploy: 60,
  trace: 6000,
  issue: 20,
  song: 300,
} as const;

/** Reports one browser session may send. Enough for a real fault, not a loop. */
export const MAX_PER_SESSION = 10;

function cut(value: unknown, max: number): string {
  const s = typeof value === 'string' ? value : value == null ? '' : String(value);
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

/** A thrown value's message and stack, whatever it actually was. */
export function describe(error: unknown): { message: string; stack: string } {
  if (error instanceof Error) {
    return { message: error.message || error.name || 'Error', stack: error.stack ?? '' };
  }
  if (error && typeof error === 'object') {
    const o = error as Record<string, unknown>;
    const message = typeof o.message === 'string' ? o.message : safeJson(error);
    return { message, stack: typeof o.stack === 'string' ? o.stack : '' };
  }
  return { message: String(error ?? 'unknown'), stack: '' };
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

/** Cuts a raw error and its context down to a document the rules will accept. */
export function shapeReport(input: {
  kind: ErrorKind;
  error: unknown;
  url: string;
  ua: string;
  deploy: string;
  trace: unknown;
  issue?: string;
  song?: string;
}): ErrorDoc {
  const { message, stack } = describe(input.error);
  let path = input.url;
  try {
    path = new URL(input.url, 'https://x').pathname;
  } catch {
    /* not a URL — keep what we were given, bounded below */
  }
  let trace = '';
  try {
    trace = JSON.stringify(input.trace ?? []);
  } catch {
    trace = '[]';
  }
  // The trace is the last thing in; if it does not fit, keep its END — the
  // entries nearest the failure are the ones that explain it.
  if (trace.length > LIMITS.trace) trace = '…' + trace.slice(trace.length - LIMITS.trace + 1);
  return {
    kind: input.kind,
    message: cut(message, LIMITS.message),
    stack: cut(stack, LIMITS.stack),
    url: cut(path, LIMITS.url),
    ua: cut(input.ua, LIMITS.ua),
    deploy: cut(input.deploy, LIMITS.deploy),
    trace,
    issue: cut(input.issue ?? '', LIMITS.issue),
    song: cut(input.song ?? '', LIMITS.song),
  };
}

/**
 * THE SAME REPORT MUST NEVER LAND TWICE.
 *
 * A double tap, a retry after the network dropped, a page that re-sent on
 * resume — all of them are one complaint, and a duplicate in the console is
 * worse than useless because it makes one fault look like several.
 *
 * So a report's document id is DERIVED from what it is about rather than
 * generated: the same listener, pressing the same button, on the same song, in
 * the same hour, always computes the same id. Firestore's rules allow `create`
 * and forbid `update`, so the second write is refused by the server — the
 * database cannot hold the duplicate even if a client tries.
 *
 * The hour bucket is deliberate: reporting the same song again tomorrow is a
 * new fact and should be recorded, while everything inside one sitting folds
 * into a single document.
 *
 * Pure and synchronous (FNV-1a, not a crypto hash) because this runs on a
 * button press and only has to be well-distributed, not unguessable.
 */
export function reportId(o: {
  issue: string;
  song: string;
  /** Stable per browser/install, so two people reporting the same song differ. */
  installId: string;
  /** Milliseconds; bucketed to the hour inside. */
  now: number;
}): string {
  const hour = Math.floor(o.now / 3_600_000);
  const key = `report|${o.issue}|${o.song}|${o.installId}|${hour}`;
  // Two rounds with different offsets, so the id is 16 hex chars rather than 8
  // — enough that an accidental collision is not a thing anyone will meet.
  return fnv1a(key) + fnv1a(`${key}|2`);
}

function fnv1a(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * IS THIS OUR FAULT, OR SOMETHING BOLTED ONTO THE PAGE?
 *
 * `window.onerror` and `unhandledrejection` fire for EVERYTHING that happens in
 * the tab, and a content script injected by a browser extension runs in that
 * same tab. So an extension throwing arrived here looking exactly like a Mehfil
 * bug, stamped with our build and our user agent — the first one to land read
 * "Cannot read properties of undefined (reading 'M_ID')" from a file called
 * `executors/200.js` that this codebase has never contained.
 *
 * There is nothing to fix in those, and nothing to learn from them. Worse, a
 * visitor with a chatty extension can file them all session, crowding out the
 * reports that ARE ours — which is the only thing this collection is for.
 *
 * THE TEST IS "NONE OF IT IS OURS", NOT "ANY OF IT IS THEIRS". An extension
 * frame sitting on top of a stack that reaches into our own bundle is still our
 * bug — the extension merely called us. So this drops a report only when every
 * located frame is an extension's. A stack with no locations at all (a
 * cross-origin script, which the browser refuses to describe) is kept: unknown
 * is not the same as not-ours.
 */
const FRAME_URL_RE = /\b([a-z-]+):\/\//gi;
const EXTENSION_SCHEMES = new Set([
  'chrome-extension',
  'moz-extension',
  'safari-web-extension',
  'safari-extension',
  'ms-browser-extension',
  'extension',
]);

export function fromExtension(stack: string): boolean {
  const schemes = [...stack.matchAll(FRAME_URL_RE)].map((m) => m[1].toLowerCase());
  if (!schemes.length) return false; // nothing located — cannot attribute, so keep
  return schemes.every((s) => EXTENSION_SCHEMES.has(s));
}

/**
 * The frame that actually threw — the topmost located one — belongs to a
 * browser extension.
 *
 * Narrower than [fromExtension] on purpose, and used for exactly one class of
 * report: an extension that REPLACES a browser API (`window.fetch` is the
 * usual one) is called by our code, so our frames sit underneath its own. The
 * stack is mixed, which [fromExtension] correctly keeps — an extension frame
 * over a real fault of ours must never hide it — but when the throw itself
 * happened inside the shim AND the failure is the shim's own ("Failed to
 * fetch"), there is nothing here to fix.
 */
export function threwInExtension(stack: string): boolean {
  const schemes = [...stack.matchAll(FRAME_URL_RE)].map((m) => m[1].toLowerCase());
  return schemes.length > 0 && EXTENSION_SCHEMES.has(schemes[0]);
}

/**
 * NOISE: a real failure, but not one this codebase can do anything about.
 *
 * The first 49 reports read back were 29 of these, and the point of the
 * collection is the other 20.
 *
 * - "Script error." with no stack at all is what the browser hands
 *   `window.onerror` when a CROSS-ORIGIN script throws and it refuses to
 *   describe it (HTML spec: the error is muted). Our own bundle is same-origin
 *   and always described, so one of these is always someone else's script —
 *   the YouTube iframe API, every time, on Safari. No message, no file, no
 *   line: there is nothing in it to fix, now or ever.
 * - `Installations:` is the Firebase Installations SDK failing to reach
 *   Google, which only ever happens on a network that blocks it. It rejects
 *   inside the SDK where no `catch` of ours can reach, and it costs the
 *   listener nothing — analytics is fire-and-forget by design and the player
 *   never waits on it.
 * - A crypto wallet extension writes `window.ethereum` into every page it
 *   meets; when that throws it is stackless, so `fromExtension` cannot see
 *   whose it is, but the name says it.
 * - "Object Not Found Matching Id:N, MethodName:…, ParamCount:N" is the
 *   bridge Microsoft's Outlook link scanner injects, talking to a host that
 *   is no longer there. Stackless for the same reason as the wallet, and
 *   nothing in this codebase has ever had a `MethodName` or a `ParamCount`
 *   to not find — measured: zero matches in the whole repository.
 *
 * Deliberately NOT here: a bare "Failed to fetch". It reads the same whether
 * the network died under analytics or under something that matters, and
 * dropping the class to be rid of the former would hide the latter.
 *
 * Two of those were chased down the minified chunk they named: both came out
 * of the Firebase INSTALLATIONS SDK registering this browser, which is the
 * same place as the "Installations:" messages above and just as unreachable
 * by any catch of ours. They stay in the log anyway — the stack carries no
 * frame of ours and no name worth matching on, so the only filter that would
 * catch them is the whole class, which is the one thing not worth doing.
 *
 * - "Failed to execute 'transaction' on 'IDBDatabase': The database
 *   connection is closing." IS precise enough to match on its own, unlike the
 *   two above: it is the exact wording the browser's own `IDBDatabase`
 *   throws, verbatim, only when `.transaction()` is called on a connection
 *   already mid-`close()` — this codebase never calls IndexedDB directly, so
 *   every occurrence is the Installations SDK again, same unreachable catch.
 *   Measured 27 Dec, two reports four seconds apart from one iPhone Safari
 *   session, both on a `pageshow` (the tab backgrounding/foregrounding),
 *   traced into the same two chunks as the "Installations:" case: the
 *   Installations SDK's own open/transaction helpers (chunk naming `fid`,
 *   `registrationStatus`), built on the generic `idb` wrapper library.
 */
export function isNoise(doc: Pick<ErrorDoc, 'message' | 'stack'>): boolean {
  return (
    (doc.message === 'Script error.' && doc.stack === '') ||
    doc.message.startsWith('Installations:') ||
    doc.message.includes('window.ethereum') ||
    doc.message.startsWith('Object Not Found Matching Id:') ||
    // The Firestore SDK aborts its own WebChannel when a listener closes or
    // the page goes away, and the rejection escapes as an AbortError with no
    // reason. It is the SDK shutting down cleanly — measured on two builds,
    // always inside the firebase chunk, never with anything of ours above it.
    doc.message === 'signal is aborted without reason' ||
    // BRAVE AND FIREFOX ON iOS inject a reader script into every page and it
    // throws when the page has no reader hooks ("Can't find variable:
    // __firefox__", "undefined is not an object (evaluating
    // 'window.__firefox__.reader')"). The stack points at line 1 of OUR html
    // only because that is where the injected script runs. Measured 11 Dec,
    // one iPad, two reports in the same second, trace empty.
    doc.message.includes('__firefox__') ||
    // A script chunk that timed out or went missing: the visitor's network, or
    // a tab left open across a deploy. The error page reloads once for it;
    // nothing of ours is wrong. Measured 17 Dec, two reports, Chrome/Windows.
    /^Loading (CSS )?chunk \d+ failed/.test(doc.message) ||
    // FIREFOX: React reads a property (correspondingUseElement, __reactFiber$…)
    // off an event target that is inside the cross-origin YouTube embed, and
    // Firefox refuses. The whole stack is React's own chunk, nothing of ours;
    // the player kept working in the trace. Measured 22 Dec, two reports in
    // the same second.
    doc.message.startsWith('Permission denied to access property') ||
    // A browser closing an IndexedDB transaction under the Firestore SDK as
    // the page goes away: stackless, trace empty, measured 8 Dec on Edge.
    (doc.stack === '' &&
      (doc.message === 'The transaction was aborted, so the request cannot be fulfilled.' ||
        doc.message === 'AbortError')) ||
    // The native wording for the SAME shutdown race, this time WITH a stack —
    // traced (27 Dec) into the Installations SDK's own open/transaction
    // helpers, same unreachable catch as the `Installations:` case above.
    doc.message === "Failed to execute 'transaction' on 'IDBDatabase': The database connection is closing." ||
    // A WRONG PASSWORD IS NOT A CRASH. `signInWithEmail` already catches this
    // and says so in a toast; it reaches the error list only as the rejection
    // the Firebase SDK raises on the way, and the SDK's own follow-on — it
    // reads `idToken` off the response it just failed to get. Both measured on
    // 14 Nov from one Chromebook, same second, reaching the site through a
    // third-party proxy that Firebase auth cannot work behind.
    doc.message.includes('auth/invalid-credential') ||
    doc.message === "Cannot read properties of undefined (reading 'idToken')" ||
    // A request another program cancelled: an extension's `window.fetch` shim
    // threw inside itself, with our caller underneath. Measured twice in the
    // live list, from injectScriptAdjust.js, against two different builds.
    (doc.message === 'Failed to fetch' && threwInExtension(doc.stack)) ||
    // FIREFOX'S WORDING OF A NETWORK FAILURE WITH NOTHING OF OURS IN IT. Five of
    // these arrived within two minutes on 23 Nov from one Firefox on Android,
    // each on page load with an empty stack and a trace of only `pageshow` —
    // the phone restoring a page with no connection. No frame, no file, nothing
    // to fix. A bare "Failed to fetch" stays in the log (see above); this one
    // is dropped only when it carries no stack at all, so a NetworkError raised
    // from our own code, which always has one, still reaches the admin.
    (doc.message.startsWith('NetworkError when attempting to fetch resource') && doc.stack === '') ||
    // AUTOPLAY REFUSED IS NOT A FAILURE. Every `play()` this app makes is
    // already `.catch`ed — audioEngine, audioAd, keepAudible, chime, Ads and
    // JamScanner alike — and a blocked one is handled: the controls stay in
    // the paused state the browser actually put them in. What reaches here is
    // a rejection raised beside our call (a 17 Nov report from Firefox 160
    // arrived with an EMPTY stack, while the page was still hidden on
    // pageshow), and it says only that this browser wants a gesture first,
    // which is the rule rather than a defect. Both wordings, because Firefox
    // and Chrome phrase the same NotAllowedError differently.
    doc.message.startsWith('The play method is not allowed') ||
    doc.message.includes("play() failed because the user didn't interact")
  );
}

/**
 * Whether to send this report. Once per distinct (kind, message) a session, and
 * at most MAX_PER_SESSION overall — a render loop throwing every frame is one
 * report, not ten thousand writes. `seen` is the session's memory; mutated.
 */
export function shouldSend(doc: Pick<ErrorDoc, 'kind' | 'message'>, seen: Set<string>): boolean {
  if (seen.size >= MAX_PER_SESSION) return false;
  const key = `${doc.kind}|${doc.message}`;
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
}

/**
 * WHICH KIND OF REPORT THIS IS, in the words an admin thinks in.
 *
 * One collection holds three different things — a listener pressing "report"
 * about a SONG, the same button about the APP, and a crash nobody pressed
 * anything for. They are triaged differently, so the console separates them,
 * and `issue` + `song` are what tell them apart: a report with a song attached
 * is about that song, a report without one is about the app, and anything that
 * is not a `report` at all is a crash the browser handed us.
 */
export type ReportGroup = 'song' | 'app' | 'crash';

export function reportGroup(e: { kind?: string; song?: string }): ReportGroup {
  if (e.kind !== 'report') return 'crash';
  return e.song ? 'song' : 'app';
}

/**
 * One report as plain text, for the clipboard.
 *
 * Plain text on purpose: it gets pasted into a message to whoever can fix it,
 * and JSON would make a person read punctuation. Empty fields are dropped
 * rather than printed as blanks.
 */
export function errorText(e: {
  kind?: string;
  issue?: string;
  song?: string;
  url?: string;
  deploy?: string;
  ua?: string;
  message?: string;
  stack?: string;
  trace?: string;
  at?: number;
}): string {
  return [
    `[${reportGroup(e)}] ${e.kind ?? 'error'}${e.issue ? ` · ${e.issue}` : ''} · ${
      e.at ? new Date(e.at).toISOString() : 'just now'
    }`,
    e.song ? `song: ${e.song}` : '',
    e.url ? `page: ${e.url}` : '',
    e.deploy ? `build: ${e.deploy}` : '',
    e.ua ? `browser: ${e.ua}` : '',
    '',
    e.message || '(no message)',
    e.stack ? `\nstack:\n${e.stack}` : '',
    e.trace ? `\ntrace:\n${e.trace}` : '',
  ]
    .filter((l) => l !== '')
    .join('\n');
}

