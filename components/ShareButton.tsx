'use client';

import { usePlayer } from '@/store/player';
import { shareBlob, shareText, type ShareKind } from '@/lib/share';
import { shareQuote } from '@/lib/quotes';
import { SITE_URL } from '@/lib/site';
import { toast } from '@/lib/toast';
import { track as logEvent } from '@/lib/firebase';
import { Share } from '@/components/icons';
import { labelled } from '@/lib/labelled';

/**
 * Shares whatever is on screen: the playlist, the song, or Mehfil itself.
 *
 * Three routes, in order, because no single one works everywhere:
 *   - the system share sheet (phones, iPad, Safari on a Mac) — what people
 *     expect, and what puts the message into WhatsApp properly formatted;
 *   - the clipboard (most desktop browsers, which have no share sheet);
 *   - a hidden textarea and `execCommand`, for the browsers and contexts where
 *     the clipboard API is missing or refused — an http:// origin, an older
 *     Safari, a permission the user denied.
 *
 * The last one matters more than it looks: without it, "Share" on a laptop can
 * do NOTHING AT ALL, silently, which is worse than not offering it.
 */
export default function ShareButton({
  kind = 'playlist',
  label,
  className = '',
}: {
  kind?: ShareKind;
  label?: string;
  className?: string;
}) {
  const listTitle = usePlayer((s) => s.listTitle);
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const track = tracks[index];

  async function send() {
    const share = shareText({
      kind,
      url: shareUrl(kind),
      listTitle,
      count: tracks.length,
      song: track?.title,
      artist: track?.artist,
      // A different line every time, which is most of why anyone reads a
      // forwarded link at all.
      quote: shareQuote(),
    });

    /**
     * THE LINK GOES IN THE TEXT, AND `url` IS NOT SENT AT ALL.
     *
     * `navigator.share` takes title, text and url as three separate fields, and
     * it is up to the receiving app which of them it uses. WhatsApp — and most
     * of the chat apps anyone actually shares to — take the text and drop the
     * url, so the message arrived as a quote and a description with nothing to
     * open. That is the whole share, gone, and the sheet reports success.
     *
     * Sending one field cannot be misread. `shareBlob` is the same string the
     * clipboard path already used, so both routes now send the same message,
     * and omitting `url` is what stops the link appearing twice in the apps
     * that do honour both.
     */
    const payload = { title: share.title, text: shareBlob(share) };

    /**
     * NOTHING MAY BE AWAITED BEFORE `navigator.share`.
     *
     * iOS only allows the sheet to open while the tap that asked for it is
     * still "active", and an await spends that. Everything the message needs is
     * computed above, synchronously, for that reason alone.
     */
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share(payload);
        logEvent('share', { kind, how: 'system' });
        return;
      } catch (error) {
        // Closing the sheet rejects with AbortError. That is a decision, not a
        // failure, and answering it with a toast is nagging.
        if ((error as Error)?.name === 'AbortError') return;
        // Anything else — a browser that advertises share and then refuses the
        // payload — falls through to the clipboard rather than doing nothing.
      }
    }

    if (await copy(payload.text)) {
      toast('Link and message copied');
      logEvent('share', { kind, how: 'clipboard' });
      return;
    }
    toast('Could not copy — the link is in the address bar', 'bad');
  }

  return (
    <button
      type="button"
      onClick={() => void send()}
      {...labelled(label ?? (kind === 'app' ? 'Share Mehfil' : 'Share this playlist'))}
      className={className || 'icon-btn h-9 w-9 text-cream-300'}
    >
      <Share />
      {label && <span className="ml-1.5 text-[0.75rem]">{label}</span>}
    </button>
  );
}

/**
 * The link to send, built on the canonical origin rather than whichever host
 * this tab happens to be on.
 *
 * A deploy preview, a `vercel.app` alias and a custom domain all serve the same
 * app, and a link shared from one of the first two either dies or leaks a URL
 * nobody should be bookmarking. `NEXT_PUBLIC_SITE_URL` names the real one; with
 * nothing set it falls back to the host in the address bar, which is at least
 * somewhere that works.
 *
 * Sharing MEHFIL ITSELF drops the query entirely — "here is a nice player" with
 * someone's playlist stapled to it is a different message from the one meant.
 */
function shareUrl(kind: ShareKind): string {
  const here = new URL(window.location.href);
  let origin = here.origin;
  try {
    const canonical = new URL(SITE_URL);
    // The localhost fallback is for development, where the address bar is the
    // only host that works — and where it may not even be the same port.
    if (canonical.hostname !== 'localhost') origin = canonical.origin;
  } catch {
    /* nothing configured, or configured wrong: the address bar it is */
  }
  return kind === 'app' ? `${origin}/` : `${origin}${here.pathname}${here.search}`;
}

/** Clipboard, with the old way behind it. Returns whether anything happened. */
async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* not available here, or refused — try the old way */
  }

  try {
    const field = document.createElement('textarea');
    field.value = text;
    // Off-screen but selectable. `display: none` cannot be selected, and a
    // visible one scrolls the page as it takes focus.
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0';
    document.body.appendChild(field);
    field.select();
    field.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    field.remove();
    return ok;
  } catch {
    return false;
  }
}
