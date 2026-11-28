'use client';

import { useEffect, useState } from 'react';
import { firebaseApp, firebaseEnabled } from '@/lib/firebase';
import { isAdmin } from '@/lib/feedback';
import { usePlayer } from '@/store/player';
import { watchAuth } from '@/lib/auth';
import { containsProfanity, PROFANITY_MESSAGE } from '@/lib/profanity';
import {
  audienceSummary, BROADCAST_LIMITS, EMPTY_BROADCAST, EVERYONE, mediaKindOf, shapeAudience, shapeBroadcast,
  type Audience, type Broadcast,
} from '@/lib/broadcast';
import { COUNTRY_CODES } from '@/lib/regionThemes';
import { PAGE_LINKS } from '@/lib/pageLinks';
import { SITE_URL } from '@/lib/site';

/**
 * ONE MESSAGE TO EVERYONE WHO HAS MEHFIL — written here, sent by the server.
 *
 * It reaches every phone with the app installed and every browser that has
 * allowed notifications, signed in or not. There is no undo: a notification
 * that has gone has gone. So this screen is deliberately slow in the two
 * places that matter — a preview of exactly what will appear, and a
 * confirmation step that names the audience before anything is sent.
 *
 * The send itself is `/api/push/send`, which checks on the server that the
 * caller is an admin. The Firestore rules cannot help here: nothing about a
 * notification goes through Firestore.
 */
