/**
 * WHETHER TO PRESS PLAY AGAIN AFTER A PAUSE NOBODY HERE ASKED FOR.
 *
 * The app deliberately fights to keep playing: a phone locking its screen, or
 * the listener switching apps, makes the browser pause the embed, and pressing
 * play again is the whole reason music survives a pocket. See the PAUSED branch
 * in `actions.ts`.
 *
 * But that fight was unconditional, and a phone call has the same shape as a
 * screen lock — page goes away, browser pauses us — so the music was started
 * again straight over the top of the call. Same for opening YouTube: it took
 * the sound, we took it back.
 *
 * Import-free so the policy can be tested on its own; the two counters it reads
 * are kept in `actions.ts`, which is where the events land.
 */

/** Attempts per episode, before we accept the page simply will not play. */
export const RESUME_STREAK_MAX = 15;

/**
 * Consecutive attempts that produced no sound before we conclude something ELSE
 * owns it. Two, because one can legitimately lose a race with the embed
 * reloading; a second failure in a row is not a race.
 */
export const FAILED_RESUMES_MAX = 2;

/**
 * How soon after the page goes away its pause must arrive to count as part of
 * going away.
 *
 * This is the discriminator. Backgrounding pauses the media AS IT
 * BACKGROUNDS — the two arrive together. A pause that comes later, with the
 * page already gone and settled, is something taking the sound away: a call
 * connecting, or the video the listener just tapped in another app. Generous,
 * because a loaded phone can take a moment to deliver the event.
 */
export const BACKGROUND_PAUSE_MS = 2000;

export function shouldResume(o: {
  /** The pause was the listener's own — see `outside` in actions.ts. */
  outside: boolean;
  /**
   * How long the page has been in the background. 0 while it is in front, so a
   * media key pressed just as the listener returns still resumes.
   */
  msSinceHidden: number;
  /** Consecutive resume attempts that never reached PLAYING. */
  failedResumes: number;
  /** Attempts already made this episode. */
  streak: number;
}): boolean {
  if (o.outside) return false;
  if (o.streak >= RESUME_STREAK_MAX) return false;
  if (o.failedResumes >= FAILED_RESUMES_MAX) return false;
  return o.msSinceHidden <= BACKGROUND_PAUSE_MS;
}
