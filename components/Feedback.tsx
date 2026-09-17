'use client';

import { useEffect, useRef, useState } from 'react';
import { usePlayer } from '@/store/player';
import { MAX_MESSAGE, fetchFeedback, isAdmin, sendFeedback, type Feedback } from '@/lib/feedback';
import { fetchErrors, type ErrorRecord } from '@/lib/errors';
import { firebaseEnabled, track as logEvent } from '@/lib/firebase';
import { markReviewDone } from '@/lib/reviewPrompt';
import { toast } from '@/lib/toast';
import { labelled } from '@/lib/labelled';

/**
 * Somewhere to say what you think, and — for whoever is running this — the one
 * place all of it arrives.
 *
 * The same component does both, because they are the same thing seen from two
 * sides, and an admin should see the form people are actually looking at. Which
 * half renders is decided by Firestore, not by this file: `isAdmin` asks
 * whether a document exists that only the console can create, and the rules
 * refuse the read to everybody else regardless of what the browser believes.
 *
 * No account needed to write one. Sign-in is an upgrade in this app and never a
 * gate — and the people most likely to have something to say about a player
 * that needs no account are the ones who never made one.
 */
export default function Feedback() {
  const user = usePlayer((s) => s.user);
  const authReady = usePlayer((s) => s.authReady);

  const [message, setMessage] = useState('');
  const [rating, setRating] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [admin, setAdmin] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);

  // Only ever asked once a session has been restored, and only for a signed-in
  // account — a guest cannot be an admin, and asking would be a wasted read.
  useEffect(() => {
    if (!authReady || !user) return setAdmin(false);
    let live = true;
    void isAdmin(user.uid).then((yes) => live && setAdmin(yes));
    return () => {
      live = false;
    };
  }, [authReady, user]);

  if (!firebaseEnabled) return null;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (sending) return;
    setSending(true);

    const result = await sendFeedback({
      message,
      rating,
      account: user ? { uid: user.uid, name: user.name, email: user.email } : null,
    });
    setSending(false);

    if (!result.ok) {
      toast(result.error, 'bad');
      field.current?.focus();
      return;
    }
    setMessage('');
    setRating(null);
    setSent(true);
    // They have said their piece — the review prompt never asks again.
    markReviewDone();
    logEvent('feedback_sent', { rated: rating !== null, signed_in: Boolean(user) });
    toast('Sent — thank you, it is read');
  }

  return (
    <section
      id="feedback"
      aria-labelledby="feedback-heading"
      className="relative z-10 mx-auto w-full max-w-4xl px-6 pb-12"
    >
      <div className="hairline h-px w-full" />

      <div className="mt-8 grid gap-8 md:grid-cols-2">
        <div>
          <h2
            id="feedback-heading"
            className="font-display text-[1.375rem] leading-tight text-cream-50"
          >
            Tell me what you think
          </h2>
          <p className="mt-2 max-w-[26rem] text-[0.78125rem] leading-relaxed text-cream-600">
            A song that would not play, something that felt wrong, an idea for what is missing —
            all of it is read. You do not need an account; sign in only if you would like a reply.
          </p>

          <form onSubmit={(e) => void submit(e)} className="mt-5">
            <fieldset className="border-0 p-0">
              <legend className="text-[0.625rem] font-semibold uppercase tracking-[0.2em] text-cream-600">
                How is it, so far
              </legend>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    // Pressing the same star again clears it: a rating is
                    // optional, and there was no way back out of one.
                    onClick={() => setRating((r) => (r === n ? null : n))}
                    aria-pressed={rating === n}
                    {...labelled(`${n} out of 5`)}
                    className={`h-9 w-9 rounded-full text-[0.9375rem] transition ${
                      rating !== null && n <= rating
                        ? 'bg-gold-400/15 text-gold-400'
                        : 'text-cream-600 hover:text-cream-300'
                    }`}
                  >
                    ★
                  </button>
                ))}
                {rating !== null && (
                  <span className="ml-1 text-[0.6875rem] text-cream-600">{rating} of 5</span>
                )}
              </div>
            </fieldset>

            <label htmlFor="feedback-message" className="sr-only">
              Your message
            </label>
            <textarea
              id="feedback-message"
              ref={field}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value.slice(0, MAX_MESSAGE));
                setSent(false);
              }}
              rows={4}
              maxLength={MAX_MESSAGE}
              placeholder="What would you change?"
              className="glass mt-4 w-full resize-y rounded-2xl px-4 py-3 text-[0.84375rem] leading-relaxed text-cream-50 outline-none placeholder:text-cream-600 focus:border-gold-400/30"
            />

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[0.6875rem] text-cream-600">
                {message.length > MAX_MESSAGE - 120
                  ? `${MAX_MESSAGE - message.length} characters left`
                  : user
                    ? `Sent as ${user.name}`
                    : 'Sent without a name'}
              </p>
              <button
                type="submit"
                disabled={sending || message.trim().length < 3}
                className="pill !px-4 !py-2 !text-[0.78125rem] disabled:opacity-40"
              >
                {sending ? 'Sending…' : 'Send'}
              </button>
            </div>

            {/* A confirmation that a screen reader announces, rather than a
                toast it may never see. */}
            <p role="status" aria-live="polite" className="mt-2 text-[0.6875rem] text-gold-400/90">
              {sent ? 'Sent — thank you, it is read.' : ''}
            </p>
          </form>
        </div>

        {admin ? (
          <div className="space-y-8">
            <Inbox />
            <Errors />
          </div>
        ) : (
          <Aside />
        )}
      </div>
    </section>
  );
}

