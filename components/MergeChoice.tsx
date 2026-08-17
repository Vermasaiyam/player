'use client';

import { useEffect, useState } from 'react';
import { setMergeChoicePrompt, type MergeChoice } from '@/lib/sync';

/**
 * The one moment sync has to ask rather than decide: a first sign-in on a
 * browser that already has playlists, into an account that also has some. There
 * is no correct automatic answer — keeping the account's would lose the guest's,
 * keeping the guest's would lose the account's — so the listener chooses.
 *
 * Registered as `mergeChoicePrompt` in `lib/sync.ts`: sync awaits the promise
 * this resolves. Mounted once, in the page's overlay layer.
 */
type Pending = { device: number; account: number; resolve: (c: MergeChoice) => void };

export default function MergeChoice() {
  const [pending, setPending] = useState<Pending | null>(null);

  useEffect(() => {
    setMergeChoicePrompt(
      (device, account) => new Promise<MergeChoice>((resolve) => setPending({ device, account, resolve })),
    );
    return () => setMergeChoicePrompt(null);
  }, []);

  if (!pending) return null;

  const pick = (choice: MergeChoice) => {
    pending.resolve(choice);
    setPending(null);
  };

  const lists = (n: number) => `${n} playlist${n === 1 ? '' : 's'}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="merge-title"
      className="fixed inset-0 z-[90] flex items-center justify-center p-5"
    >
      <div className="absolute inset-0 bg-ink-900/70" />
      <div className="glass-strong animate-fade-up relative w-full max-w-sm rounded-[24px] p-6 shadow-lift">
        <h2 id="merge-title" className="font-display text-[1.5rem] text-cream-50">
          Welcome back
        </h2>
        <p className="mt-2 text-[0.8125rem] leading-relaxed text-cream-400">
          Your account already has {lists(pending.account)}, and this device has {lists(pending.device)}.
          Which would you like to keep?
        </p>

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => pick('merge')}
            className="rounded-2xl border border-gold-400/40 bg-gold-400/[0.12] px-4 py-3 text-left transition hover:bg-gold-400/[0.18]"
          >
            <span className="block text-[0.875rem] font-semibold text-gold-300">Keep both</span>
            <span className="mt-0.5 block text-[0.71875rem] text-cream-400">
              Put everything together — nothing is lost. Recommended.
            </span>
          </button>

          <button
            type="button"
            onClick={() => pick('account')}
            className="rounded-2xl border border-white/[0.07] bg-white/[0.04] px-4 py-3 text-left transition hover:bg-white/[0.07]"
          >
            <span className="block text-[0.875rem] font-semibold text-cream-50">
              Keep my account&rsquo;s playlists
            </span>
            <span className="mt-0.5 block text-[0.71875rem] text-cream-400">
              Use the {pending.account} from your account. This device&rsquo;s {pending.device} are set aside.
            </span>
          </button>

          <button
            type="button"
            onClick={() => pick('device')}
            className="rounded-2xl border border-white/[0.07] bg-white/[0.04] px-4 py-3 text-left transition hover:bg-white/[0.07]"
          >
            <span className="block text-[0.875rem] font-semibold text-cream-50">
              Keep this device&rsquo;s playlists
            </span>
            <span className="mt-0.5 block text-[0.71875rem] text-cream-400">
              Use the {pending.device} here. Your account is replaced with these.
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
