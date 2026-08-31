/**
 * First run is a SEQUENCE, not three things at once.
 *
 * Genres, then the sign-in nudge, then the tour — the order the Android app has
 * always run them in (`_startFirstRunFlow` in lib/screens/main_shell.dart, which
 * gets it for free by awaiting each step).
 *
 * On the web the three are independent components that cannot await each other,
 * and the taste decision is async — it waits for auth and may read the account.
 * The tour used to be a bare 1400ms timer, so on a genuinely first visit it
 * raced that decision and the spotlight opened on top of the genre picker.
 *
 * NO IMPORTS: `npm test` runs this file type-stripped under `node --test`.
 */

export type FirstRunState = {
  /** The taste decision has been made: wizard open, shown, or ruled out. */
  tasteDecided: boolean;
  /** The genre wizard overlay is open. */
  onboardingOpen: boolean;
  /** The sign-in sheet is open — including the first-run nudge the wizard fires. */
  authOpen: boolean;
};

/**
 * Whether the tour may open now.
 *
 * All three conditions matter and each was a real failure:
 *  - not decided yet → the tour raced the wizard and both opened;
 *  - wizard open → the spotlight lands on a covered page;
 *  - sign-in open → the nudge the wizard just fired gets buried.
 *
 * Undecided forever is a legitimate state (a signed-in visitor who cannot be
 * verified offline), and it correctly means no tour that session — the app
 * defers its whole first-run flow in exactly that case.
 */
export function tourMayStart(s: FirstRunState): boolean {
  return s.tasteDecided && !s.onboardingOpen && !s.authOpen;
}