/** What sits beside the form for everyone who is not running the place. */
function Aside() {
  return (
    <aside className="text-[0.78125rem] leading-relaxed text-cream-600">
      <p>
        Nothing else is collected with it. No page you were on, no phone model, nothing that
        identifies you — the message, a rating if you gave one, and the name on your account if
        you were signed in.
      </p>
      <p className="mt-3">
        For anything longer, or if you would rather it were not in a form,{' '}
        <a
          href="mailto:vermasaiyam9@gmail.com"
          className="text-cream-400 underline decoration-white/20 underline-offset-4 hover:text-cream-200"
        >
          write to me instead
        </a>
        .
      </p>
    </aside>
  );
}

/**
 * The admin's half: everything people have sent, newest first.
 *
 * Loaded once, on demand, and never live-subscribed — a listener count is not
 * worth an open socket, and this is a page someone opens deliberately.
 */
function Inbox() {
  const [items, setItems] = useState<Feedback[] | null>(null);
  const [reloading, setReloading] = useState(false);

  const load = async () => {
    setReloading(true);
    setItems(await fetchFeedback());
    setReloading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <aside aria-labelledby="inbox-heading">
      <div className="flex items-center justify-between gap-3">
        <h3
          id="inbox-heading"
          className="text-[0.625rem] font-semibold uppercase tracking-[0.2em] text-gold-400/80"
        >
          Inbox{items?.length ? ` · ${items.length}` : ''}
        </h3>
        <button
          type="button"
          onClick={() => void load()}
          className="pill !py-1.5 !text-[0.6875rem]"
          disabled={reloading}
        >
          {reloading ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      {items === null ? (
        <p className="mt-3 text-[0.78125rem] text-cream-600">Loading…</p>
      ) : items.length === 0 ? (
        <p className="mt-3 text-[0.78125rem] leading-relaxed text-cream-600">
          Nothing yet. Anything anyone sends lands here.
        </p>
      ) : (
        <ul className="mt-3 max-h-[26rem] space-y-2 overflow-y-auto pr-1">
          {items.map((item) => (
            <li key={item.id} className="glass rounded-2xl px-3.5 py-3">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[0.6875rem] text-cream-600">
                <span className="text-cream-300">{item.name ?? 'Someone not signed in'}</span>
                {item.rating !== null && <span className="text-gold-400">{'★'.repeat(item.rating)}</span>}
                <span>{item.at ? new Date(item.at).toLocaleString() : 'just now'}</span>
              </div>
              {/* Plain text, always: this is somebody else's writing, and it is
                  never given a chance to be anything but words on a page. */}
              <p className="mt-1.5 whitespace-pre-wrap break-words text-[0.8125rem] leading-relaxed text-cream-100">
                {item.message}
              </p>
              {item.email && (
                <a
                  href={`mailto:${item.email}`}
                  className="mt-1.5 inline-block text-[0.6875rem] text-cream-500 underline decoration-white/20 underline-offset-4 hover:text-cream-300"
                >
                  {item.email}
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}

/**
 * The admin's other half: what has BROKEN for people, newest first — the
 * website's crash log (see lib/errors). Each row opens to the stack and the
 * playback trace that led there. Loaded on demand, like the inbox.
 */
function Errors() {
  const [items, setItems] = useState<ErrorRecord[] | null>(null);
  const [reloading, setReloading] = useState(false);

  const load = async () => {
    setReloading(true);
    setItems(await fetchErrors());
    setReloading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <aside aria-labelledby="errors-heading">
      <div className="flex items-center justify-between gap-3">
        <h3
          id="errors-heading"
          className="text-[0.625rem] font-semibold uppercase tracking-[0.2em] text-gold-400/80"
        >
          Errors{items?.length ? ` · ${items.length}` : ''}
        </h3>
        <button
          type="button"
          onClick={() => void load()}
          className="pill !py-1.5 !text-[0.6875rem]"
          disabled={reloading}
        >
          {reloading ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      {items === null ? (
        <p className="mt-3 text-[0.78125rem] text-cream-600">Loading…</p>
      ) : items.length === 0 ? (
        <p className="mt-3 text-[0.78125rem] leading-relaxed text-cream-600">
          Nothing has broken for anyone. Any page error lands here with its trace.
        </p>
      ) : (
        <ul className="mt-3 max-h-[26rem] space-y-2 overflow-y-auto pr-1">
          {items.map((item) => (
            <li key={item.id} className="glass rounded-2xl px-3.5 py-3">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[0.6875rem] text-cream-600">
                <span className="text-gold-400">{item.kind}</span>
                <span className="text-cream-300">{item.url}</span>
                <span>{item.deploy}</span>
                <span>{item.at ? new Date(item.at).toLocaleString() : 'just now'}</span>
              </div>
              {/* Plain text: a message may echo whatever a page threw. */}
              <p className="mt-1.5 break-words text-[0.8125rem] leading-relaxed text-cream-100">
                {item.message}
              </p>
              <details className="mt-1.5 text-[0.6875rem] text-cream-500">
                <summary className="cursor-pointer">stack · trace · browser</summary>
                <pre className="mt-1.5 max-h-48 overflow-auto whitespace-pre-wrap break-words">
                  {item.stack || '(no stack)'}
                </pre>
                <pre className="mt-1.5 max-h-48 overflow-auto whitespace-pre-wrap break-words">
                  {item.trace}
                </pre>
                <p className="mt-1.5 break-words">{item.ua}</p>
              </details>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
