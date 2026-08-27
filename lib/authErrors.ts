/**
 * Firebase auth errors, said in English.
 *
 * The raw codes leak into the UI as `auth/invalid-credential`, which tells a
 * listener nothing and looks like the app broke. Each of these says what
 * happened AND what to do about it — an error that does not suggest a next step
 * is only half an error message.
 *
 * No imports, so it can be tested directly.
 */

const MESSAGES: Record<string, string> = {
  'auth/invalid-email': 'That does not look like an email address.',
  'auth/missing-password': 'Enter a password to continue.',
  'auth/weak-password': 'Passwords need at least six characters.',
  'auth/email-already-in-use':
    'There is already an account with that email. Try signing in instead.',
  'auth/credential-already-in-use':
    'That email already has its own password sign-in. Try signing in with it.',
  'auth/provider-already-linked': 'This account already has a password.',
  // Firebase deliberately returns ONE code for a wrong password and an unknown
  // account, so an attacker cannot discover which emails are registered. The
  // wording has to cover both without implying which.
  'auth/invalid-credential': 'That email and password do not match an account.',
  'auth/wrong-password': 'That email and password do not match an account.',
  'auth/user-not-found': 'That email and password do not match an account.',
  'auth/too-many-requests':
    'Too many attempts. Wait a minute and try again, or reset your password.',
  'auth/network-request-failed': 'No connection. Check your internet and try again.',
  'auth/popup-blocked':
    'Your browser blocked the Google window. Allow pop-ups for this site, or use email instead.',
  // Not an error: the listener shut the Google window. Saying anything at all
  // would be scolding them for changing their mind.
  'auth/popup-closed-by-user': '',
  'auth/cancelled-popup-request': '',
  'auth/user-cancelled': '',
  'auth/unauthorized-domain':
    'Sign-in is not allowed from this address yet. This one is ours to fix, not yours.',
  'auth/operation-not-allowed':
    'That sign-in method is switched off. This one is ours to fix, not yours.',
  'auth/user-disabled': 'That account has been disabled.',
  'auth/requires-recent-login': 'Please sign in again before making that change.',
};

/**
 * The message to show, or '' for the ones that deserve silence.
 *
 * Anything unrecognised falls back to plain language rather than a code — a new
 * Firebase error should still read like a sentence.
 */
export function authMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error && 'code' in error ? String((error as { code: unknown }).code) : '';

  if (code in MESSAGES) return MESSAGES[code];
  if (code.startsWith('auth/')) {
    // e.g. auth/invalid-verification-code → "invalid verification code"
    const words = code.slice(5).replace(/-/g, ' ');
    return `Could not sign you in: ${words}.`;
  }
  return 'Could not sign you in. Please try again.';
}

/** True when the failure was the listener closing the window, not a fault. */
export function isCancelled(error: unknown): boolean {
  return authMessage(error) === '';
}
