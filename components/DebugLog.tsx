'use client';

import { useEffect, useState } from 'react';
import { report } from '@/lib/diagnostics';
import { usePlayer } from '@/store/player';
import { labelled } from '@/lib/labelled';

/**
 * The flight recorder, on screen — for the phones where a console is not.
 *
 * Open the site with `?debug` and this panel shows every playback event live:
 * the player's states, the page being hidden and shown, our own resumes. It is
 * how a listener whose phone stops the music can show exactly what happened,
 * without knowing anything about remote debugging.
 *
 * Reads the same recorder as `window.mehfilDiag()` and adds nothing to it —
 * when the panel is closed (or the param absent) the only cost is one query of
 * `location.search` at mount.
 */
export default function DebugLog() {
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('debug')) return;
    setOpen(true);
    const tick = () => {
      const { environment, trace } = report();
      const s = usePlayer.getState();
      const head = `intent=${s.intent} playing=${s.playing} hidden=${environment.hidden} keepAudible=${JSON.stringify(
        environment.keepAudible,
      )}`;
      setLines([
        head,
        ...trace
          .slice(-60)
          .map(
            (e) =>
              `${String(e.t).padStart(7)} ${e.us ? '*' : ' '} ${e.kind}${
                e.detail ? ' ' + JSON.stringify(e.detail) : ''
              }`,
          ),
      ]);
    };
    tick();
    const id = window.setInterval(tick, 800);
    return () => window.clearInterval(id);
  }, []);

  if (!open) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(report(), null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the visible lines can still be screenshotted */
    }
  };

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-[95] max-h-[45dvh] overflow-y-auto border-t border-white/15 bg-black/90 p-3 font-mono text-[0.625rem] leading-relaxed text-green-300"
      role="log"
      {...labelled('Playback debug log')}
    >
      <div className="sticky top-0 mb-2 flex gap-2 bg-black/90 pb-1">
        <button type="button" onClick={() => void copy()} className="rounded border border-green-300/40 px-2 py-1">
          {copied ? 'Copied!' : 'Copy full log'}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded border border-green-300/40 px-2 py-1">
          Close
        </button>
      </div>
      {lines.map((l, i) => (
        <div key={i} className="whitespace-pre-wrap break-all">
          {l}
        </div>
      ))}
    </div>
  );
}
