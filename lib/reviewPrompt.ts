/**
 * WHEN TO ASK SOMEBODY WHAT THEY THINK.
 *
 * Never on the way in. A review written before anything has been listened to is
 * a review of a landing page, and being asked for one is the first thing that
 * happens — which is the fastest way to a one-star. So the ask waits until
 * Mehfil has actually played something for them.
 *
 * A pass is not a refusal. Somebody who clicks "Not now" today is usually just
 * busy today, so the ask comes back another day — as the Play Store's own
 * prompt does — and keeps coming back until they have actually said something,
 * at which point it stops for good. What it does NOT do is ask twice in one
 * day, or keep asking at the same rate forever: the wait grows each time, so a
 * no becomes rarer instead of louder.
 *
 * The form itself already exists at the foot of the page, which is exactly the
 * problem this solves: nobody scrolls that far. The prompt is the doorway.
 *
 * Mirrors the app's lib/services/review_prompt.dart, rule for rule.
 */

export type ReviewState = {
  /** How many times they have been asked. */
  asks: number;
  /**
   * The earliest time to ask again (ms since the epoch) — set on every ask, so
   * a prompt that was passed on does not come back the same day.
   */
  next: number;
  /** They sent feedback, so there is nothing left to ask for. */
  done: boolean;
};

export const REVIEW_KEY = 'mehfil.review.v1';

/**
 * How long before the ask comes back, by the number of times it has been made:
 * a day after the first pass, then longer each time, holding at a month. There
 * is no last one — while there is no review there is still something to ask for
 * — but by then it is a reminder once a month, which nobody is bothered by.
 */
export const REVIEW_GAP_DAYS = [1, 3, 7, 14, 30];

/** The wait after the `asks`th ask. */
export function reviewGapMs(asks: number): number {
  const i = Math.min(Math.max(asks, 1), REVIEW_GAP_DAYS.length) - 1;
  return REVIEW_GAP_DAYS[i] * 24 * 60 * 60 * 1000;
}

/** Songs that must have played before the ask is fair. One is enough. */
export const REVIEW_MIN_SONGS = 1;

export const NEVER_ASKED: ReviewState = { asks: 0, next: 0, done: false };

/** The whole decision, as a function of what is known. */
export function shouldAskForReview(songs: number, state: ReviewState, now: number): boolean {
  if (state.done) return false;
  if (now < state.next) return false;
  return songs >= REVIEW_MIN_SONGS;
}

/** The state to store once the ask has been shown. */
export function afterAsking(state: ReviewState, now: number): ReviewState {
  const asks = state.asks + 1;
  return { asks, next: now + reviewGapMs(asks), done: state.done };
}

export function decodeReviewState(raw: string | null): ReviewState {
  if (!raw) return NEVER_ASKED;
  try {
    const j = JSON.parse(raw) as Partial<ReviewState>;
    return {
      asks: Number(j.asks) || 0,
      next: Number(j.next) || 0,
      done: j.done === true,
    };
  } catch {
    return NEVER_ASKED;
  }
}

/**
 * Reading and writing that state. Fails silent and closed: with no storage
 * there is no memory of having asked, so the ask is simply not made.
 */
export function readReviewState(): ReviewState {
  try {
    return decodeReviewState(localStorage.getItem(REVIEW_KEY));
  } catch {
    return NEVER_ASKED;
  }
}

export function writeReviewState(state: ReviewState): void {
  try {
    localStorage.setItem(REVIEW_KEY, JSON.stringify(state));
  } catch {
    /* private mode / full quota — the worst case is asking once more */
  }
}

/**
 * True when the ask should be made now — and, because it says yes, records that
 * it was, so two callers can never produce two prompts.
 */
export function claimReviewAsk(songs: number, now = Date.now()): boolean {
  const state = readReviewState();
  if (!shouldAskForReview(songs, state, now)) return false;
  writeReviewState(afterAsking(state, now));
  return true;
}

/** They said what they think — never ask again. */
export function markReviewDone(): void {
  writeReviewState({ ...readReviewState(), done: true });
}
