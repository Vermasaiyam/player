'use client';

import { shareBlob, type Share } from '@/lib/share';
import { SITE_URL } from '@/lib/site';
import { toast } from '@/lib/toast';
import { track as logEvent } from '@/lib/firebase';
import type { SavedList } from '@/store/player';

/**
 * Send a prepared share through the system sheet, then the clipboard, then the
 * old execCommand path — the same three routes ShareButton uses, pulled out so
 * a playlist can be shared straight from a library row WITHOUT opening it.
 *
 * NOTHING MAY BE AWAITED BEFORE `navigator.share`: iOS only opens the sheet
 * while the tap is still active, and an await spends that. Callers therefore
 * build the `Share` synchronously and hand it here, exactly as ShareButton does.
 */
export async function performShare(share: Share, kind: string): Promise<void> {
  const payload = { title: share.title, text: shareBlob(share) };

  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share(payload);
      logEvent('share', { kind, how: 'system' });
      return;
    } catch (error) {
      // Closing the sheet rejects with AbortError — a decision, not a failure.
      if ((error as Error)?.name === 'AbortError') return;
      // A browser that advertises share and then refuses falls through to copy.
    }
  }

  if (await copy(payload.text)) {
    toast('Link and message copied');
    logEvent('share', { kind, how: 'clipboard' });
    return;
  }
  toast('Could not copy — the link is in the address bar', 'bad');
}

/** Clipboard, with the old execCommand way behind it. Returns whether it worked. */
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

/** The canonical origin to build links on, not whichever host this tab is. */
function canonicalOrigin(): string {
  const here = new URL(window.location.href);
  try {
    const canonical = new URL(SITE_URL);
    if (canonical.hostname !== 'localhost') return canonical.origin;
  } catch {
    /* nothing configured, or configured wrong: the address bar it is */
  }
  return here.origin;
}

/**
 * The link that reopens a saved list — the same query the player writes to the
 * address bar when the list is opened, built here from the list itself so it can
 * be shared without opening it. A list the listener BUILT (`own`, incl. Mixes)
 * has no source to reopen from — its songs live only in their browser — so it
 * returns null and the caller offers no Share for it.
 */
export function listShareUrl(entry: SavedList): string | null {
  const origin = canonicalOrigin();
  if (entry.source === 'own') return null;
  if (entry.source === 'mix') {
    // A mix reopens from its seed video, not the id alone.
    return entry.seed
      ? `${origin}/?list=${encodeURIComponent(entry.list)}&v=${encodeURIComponent(entry.seed)}`
      : `${origin}/?list=${encodeURIComponent(entry.list)}`;
  }
  if (entry.source === 'import' || entry.source === 'spotify') {
    // For an import, `list` IS the source URL (Spotify/Apple/JioSaavn/…).
    return `${origin}/?im=${encodeURIComponent(entry.list)}`;
  }
  return `${origin}/?list=${encodeURIComponent(entry.list)}`;
}
