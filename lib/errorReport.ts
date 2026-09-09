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

export type ErrorKind = 'error' | 'rejection' | 'boundary';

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
};

export const LIMITS = {
  message: 500,
  stack: 4000,
  url: 200,
  ua: 300,
  deploy: 60,
  trace: 6000,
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
  };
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
