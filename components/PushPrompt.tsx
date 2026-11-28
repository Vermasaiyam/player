'use client';

import { useEffect, useState } from 'react';
import { track } from '@/lib/firebase';
import { enablePush, pushConfigured, pushState, syncPush, type PushState } from '@/lib/push';
import { usePlayer } from '@/store/player';

/**
 * "Tell me when something new happens" — the browser's half of notifications,
 * and the message itself when the tab is open.
 *
 * TWO THINGS, ONE COMPONENT, because they share the one piece of state that
 * matters (has this browser said yes):
 *
 *  1. A slim bar offering to turn notifications on. It appears only after the
 *     visitor has been here a little while, never on the first seconds of a
 *     first visit, and never again once it is dismissed. Nothing calls the
 *     browser's permission dialog until the button is pressed — a site that
 *     springs that dialog gets "block", and "block" is for ever.
 *  2. While the tab is open the browser draws nothing by itself, so a message
 *     that arrives now is drawn here: a card with the picture, the words and
 *     the link, dismissible, one at a time.
 */

const DISMISS_KEY = 'mehfil.push.prompt.dismissed.v1';
/** Long enough that the offer reads as "by the way", not as a toll gate. */
const APPEAR_AFTER_MS = 45_000;

type Incoming = {
  title: string;
  body: string;
  imageUrl: string;
  mediaUrl: string;
  mediaKind: string;
  link: string;
};

export default function PushPrompt() {
  const [state, setState] = useState<PushState>('unsupported');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Incoming | null>(null);
  const member = usePlayer((st) => Boolean(st.user));
  const authReady = usePlayer((st) => st.authReady);

  // Keep an already-subscribed browser's audience right: when sign-in state is
  // known or changes, and when somebody returns to an open tab after a while
  // (they may have travelled). Asks for nothing.
  useEffect(() => {
    if (!pushConfigured || !authReady) return;
    void syncPush();
    let last = Date.now();
    const onShow = () => {
      if (document.visibilityState === 'visible' && Date.now() - last > 30 * 60 * 1000) {
        last = Date.now();
        void syncPush();
      }
    };
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, [member, authReady]);

  // The offer. Deliberately late, and only when there is something to offer.
  useEffect(() => {
    if (!pushConfigured) return;
    const now = pushState();
    setState(now);
    if (now !== 'off') return;
    let dismissed = false;
    try {
      dismissed = window.localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      /* private mode: offer once, which is harmless */
    }
    if (dismissed) return;
    const t = window.setTimeout(() => setShow(true), APPEAR_AFTER_MS);
    return () => window.clearTimeout(t);
  }, []);

  // A message arriving while the tab is in front. Only ever listened for when
  // this browser has already said yes, so the SDK is not loaded for anyone
  // who has not.
  useEffect(() => {
    if (!pushConfigured || state !== 'on') return;
    let stop: (() => void) | undefined;
    let live = true;
    void (async () => {
      try {
        const [{ getMessaging, onMessage, isSupported }, { firebaseApp }] = await Promise.all([
          import('firebase/messaging'),
          import('@/lib/firebase'),
        ]);
        if (!live || !(await isSupported())) return;
        stop = onMessage(getMessaging(await firebaseApp()), (payload) => {
          const d = (payload.data ?? {}) as Partial<Incoming>;
          const title = d.title ?? payload.notification?.title ?? '';
          if (!title) return;
          setMessage({
            title,
            body: d.body ?? payload.notification?.body ?? '',
            imageUrl: d.imageUrl ?? '',
            mediaUrl: d.mediaUrl ?? '',
            mediaKind: d.mediaKind ?? 'image',
            link: d.link ?? '',
          });
        });
      } catch {
        /* no messaging here — the bar and the card simply never appear */
      }
    })();
    return () => {
      live = false;
      stop?.();
    };
  }, [state]);

  async function turnOn() {
    setBusy(true);
    const next = await enablePush();
    setBusy(false);
    setState(next);
    track('push_opt_in', { result: next });
    if (next === 'on' || next === 'blocked') setShow(false);
  }

  function dismiss() {
    setShow(false);
    try {
      window.localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* nothing to remember it with — it will offer again */
    }
  }

  return (
    <>
      {show && (
        <div className="mx-auto mt-3 flex w-full max-w-3xl flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-black/30 px-4 py-3">
          <p className="min-w-0 flex-1 text-[13px] leading-snug text-cream-200">
            Want to hear when something new lands in Mehfil? No account needed.
          </p>
          <button
            type="button"
            onClick={turnOn}
            disabled={busy}
            className="rounded-full bg-[#4F46E5] px-4 py-2 text-[13px] font-bold text-white disabled:opacity-50"
          >
            {busy ? 'Just a moment…' : 'Notify me'}
          </button>
          <button
            type="button"
            onClick={dismiss}
            className="rounded-full px-3 py-2 text-[13px] text-cream-400"
          >
            No thanks
          </button>
        </div>
      )}

      {message && (
        <div className="fixed inset-x-3 bottom-24 z-50 mx-auto max-w-md overflow-hidden rounded-2xl border border-white/10 bg-ink-800/95 shadow-2xl backdrop-blur">
          {message.mediaUrl && message.mediaKind === 'video' ? (
            <video src={message.mediaUrl} controls playsInline className="w-full" />
          ) : (
            (message.mediaUrl || message.imageUrl) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={message.mediaUrl || message.imageUrl}
                alt=""
                className="max-h-56 w-full object-cover"
              />
            )
          )}
          <div className="p-4">
            <p className="text-sm font-bold text-cream-50">{message.title}</p>
            {message.body && (
              <p className="mt-1 text-[13px] leading-snug text-cream-300">{message.body}</p>
            )}
            <div className="mt-3 flex items-center gap-2">
              {message.link && (
                <a
                  href={message.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => track('push_opened', {})}
                  className="rounded-full bg-[#4F46E5] px-4 py-2 text-[13px] font-bold text-white"
                >
                  Open
                </a>
              )}
              <button
                type="button"
                onClick={() => setMessage(null)}
                className="rounded-full px-3 py-2 text-[13px] text-cream-400"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
