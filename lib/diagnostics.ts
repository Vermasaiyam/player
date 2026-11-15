/**
 * A flight recorder for playback.
 *
 * WHY THIS EXISTS: playback that "pauses again and again on a good connection"
 * has not been reproducible on the machines this was developed on. Several
 * plausible causes have been found and fixed by reading the code — a quality
 * refetch loop, CUED never being nudged, duration never being captured — but
 * fixing plausible causes is not the same as fixing the one that is happening
 * to a particular listener on a particular network.
 *
 * So this records what the player actually did, in order, with the numbers that
 * distinguish the possibilities:
 *
 *   - a stall with `buffered` climbing is the network being slow
 *   - a stall with `buffered` already ahead of `at` is NOT bandwidth
 *   - a PAUSED we never asked for is something outside this app pausing it
 *   - a PLAYING that follows one of our own `playVideo` calls is us recovering
 *   - a position that jumps backwards after a nudge is a rewind, not a pause
 *
 * Every entry is timestamped from a monotonic clock, so ordering survives a
 * system clock change, and marked `us` when the app caused it. That column is
 * the whole point: without it a trace cannot tell a real fault from this app
 * fighting itself, which is exactly the bug that has already happened once.
 *
 * Costs nothing to leave on: a bounded array of small objects, no I/O, no
 * network. Nothing is uploaded anywhere — reading it is an explicit action.
 */

const MAX_ENTRIES = 500;

import { audibleState } from '@/lib/keepAudible';

export type DiagEntry = {
  /** Milliseconds since the recorder started. Monotonic. */
  t: number;
  kind: string;
  /** True when this app initiated it, rather than the player or the listener. */
  us?: boolean;
  detail?: Record<string, unknown>;
};

const started = typeof performance !== 'undefined' ? performance.now() : 0;
const entries: DiagEntry[] = [];

function now(): number {
  return typeof performance !== 'undefined' ? Math.round(performance.now() - started) : 0;
}

/** Appends an entry, oldest dropped first. */
export function record(kind: string, detail?: Record<string, unknown>, us = false): void {
  entries.push({ t: now(), kind, ...(us ? { us: true } : {}), ...(detail ? { detail } : {}) });
  if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES);
}

/** Marks something this app did to the player, so causality is readable. */
export function recordOurs(kind: string, detail?: Record<string, unknown>): void {
  record(kind, detail, true);
}

const STATE_NAMES: Record<number, string> = {
  [-1]: 'UNSTARTED',
  0: 'ENDED',
  1: 'PLAYING',
  2: 'PAUSED',
  3: 'BUFFERING',
  5: 'CUED',
};

export function stateName(state: number): string {
  return STATE_NAMES[state] ?? `UNKNOWN(${state})`;
}

type Summary = {
  spanSeconds: number;
  counts: Record<string, number>;
  /** Pauses with no preceding request from us — i.e. not self-inflicted. */
  unexplainedPauses: number;
  /** Stalls where the buffer was already ahead: not a bandwidth problem. */
  stallsWithBufferAhead: number;
  backwardJumps: { at: number; from: number; to: number }[];
  ourInterventions: number;
};

/**
 * The conclusions worth reading before the raw trace.
 *
 * `stallsWithBufferAhead` is the one that matters most: if the player stalled
 * while it had already buffered past the current position, no amount of
 * bandwidth or quality reduction will help and the cause is elsewhere.
 */
function summarise(): Summary {
  const counts: Record<string, number> = {};
  let unexplainedPauses = 0;
  let stallsWithBufferAhead = 0;
  let ourInterventions = 0;
  const backwardJumps: { at: number; from: number; to: number }[] = [];

  let lastPosition: number | null = null;
  let lastVideo: string | null = null;
  let lastOursAt = -Infinity;

  for (const e of entries) {
    counts[e.kind] = (counts[e.kind] ?? 0) + 1;
    if (e.us) {
      ourInterventions += 1;
      lastOursAt = e.t;
    }

    const at = typeof e.detail?.at === 'number' ? (e.detail.at as number) : null;
    const buffered = typeof e.detail?.buffered === 'number' ? (e.detail.buffered as number) : null;
    const duration = typeof e.detail?.duration === 'number' ? (e.detail.duration as number) : null;
    const video = typeof e.detail?.video === 'string' ? (e.detail.video as string) : null;

    if (e.kind === 'state:PAUSED' && !e.us && e.t - lastOursAt > 1500) unexplainedPauses += 1;

    /**
     * A MID-PLAYBACK stall that had data waiting. The `at > 10` guard is what
     * makes this meaningful: buffering at the start of a track with buffer
     * already ahead of position 0 is just a track loading normally, and
     * counting it reported two "unexplained" stalls on a perfectly healthy
     * session. This signal is only interesting once playback is underway.
     */
    if (
      (e.kind === 'state:BUFFERING' || e.kind === 'stall') &&
      at !== null &&
      at > 10 &&
      buffered !== null &&
      duration !== null &&
      duration > 0 &&
      buffered * duration > at + 10
    ) {
      stallsWithBufferAhead += 1;
    }

    /**
     * A real rewind, not the 0 that starting a different video legitimately
     * reports — comparing across a track change produced a phantom "jump from
     * 18s to 0".
     */
    const sameVideo = video !== null && video === lastVideo;
    if (at !== null && lastPosition !== null && sameVideo && at < lastPosition - 2) {
      backwardJumps.push({ at: e.t, from: Math.round(lastPosition), to: Math.round(at) });
    }
    if (at !== null) lastPosition = at;
    if (video !== null) lastVideo = video;
  }

  return {
    spanSeconds: Math.round(now() / 1000),
    counts,
    unexplainedPauses,
    stallsWithBufferAhead,
    backwardJumps: backwardJumps.slice(-15),
    ourInterventions,
  };
}