export default function NotifyAdmin() {
  const user = usePlayer((s) => s.user);
  const authReady = usePlayer((s) => s.authReady);
  const [admin, setAdmin] = useState<boolean | null>(null);
  const [draft, setDraft] = useState<Broadcast>({ ...EMPTY_BROADCAST });
  const [audience, setAudience] = useState<Audience>({ ...EVERYONE });
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState('');

  // These pages have no player to start the session check, so they start it.
  useEffect(() => {
    watchAuth();
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!user) return setAdmin(false);
    let live = true;
    void isAdmin(user.uid).then((yes) => live && setAdmin(yes));
    return () => {
      live = false;
    };
  }, [authReady, user]);

  if (!firebaseEnabled) return <Shell>Accounts are off in this build.</Shell>;
  if (!authReady || admin === null) return <Shell>Checking…</Shell>;
  if (!admin) return <Shell>Not available.</Shell>;

  const profane = [draft.title, draft.body].some((v) => v && containsProfanity(v));
  const shaped = shapeBroadcast(draft);
  const aud = shapeAudience(audience);
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  const countryName = (c: string) => {
    try {
      return names.of(c) ?? c;
    } catch {
      return c;
    }
  };
  const summary = aud.ok ? audienceSummary(aud.value, countryName(aud.value.country)) : aud.error;

  async function send() {
    setSending(true);
    setNote('');
    try {
      const { getAuth, getIdToken } = await import('firebase/auth');
      const current = getAuth(await firebaseApp()).currentUser;
      if (!current) {
        setNote('Signed out — sign in again and retry.');
        return;
      }
      const token = await getIdToken(current, true);
      const res = await fetch('/api/push/send', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...draft, audience }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      setNote(
        body.ok
          ? 'Sent. It reaches phones and browsers within a minute or so.'
          : body.error || 'Could not send it. Try again.',
      );
      if (body.ok) {
        setDraft({ ...EMPTY_BROADCAST });
        setAudience({ ...EVERYONE });
        setConfirming(false);
      }
    } catch {
      setNote('Could not send it. Try again.');
    } finally {
      setSending(false);
    }
  }

  return (
    <Shell>
      <h1 className="mb-1 font-display text-2xl text-cream-50">Notifications</h1>
      <p className="mb-6 text-[12px] leading-relaxed text-cream-500">
        You choose who gets it: the app, the website or both; people signed in, people who are
        not, or everyone; and, if you like, one country, state or city. There is no way to take
        one back, so read the preview.
      </p>

      <section className="rounded-2xl border border-white/10 bg-black/20 p-4">
        <Field
          label="Title"
          value={draft.title}
          max={BROADCAST_LIMITS.title}
          onChange={(v) => setDraft({ ...draft, title: v })}
        />
        <Field
          label="Message"
          value={draft.body}
          max={BROADCAST_LIMITS.body}
          multiline
          onChange={(v) => setDraft({ ...draft, body: v })}
        />
        <Field
          label="Picture in the notification (https, optional)"
          value={draft.imageUrl}
          max={BROADCAST_LIMITS.url}
          help="A still. Android shows it under the text when the notification is expanded."
          onChange={(v) => setDraft({ ...draft, imageUrl: v })}
        />
        <Field
          label="Picture or video to show when it is opened (https, optional)"
          value={draft.mediaUrl}
          max={BROADCAST_LIMITS.url}
          help="A notification cannot play a video. This is shown on the message screen the app opens on a tap — .mp4, .webm or .mov plays, anything else is shown as a picture."
          onChange={(v) => setDraft({ ...draft, mediaUrl: v, mediaKind: mediaKindOf(v) })}
        />
        <Field
          label="Link (https, optional)"
          value={draft.link}
          max={BROADCAST_LIMITS.url}
          help="Where a tap goes. Leave it empty and a tap just opens Mehfil with the message."
          onChange={(v) => setDraft({ ...draft, link: v })}
        />
        <details className="mb-3 text-sm text-cream-200">
          <summary className="cursor-pointer py-1">Links to every screen</summary>
          <ul className="mt-1">
            {PAGE_LINKS.map((l) => {
              const url = SITE_URL + (l.path === '/' ? '' : l.path);
              return (
                <li key={l.path} className="flex items-center justify-between gap-3 py-1.5">
                  <span className="min-w-0">
                    <span className="block truncate">{l.label}</span>
                    <span className="block truncate text-xs text-cream-400">
                      {url}
                      {l.where === 'app' ? ' · app only' : l.where === 'web' ? ' · website only' : ''}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="shrink-0 rounded-full border border-cream-400/40 px-3 py-1 text-xs"
                    onClick={() =>
                      navigator.clipboard
                        .writeText(url)
                        .then(() => setNote('Link copied'))
                        .catch(() => setNote('Could not copy — select the link and copy it'))
                    }
                  >
                    Copy
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      </section>

      <h2 className="mb-2 mt-6 text-[15px] font-bold text-cream-50">Who gets it</h2>
      <section className="rounded-2xl border border-white/10 bg-black/20 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Pick
            label="Where"
            value={audience.platform}
            onChange={(v) => setAudience({ ...audience, platform: v as Audience['platform'] })}
            options={{ all: 'App and website', app: 'Android app only', web: 'Website only' }}
          />
          <Pick
            label="Which people"
            value={audience.account}
            onChange={(v) => setAudience({ ...audience, account: v as Audience['account'] })}
            options={{ all: 'Everyone', member: 'Signed in only', guest: 'Not signed in only' }}
          />
          <label className="block text-[12px] text-cream-300">
            Country
            <select
              value={audience.country}
              onChange={(e) => setAudience({ ...audience, country: e.target.value, state: '', city: '' })}
              className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-[13px] text-cream-50"
            >
              <option value="">Everywhere</option>
              {COUNTRY_CODES.map((c) => (
                <option key={c} value={c}>{countryName(c)}</option>
              ))}
            </select>
          </label>
          {audience.country && (
            <Field
              label="State code (optional, like PB or TN)"
              value={audience.state}
              max={3}
              onChange={(v) => setAudience({ ...audience, state: v.toUpperCase(), city: '' })}
            />
          )}
          {audience.country && (
            <Field
              label="City (optional)"
              value={audience.city}
              max={40}
              help="Overrides the state. Only people whose connection places them there get it."
              onChange={(v) => setAudience({ ...audience, city: v })}
            />
          )}
        </div>
        <p className="mt-3 text-[12px] text-cream-300">Goes to: {summary}</p>
        <p className="mt-1 text-[11px] text-cream-500">
          Place and sign-in targeting reach people on a current version of Mehfil; older installs only get messages to everyone.
        </p>
      </section>

      <h2 className="mb-2 mt-6 text-[15px] font-bold text-cream-50">What people will see</h2>
      <Preview draft={draft} />

      {profane && <p className="mt-4 text-[13px] text-red-300">{PROFANITY_MESSAGE}</p>}
      {!shaped.ok && !profane && (
        <p className="mt-4 text-[13px] text-cream-400">{shaped.error}</p>
      )}
      {note && <p className="mt-4 text-[13px] text-cream-200">{note}</p>}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        {!confirming ? (
          <button
            type="button"
            disabled={!shaped.ok || profane || !aud.ok}
            onClick={() => setConfirming(true)}
            className="rounded-full bg-[#4F46E5] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-40"
          >
            Send
          </button>
        ) : (
          <>
            <span className="text-[13px] text-cream-200">
              {summary} It goes out at once. Sure?
            </span>
            <button
              type="button"
              disabled={sending}
              onClick={send}
              className="rounded-full bg-[#4F46E5] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"
            >
              {sending ? 'Sending…' : 'Yes, send it'}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="rounded-full px-4 py-2.5 text-sm text-cream-400"
            >
              Cancel
            </button>
          </>
        )}
      </div>
    </Shell>
  );
}

/** The notification as a phone draws it, and the screen behind a tap. */
function Preview({ draft }: { draft: Broadcast }) {
  const title = draft.title || 'Your title';
  const body = draft.body || 'The line under it.';
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="rounded-2xl border border-white/10 bg-black/40 p-3">
        <p className="mb-2 text-[11px] uppercase tracking-wide text-cream-500">On the phone</p>
        <div className="rounded-xl bg-[#1b1b1f] p-3">
          <p className="text-[11px] text-cream-500">Mehfil · now</p>
          <p className="mt-1 text-[13px] font-bold text-cream-50">{title}</p>
          <p className="text-[12px] leading-snug text-cream-300">{body}</p>
          {draft.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={draft.imageUrl} alt="" className="mt-2 max-h-28 w-full rounded-lg object-cover" />
          )}
        </div>
      </div>
      <div className="rounded-2xl border border-white/10 bg-black/40 p-3">
        <p className="mb-2 text-[11px] uppercase tracking-wide text-cream-500">When they tap it</p>
        {draft.link ? (
          <p className="text-[12px] leading-snug text-cream-300">
            Opens <span className="break-all text-cream-100">{draft.link}</span>
          </p>
        ) : (
          <div className="rounded-xl bg-[#1b1b1f] p-3">
            {draft.mediaUrl ? (
              draft.mediaKind === 'video' ? (
                <video src={draft.mediaUrl} controls playsInline className="w-full rounded-lg" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={draft.mediaUrl} alt="" className="max-h-32 w-full rounded-lg object-cover" />
              )
            ) : (
              <p className="text-[12px] text-cream-500">Mehfil opens with the message.</p>
            )}
            <p className="mt-2 text-[13px] font-bold text-cream-50">{title}</p>
            <p className="text-[12px] leading-snug text-cream-300">{body}</p>
          </div>
        )}
      </div>
    </div>
  );
}

function Field({
  label, value, max, help, multiline, onChange,
}: {
  label: string;
  value: string;
  max: number;
  help?: string;
  multiline?: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block py-2">
      <span className="mb-1 flex items-baseline justify-between gap-3 text-[12px] text-cream-500">
        <span>{label}</span>
        <span>{value.length}/{max}</span>
      </span>
      {multiline ? (
        <textarea
          value={value}
          maxLength={max}
          rows={3}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-cream-50 outline-none"
        />
      ) : (
        <input
          value={value}
          maxLength={max}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-cream-50 outline-none"
        />
      )}
      {help && <span className="mt-1 block text-[11.5px] leading-snug text-cream-500">{help}</span>}
    </label>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto w-full max-w-3xl px-4 py-10">{children}</main>;
}

function Pick({
  label, value, onChange, options,
}: { label: string; value: string; onChange: (v: string) => void; options: Record<string, string> }) {
  return (
    <label className="block text-[12px] text-cream-300">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-[13px] text-cream-50"
      >
        {Object.entries(options).map(([k, v]) => (
          <option key={k} value={k}>{v}</option>
        ))}
      </select>
    </label>
  );
}
