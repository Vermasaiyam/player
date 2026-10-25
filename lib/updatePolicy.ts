/**
 * WHEN THE ANDROID APP ASKS TO BE UPDATED, AND WHEN IT STOPS ASKING NICELY.
 *
 * The rule used to be three numbers compiled into the app: a major release
 * gated on the first launch, a minor on the seventh, a patch on the
 * thirteenth. Changing any of them meant a new build — a strange thing to need
 * when the thing being tuned is how hard the app pushes new builds.
 *
 * So it is a document now, `config/updates`, written from the admin page here
 * and read by every copy of the app on launch. The website has no use for the
 * policy itself (it updates itself), but the admin is here, so the parsing and
 * the bounds live here too — and they must agree with the app's, because a
 * document this page writes is one the app has to be able to read.
 *
 * A "wait" is one launch on which an update was available and not taken,
 * counted once per app session. The comparison is a `>`: an allowance of 6
 * means six launches pass and the SEVENTH is gated.
 *
 * NO IMPORTS: `npm test` runs this file type-stripped under `node --test`.
 * The twin on the app is lib/models/update_policy.dart.
 */

/** The largest allowance an admin can set — past this, NEVER_FORCE says it better. */
export const MAX_UPDATE_WAITS = 365;

/** An allowance meaning never force: the banner can be dismissed for ever. */
export const NEVER_FORCE = -1;

export type UpdatePolicy = {
  /** Off means the app never mentions an update on its own. */
  enabled: boolean;
  /** Launches allowed before a major (1.x.x → 2.x.x) update is forced. */
  majorWaits: number;
  /** Launches allowed before a minor (x.1.x → x.2.x) update is forced. */
  minorWaits: number;
  /** Launches allowed before a patch (x.x.1 → x.x.2) update is forced. */
  patchWaits: number;
};

/** What the app does with no document at all: exactly its old built-in rule. */
export const STANDARD_POLICY: UpdatePolicy = {
  enabled: true,
  majorWaits: 0,
  minorWaits: 6,
  patchWaits: 12,
};

function waits(value: unknown, fallback: number): number {
  const n =
    typeof value === 'number' ? Math.trunc(value) : Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(n)) return fallback;
  if (n < 0) return NEVER_FORCE;
  return n > MAX_UPDATE_WAITS ? MAX_UPDATE_WAITS : n;
}

/**
 * Read the document. Anything missing, malformed or out of range falls back to
 * the standard value for that field rather than failing the whole policy: a
 * half-written document must never leave the app unable to decide, and must
 * never leave it MORE aggressive than the built-in rule.
 */
export function parseUpdatePolicy(raw: unknown): UpdatePolicy {
  if (!raw || typeof raw !== 'object') return { ...STANDARD_POLICY };
  const o = raw as Record<string, unknown>;
  return {
    enabled: o.enabled !== false,
    majorWaits: waits(o.majorWaits, STANDARD_POLICY.majorWaits),
    minorWaits: waits(o.minorWaits, STANDARD_POLICY.minorWaits),
    patchWaits: waits(o.patchWaits, STANDARD_POLICY.patchWaits),
  };
}

/** The allowance for a bump: 3 = major, 2 = minor, anything else = patch. */
export function waitsFor(p: UpdatePolicy, bump: number): number {
  if (bump === 3) return p.majorWaits;
  if (bump === 2) return p.minorWaits;
  return p.patchWaits;
}

/**
 * Is an update of this size, passed over on `launches` launches, now forced?
 * The app's own copy of this decision; kept here so the admin page can say in
 * words what the numbers will do.
 */
export function forcedAfter(p: UpdatePolicy, bump: number, launches: number): boolean {
  const allowance = waitsFor(p, bump);
  if (allowance < 0) return false;
  return launches > allowance;
}

/** The sentence under each field, so nobody has to work the rule out. */
export function waitsSentence(allowance: number): string {
  if (allowance < 0) return 'Always a choice — the banner can be dismissed for ever.';
  if (allowance === 0) return 'Forced the first time they open Mehfil after it is out.';
  return `Offered for ${allowance} launches, forced on launch ${allowance + 1}.`;
}
