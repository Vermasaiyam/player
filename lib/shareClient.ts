'use client';

import { shareBlob, type Share } from '@/lib/share';
import { SITE_URL } from '@/lib/site';
import { toast } from '@/lib/toast';
import { track as logEvent } from '@/lib/firebase';
import { buildInlineShareUrl } from '@/lib/playlistBundle';
import { usePlayer, type SavedList } from '@/store/player';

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

/**
 * Share the rendered card IMAGE, with the text (and its link) as the caption —
 * the beautiful path. Falls back to the plain text share wherever a browser
 * can't share files (most desktops, older Safari), so nothing is ever a dead
 * button. Like `performShare`, the share call must be the first async step after
 * the tap, so the blob is rendered BEFORE this is called (in the sheet, on open).
 */
export async function shareCardImage(blob: Blob, share: Share, kind: string): Promise<void> {
  const file = new File([blob], 'mehfil.png', { type: 'image/png' });
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  if (nav?.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], text: shareBlob(share), title: share.title });
      logEvent('share', { kind, how: 'image' });
      return;
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') return;
      // Advertised file share, then refused — fall through to text.
    }
  }
  await performShare(share, kind);
}

/** The link to send for a given share kind, on the canonical origin. */
export function shareUrlFor(kind: 'playlist' | 'song' | 'app'): string {
  const origin = canonicalOrigin();
  if (kind === 'app') return `${origin}/`;
  const here = new URL(window.location.href);
  // An imported list's address names its source (`?im=https://<service>/…`).
  // A share must not: the source travels hidden inside the bundle instead.
  const sp = here.searchParams.get('sp');
  const im = here.searchParams.get('im') ?? (sp ? `https://open.spotify.com/${sp}` : null);
  if (im) {
    const title = usePlayer.getState().listTitle || 'Playlist';
    return buildInlineShareUrl(origin, [{ list: im, title, count: 0, savedAt: 0, source: 'import' }]);
  }
  return `${origin}${here.pathname}${here.search}`;
}

/**
 * The link that opens ONE specific song.
 *
 * `/?v=<id>` where the song has a video id — but a song from the catalogue has
 * none until something resolves one, and for those this used to hand back the
 * bare address of the site. "Pyar Kiya To Darna Kya … — playing on Mehfil" with
 * a link to the front page is not a share of that song, and it is precisely the
 * older songs, the ones worth sharing, that YouTube never matched.
 *
 * So a song without an id travels by NAME: `/?song=<title>&by=<artist>`, which
 * Mehfil resolves on arrival exactly as picking it out of a search does. It
 * names the song and nothing else — where the audio comes from stays our
 * business, the same rule every other share link here follows.
 */
export function songShareUrl(id?: string, title?: string, artist?: string): string {
  const origin = canonicalOrigin();
  if (id) return `${origin}/?v=${encodeURIComponent(id)}`;
  const name = title?.trim();
  if (!name) return `${origin}/`;
  const by = artist?.trim();
  return `${origin}/?song=${encodeURIComponent(name)}${by ? `&by=${encodeURIComponent(by)}` : ''}`;
}

/** Clipboard, with the old execCommand way behind it. Returns whether it worked. */
export async function copy(text: string): Promise<boolean> {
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
    // For an import, `list` IS the source URL — and a share link that spells
    // out another service's address is not ours to send. The list travels
    // inside the opaque bundle the app and the site both open (and play).
    return buildInlineShareUrl(origin, [entry]);
  }
  return `${origin}/?list=${encodeURIComponent(entry.list)}`;
}
