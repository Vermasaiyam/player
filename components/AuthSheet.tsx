'use client';

import { useEffect, useState } from 'react';
import { isAdmin } from '@/lib/feedback';
import { usePlayer } from '@/store/player';
import { linkPassword, sendReset, signInWithEmail, signInWithGoogle, signOutOfMehfil, signUpWithEmail } from '@/lib/auth';
import ShareButton from '@/components/ShareButton';
import { syncNow } from '@/lib/sync';
import { toast } from '@/lib/toast';
import Sheet from '@/components/Sheet';
import { Check, Spinner, Swap } from '@/components/icons';

/**
 * Signing in, and what it is for.
 *
 * Deliberately says what an account BUYS before it asks for anything — "sign in
 * to continue" on a page that already works is the fastest way to lose someone.
 * Mehfil works exactly the same signed out, and this panel says so.
 */
export default function AuthSheet() {
  const open = usePlayer((s) => s.authOpen);
  const user = usePlayer((s) => s.user);
  const set = usePlayer((s) => s.set);

  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const close = () => set({ authOpen: false });

  async function run(fn: () => Promise<boolean>) {
    if (busy) return;
    setBusy(true);
    const ok = await fn();
    setBusy(false);
    if (ok) {
      setPassword('');
      close();
    }
  }

  if (user) {
    return (
      <Sheet open={open} onClose={close} title="Your account" subtitle={user.email || undefined}>
        <div className="px-2 pb-2 pt-1">
          <p className="text-[0.8125rem] leading-relaxed text-cream-300">
            Signed in as <span className="text-cream-50">{user.name}</span>. Your playlists and
            listening follow you to any device you sign in on.
          </p>
          {/* Google-only account: offer a password so it can sign in either way.
              Hidden once the account has one. */}
          {!user.hasPassword && <SetPasswordControl email={user.email} />}
          <AdminLinks uid={user.uid} />
          <div className="mt-4 flex flex-wrap gap-2">
            <SyncButton />
            <ShareButton
              kind="app"
              label="Share Mehfil"
              className="pill flex items-center gap-1.5 !px-4 !py-2 !text-[0.78125rem]"
            />
            <button
              type="button"
              onClick={() => void signOutOfMehfil().then(close)}
              className="pill !px-4 !py-2 !text-[0.78125rem]"
            >
              Sign out
            </button>
          </div>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet
      open={open}
      onClose={close}
      title={mode === 'in' ? 'Welcome back' : 'Create an account'}
      subtitle="Mehfil works perfectly without one — an account just carries it between devices."
    >
      <div className="px-2 pb-3 pt-1">
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(signInWithGoogle)}
          className="flex w-full items-center justify-center gap-2.5 rounded-full bg-cream-50 px-4 py-3 text-[0.84375rem] font-semibold text-ink-900 transition hover:bg-white active:scale-[0.99] disabled:opacity-50"
        >
          {/* Google's mark, inline: no external request, and it must look like theirs. */}
          <svg viewBox="0 0 48 48" className="h-[17px] w-[17px]" aria-hidden>
            <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.7 30.2.5 24 .5 14.6.5 6.5 5.9 2.6 13.7l7.8 6.1C12.3 13.9 17.7 9.5 24 9.5z" />
            <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.2-.4-4.7H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4 7.1-10 7.1-17.3z" />
            <path fill="#FBBC05" d="M10.4 28.2a14.8 14.8 0 0 1 0-9.4l-7.8-6.1a24 24 0 0 0 0 21.6l7.8-6.1z" />
            <path fill="#34A853" d="M24 47.5c6.2 0 11.5-2 15.4-5.6l-7.5-5.8c-2.1 1.4-4.8 2.2-7.9 2.2-6.3 0-11.7-4.4-13.6-10.3l-7.8 6.1C6.5 42.1 14.6 47.5 24 47.5z" />
          </svg>
          Continue with Google
        </button>

        <div className="my-4 flex items-center gap-3">
          <span className="hairline h-px flex-1" />
          <span className="text-[0.65625rem] uppercase tracking-[0.2em] text-cream-600">or</span>
          <span className="hairline h-px flex-1" />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => (mode === 'in' ? signInWithEmail : signUpWithEmail)(email, password));
          }}
          noValidate
        >
          <label className="block">
            <span className="sr-only">Email</span>
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              autoComplete="email"
              inputMode="email"
              maxLength={254}
              placeholder="you@example.com"
              className="glass w-full rounded-2xl px-4 py-3 text-[0.84375rem] text-cream-50 outline-none placeholder:text-cream-600 focus:border-gold-400/30"
            />
          </label>

          <label className="mt-2 block">
            <span className="sr-only">Password</span>
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type="password"
              // Tells a password manager whether to offer a saved password or
              // to generate a new one; getting this wrong is why sign-up forms
              // autofill the wrong thing.
              autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
              maxLength={128}
              placeholder={mode === 'in' ? 'Password' : 'Password — at least 6 characters'}
              className="glass w-full rounded-2xl px-4 py-3 text-[0.84375rem] text-cream-50 outline-none placeholder:text-cream-600 focus:border-gold-400/30"
            />
          </label>

          <button
            type="submit"
            disabled={busy || !email.trim() || !password}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-gold-400 px-4 py-3 text-[0.84375rem] font-semibold text-ink-900 transition hover:brightness-110 active:scale-[0.99] disabled:opacity-40"
          >
            {busy ? <Spinner className="text-[0.9375rem]" /> : mode === 'in' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[0.75rem]">
          <button
            type="button"
            onClick={() => setMode(mode === 'in' ? 'up' : 'in')}
            className="text-cream-400 underline underline-offset-4 hover:text-cream-100"
          >
            {mode === 'in' ? 'Create an account' : 'I already have an account'}
          </button>

          {mode === 'in' && (
            <button
              type="button"
              onClick={() =>
                email.trim()
                  ? void sendReset(email)
                  : toast('Enter your email first, then press reset.', 'info')
              }
              className="text-cream-600 underline underline-offset-4 hover:text-cream-200"
            >
              Forgot password
            </button>
          )}
        </div>

        <p className="mt-5 text-[0.71875rem] leading-relaxed text-cream-600">
          We store your playlists, listening history and settings against your account so they can
          follow you between devices. Nothing is sold or shared, and you can delete all of it at any
          time.
        </p>
      </div>
    </Sheet>
  );
}

