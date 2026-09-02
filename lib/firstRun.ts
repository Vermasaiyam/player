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

/**
 * Whether the first-run taste wizard may open ON ITS OWN.
 *
 * `NEXT_PUBLIC_TASTE_WIZARD=off` suppresses it — for a launch day, where the
 * visitor arrives from a link, gives the site about five seconds, and being
 * asked what music they like before they can paste anything is friction paid
 * at the worst possible moment. Unset, or any other value, leaves it on.
 *
 * It does NOT mark the wizard as seen. Turn the flag back off and the next
 * visit asks normally — a flag that quietly burned the one chance to ask would
 * be a much worse trade than the friction it saved.
 *
 * Only the unprompted opening is affected. Settings → "Personalize my home"
 * still works, because that is someone asking for it.
 */
export function tasteWizardEnabled(raw: string | undefined): boolean {
  return raw?.trim().toLowerCase() !== 'off';
}
