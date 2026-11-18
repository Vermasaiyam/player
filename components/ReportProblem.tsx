'use client';

import { useState } from 'react';
import { APP_ISSUES, ISSUES, type IssueKind } from '@/lib/errorReport';
import { reportProblem } from '@/lib/errors';
import { toast } from '@/lib/toast';
import { usePlayer } from '@/store/player';

/**
 * "Something is wrong with this song" in one tap.
 *
 * WHY IT ASKS ONLY ONE QUESTION: a free-text box is answered by almost nobody,
 * and when it is answered it says "not working", which is what we already knew.
 * Four buttons cost a tap, and everything that would actually explain the fault
 * — what was playing, what the player thought it was doing, what the connection
 * was like, and the flight recorder's tail — is collected here without asking.
 *
 * The listener never sees any of it and is never asked to describe it. The one
 * thing they know that we cannot is WHICH KIND of wrong it was, so that is the
 * only thing the sheet asks.
 *
 * Sending is exactly-once by construction — see reportProblem and reportId.
 */
/**
 * `general` reports the SITE rather than the song: same one question, same
 * evidence, no song attached and the app-level choices. Not everything that
 * goes wrong is a song, and until this existed the only way to report anything
 * was to be playing something.
 */
export default function ReportProblem({
  onClose,
  general = false,
}: {
  onClose: () => void;
  general?: boolean;
}) {
  const [busy, setBusy] = useState<IssueKind | null>(null);

  const send = async (issue: IssueKind) => {
    if (busy) return;
    setBusy(issue);
    const s = usePlayer.getState();
    // A general report carries no song even when one is playing: naming it
    // sends whoever reads this chasing a song unrelated to the fault.
    const t = general ? undefined : s.tracks[s.index];
    const song = t
      ? `${t.title}${t.artist ? ` — ${t.artist}` : ''}${t.id ? ` (${t.id})` : ''}`
      : '';

    /**
     * Everything worth knowing that the listener should not have to type.
     * Deliberately no free text, no email, no account id: a fault report needs
     * the player's state, not the person's.
     */
    const nav = navigator as Navigator & {
      connection?: { effectiveType?: string; downlink?: number; saveData?: boolean };
      deviceMemory?: number;
    };
    const ok = await reportProblem({
      issue,
      song,
      detail: {
        // What was playing, and what the player believed about it
        at: Math.round(s.position),
        duration: Math.round(s.duration),
        playing: s.playing,
        stalled: s.stalled,
        videoMode: s.videoMode,
        mode: s.mode,
        rate: s.rate,
        muted: s.muted,
        volume: s.volume,
        index: s.index,
        queue: s.tracks.length,
        list: s.listTitle || s.listId || '',
        missing: t?.missing ?? false,
        // The connection, which is the usual answer for "it keeps stopping"
        online: nav.onLine,
        net: nav.connection?.effectiveType ?? '',
        downlink: nav.connection?.downlink ?? 0,
        saveData: nav.connection?.saveData ?? false,
        // The device, for the faults that are one browser or one screen size
        screen: `${window.innerWidth}x${window.innerHeight}`,
        memory: nav.deviceMemory ?? 0,
        cores: navigator.hardwareConcurrency ?? 0,
        lang: navigator.language,
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
        signedIn: !!s.user,
      },
    });
    setBusy(null);
    onClose();
    toast(
      ok
        ? 'Thank you — that is on its way with everything we need.'
        : 'That could not be sent. Please try again in a moment.',
      ok ? 'ok' : 'bad',
    );
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 p-3 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Report a problem"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-white/10 bg-ink-700 p-4 shadow-lift"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="font-display text-[1.0625rem] text-cream-50">
          {general ? 'Report a problem' : 'What went wrong?'}
        </p>
        <p className="mt-1 text-[0.75rem] leading-relaxed text-cream-400">
          {general
            ? 'One tap is all we need — the build, the browser and what the site was doing go with it.'
            : 'One tap is all we need — the song and everything the player was doing go with it.'}
        </p>
        <div className="mt-3 flex flex-col gap-1.5">
          {(general ? APP_ISSUES : ISSUES).map((i) => (
            <button
              key={i.id}
              type="button"
              disabled={busy !== null}
              onClick={() => void send(i.id)}
              className="w-full rounded-xl border border-white/10 px-3 py-2.5 text-left text-[0.8125rem] text-cream-100 transition hover:bg-white/[0.06] disabled:opacity-50"
            >
              {busy === i.id ? 'Sending…' : i.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="mt-3 w-full rounded-xl px-3 py-2 text-[0.75rem] text-cream-400 transition hover:text-cream-100"
        >
          Never mind
        </button>
      </div>
    </div>
  );
}
