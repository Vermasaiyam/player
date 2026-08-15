/**
 * Toasts — the app's one way of saying something happened.
 *
 * A tiny emitter rather than another store: nothing here is state anyone reads
 * back, it is a stream of short-lived messages, and putting it in the player
 * store would mean every toast re-rendering components that care about playback.
 *
 * No imports, so it can be tested directly.
 */

export type ToastKind = 'ok' | 'bad' | 'info';

export type Toast = {
  id: number;
  kind: ToastKind;
  text: string;
  /** Milliseconds on screen. Errors linger; confirmations do not. */
  ms: number;
};

type Listener = (toasts: Toast[]) => void;

let toasts: Toast[] = [];
let listeners: Listener[] = [];
let nextId = 1;

/** At most this many on screen; older ones are dropped rather than stacked. */
const MAX = 3;

function publish(): void {
  for (const listener of listeners) listener(toasts);
}

export function subscribeToasts(listener: Listener): () => void {
  listeners.push(listener);
  listener(toasts);
  return () => {
    listeners = listeners.filter((l) => l !== listener);
  };
}

/**
 * Shows a message. Returns its id so a caller can dismiss it early.
 *
 * An identical message already on screen is REFRESHED rather than repeated —
 * pressing a failing button four times should say the same thing once, not
 * stack four copies of it.
 */
export function toast(text: string, kind: ToastKind = 'ok', ms = kind === 'bad' ? 6000 : 3000): number {
  const same = toasts.find((t) => t.text === text && t.kind === kind);
  if (same) {
    toasts = [...toasts.filter((t) => t.id !== same.id), { ...same, ms }];
    publish();
    return same.id;
  }

  const entry: Toast = { id: nextId++, kind, text, ms };
  toasts = [...toasts, entry].slice(-MAX);
  publish();
  return entry.id;
}

export function dismissToast(id: number): void {
  const before = toasts.length;
  toasts = toasts.filter((t) => t.id !== id);
  if (toasts.length !== before) publish();
}

/** Test seam. Never call this from the app. */
export function resetToasts(): void {
  toasts = [];
  listeners = [];
  nextId = 1;
}