/**
 * "Everything saved?", answerable.
 *
 * Sync already happens on sign-in, on the way out and once a day, so this
 * changes nothing about what ends up in the account — it just lets someone ask
 * now instead of trusting that it happened. The app has had this button since
 * the beginning; the web had no way to ask at all.
 *
 * The three states are the app's, word for word, because the same question
 * asked on two devices should not get two different answers.
 */
/**
 * "Set a password" for a Google-only account: reveal a field, pick a password,
 * and link it to the same account so it can sign in with email too. On success
 * the store's `user.hasPassword` flips and the whole control unmounts.
 */
function SetPasswordControl({ email }: { email: string }) {
  const [openForm, setOpenForm] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function run() {
    if (password.trim().length < 6) {
      toast('Pick a longer password — at least six characters.', 'bad');
      return;
    }
    setBusy(true);
    await linkPassword(password); // toasts its own outcome; on success user updates
    setBusy(false);
    setPassword('');
  }

  if (!openForm) {
    return (
      <button
        type="button"
        onClick={() => setOpenForm(true)}
        className="pill mt-3 !px-4 !py-2 !text-[0.78125rem]"
      >
        Set a password
      </button>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void run();
      }}
      className="mt-3"
    >
      <p className="mb-2 text-[0.75rem] text-cream-400">
        Choose a password for {email || 'your account'} — then you can sign in with your email too.
      </p>
      {/* A hidden username field points a password manager at the right account. */}
      <input type="email" value={email} autoComplete="username" readOnly hidden />
      <input
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        type="password"
        autoComplete="new-password"
        maxLength={128}
        autoFocus
        placeholder="New password — at least 6 characters"
        className="glass w-full rounded-2xl px-4 py-3 text-[0.84375rem] text-cream-50 outline-none placeholder:text-cream-600 focus:border-gold-400/30"
      />
      <div className="mt-2 flex gap-2">
        <button
          type="submit"
          disabled={busy || !password}
          className="flex items-center justify-center gap-2 rounded-full bg-gold-400 px-4 py-2.5 text-[0.8125rem] font-semibold text-ink-900 transition hover:brightness-110 disabled:opacity-40"
        >
          {busy ? <Spinner className="text-[0.9375rem]" /> : 'Set password'}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpenForm(false);
            setPassword('');
          }}
          className="pill !px-4 !py-2 !text-[0.78125rem]"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function SyncButton() {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function run() {
    setBusy(true);
    setDone(false);
    let sent: number;
    try {
      sent = await syncNow();
    } catch {
      // Offline, or the account refused the write. Never silent: the whole
      // point of the button is knowing.
      sent = -2;
    }
    setBusy(false);
    if (sent === -1) return toast('Sign in first to sync to your profile.', 'bad');
    if (sent === -2) return toast('Could not reach your account — check your connection.', 'bad');
    setDone(sent === 0);
    toast(sent === 0 ? "You're 100% synced — nothing to send." : 'Synced to your profile.');
  }

  return (
    <button
      type="button"
      onClick={() => void run()}
      disabled={busy}
      className="pill !px-4 !py-2 !text-[0.78125rem] disabled:opacity-60"
    >
      {busy ? <Spinner /> : done ? <Check /> : <Swap />}
      {busy ? 'Syncing' : done ? '100% synced' : 'Sync now'}
    </button>
  );
}

/** The back-office pages, for an account with an `admin/{uid}` document and nobody else. */
function AdminLinks({ uid }: { uid: string }) {
  const [yes, setYes] = useState(false);
  useEffect(() => {
    let live = true;
    void isAdmin(uid).then((v) => live && setYes(v));
    return () => {
      live = false;
    };
  }, [uid]);
  if (!yes) return null;
  return (
    <div className="mt-4">
      <p className="text-[0.75rem] font-semibold text-cream-300">Admin</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <a href="/admin/ads" className="pill !px-4 !py-2 !text-[0.78125rem]">Ads &amp; Spotlight</a>
        <a href="/admin/notify" className="pill !px-4 !py-2 !text-[0.78125rem]">Notifications</a>
        <a href="/admin/updates" className="pill !px-4 !py-2 !text-[0.78125rem]">App updates</a>
      </div>
    </div>
  );
}