/** Environment worth having alongside the trace. */
function environment(): Record<string, unknown> {
  if (typeof navigator === 'undefined') return {};
  const nav = navigator as Navigator & {
    connection?: { effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean };
    deviceMemory?: number;
  };
  return {
    effectiveType: nav.connection?.effectiveType ?? 'unknown',
    downlinkMbps: nav.connection?.downlink ?? null,
    rttMs: nav.connection?.rtt ?? null,
    saveData: nav.connection?.saveData ?? null,
    cores: nav.hardwareConcurrency ?? null,
    memoryGb: nav.deviceMemory ?? null,
    // Useful because a throttled background tab looks exactly like a stall.
    hidden: typeof document !== 'undefined' ? document.hidden : null,
    // Whether the page is holding itself audible, which is what stops a phone
    // freezing it in the background and killing the music. See lib/keepAudible.
    keepAudible: audibleState(),
  };
}

/** The full report: environment, conclusions, then the raw trace. */
export function report(): { environment: Record<string, unknown>; summary: Summary; trace: DiagEntry[] } {
  return { environment: environment(), summary: summarise(), trace: entries.slice() };
}

/**
 * Installs `window.mehfilDiag()`.
 *
 * Reproduce the problem, then run it in the console: it prints the report,
 * copies it to the clipboard, and returns it. Deliberately a manual action —
 * nothing about playback is ever sent anywhere on its own.
 */
export function installDiagnostics(): void {
  if (typeof window === 'undefined') return;

  /**
   * The page's own lifecycle, in the same trace as the player's states.
   *
   * The background-playback bugs all hinge on ORDER — did the pause arrive
   * before or after the page was hidden, did a freeze land between them, was
   * focus already back. Without these entries the trace showed our reaction
   * to an event it never showed, and diagnosing from it meant guessing.
   */
  const lifecycle = (kind: string) => () =>
    record(`page:${kind}`, { hidden: document.hidden, focus: document.hasFocus() });
  document.addEventListener('visibilitychange', lifecycle('visibility'));
  window.addEventListener('focus', lifecycle('focus'));
  window.addEventListener('blur', lifecycle('blur'));
  window.addEventListener('pageshow', lifecycle('pageshow'));
  window.addEventListener('freeze', lifecycle('freeze'));
  window.addEventListener('resume', lifecycle('unfreeze'));

  const api = () => {
    const data = report();
    const text = JSON.stringify(data, null, 2);
    try {
      /**
       * `.catch` IS THE GUARD, NOT THE `try`.
       *
       * `writeText` REJECTS; it does not throw. A `try` around a floating
       * promise catches nothing, so a refused clipboard escaped as an
       * unhandled rejection and reported ITSELF as a crash — 8 of the 11
       * documents in the live error list on 2 Nov were this one line. The
       * `try` stays for the browsers where reading `navigator.clipboard`
       * throws outright.
       */
      void navigator.clipboard?.writeText(text)?.catch(() => {
        /* needs a permission or a gesture — the returned report still has it */
      });
    } catch {
      /* clipboard needs a permission or a gesture — the return value still has it */
    }
    // eslint-disable-next-line no-console
    console.log(
      '%cMehfil playback report%c\ncopied to clipboard. Key numbers:',
      'font-weight:bold',
      '',
      data.summary,
    );
    return data;
  };

  (window as typeof window & { mehfilDiag?: typeof api }).mehfilDiag = api;
}
