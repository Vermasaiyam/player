/**
 * A stable, random id for THIS browser — not the listener, not the account.
 *
 * Multi-device listening is summed by giving each device its own slot at
 * `users/{uid}/devices/{deviceId}` and adding the slots up (see lib/insights
 * mergeDeviceStats). That only works if a device keeps the same id across
 * sessions, so it overwrites its own slot instead of spawning a new one every
 * time — which would multiply the totals. Persisted in localStorage; a cleared
 * browser is simply a new device, which is the honest answer.
 *
 * Not an identifier of a person: it is a random value with no meaning, never
 * sent anywhere but this listener's own account documents.
 */

const KEY = 'mehfil.deviceId.v1';

let cached: string | null = null;

export function getDeviceId(): string {
  if (cached) return cached;
  try {
    const existing = localStorage.getItem(KEY);
    if (existing) return (cached = existing);
    // crypto.randomUUID is available in every browser this app runs in; the
    // fallback covers only the rare insecure-context case so we never throw.
    const id =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `d-${Math.abs(hashString(String(navigator.userAgent) + KEY)).toString(36)}`;
    localStorage.setItem(KEY, id);
    return (cached = id);
  } catch {
    // Private mode with storage disabled: a per-session id is still stable for
    // the life of the tab, which is enough to not double-count within a session.
    return (cached = cached ?? `session-${sessionSeed()}`);
  }
}

/** Only reached when localStorage is unavailable AND randomUUID is missing. */
function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}

let seed = 0;
function sessionSeed(): string {
  // Math.random is fine here: this only needs to be unique within one tab's life.
  if (!seed) seed = Math.floor(Math.random() * 1e9) + 1;
  return seed.toString(36);
}
