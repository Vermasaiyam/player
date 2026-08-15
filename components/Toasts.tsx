'use client';

import { useEffect, useState } from 'react';
import { dismissToast, subscribeToasts, type Toast } from '@/lib/toast';

/**
 * Where messages appear. Bottom-centre on a phone, bottom-right on a desktop —
 * out of the way of the transport, which is the one control people reach for
 * without looking.
 *
 * `aria-live="polite"`: a confirmation must never interrupt a screen reader
 * mid-sentence. `pointer-events-none` on the stack so a toast can never swallow
 * a click meant for the page; only the toast itself takes one, to dismiss.
 */
export default function Toasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => subscribeToasts(setToasts), []);

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[80] flex flex-col items-center gap-2 p-4 sm:items-end sm:p-5"
    >
      {toasts.map((t) => (
        <ToastRow key={t.id} toast={t} />
      ))}
    </div>
  );
}

function ToastRow({ toast }: { toast: Toast }) {
  useEffect(() => {
    const id = window.setTimeout(() => dismissToast(toast.id), toast.ms);
    return () => window.clearTimeout(id);
    // Re-armed when `ms` changes, which is how a repeated message resets its
    // own clock instead of vanishing early.
  }, [toast.id, toast.ms]);

  const tone =
    toast.kind === 'bad'
      ? 'border-red-400/25 text-red-100'
      : toast.kind === 'info'
        ? 'border-white/10 text-cream-100'
        : 'border-gold-400/25 text-cream-50';

  return (
    <button
      type="button"
      onClick={() => dismissToast(toast.id)}
      // Tapping anywhere on it dismisses, which is what people try first.
      className={`animate-fade-up pointer-events-auto max-w-[min(92vw,26rem)] rounded-2xl border bg-ink-900/95 px-4 py-2.5 text-left text-[0.78125rem] leading-relaxed shadow-lift backdrop-blur ${tone}`}
    >
      {toast.text}
    </button>
  );
}
