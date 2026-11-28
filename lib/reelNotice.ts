import { safeUrl } from '@/lib/broadcast';

type Item = { kind?: string; url?: string; title?: string; subtitle?: string; active?: boolean };
type Doc = { reels?: { enabled?: boolean; label?: string; items?: Item[] } } | null | undefined;

const playable = (i: Item) => i.active !== false && i.kind !== 'builtin' && !!i.url;

/**
 * The reels a save has just PUBLISHED: playable, switched on, and not in the
 * list (by file) before this save. Items that were already there, switched back
 * on, or reordered do not count as new — only a file the feed never had. Empty
 * unless the feed itself is on.
 */
export function newReels(prev: Doc, next: Doc): Item[] {
  if (next?.reels?.enabled !== true) return [];
  const had = new Set((prev?.reels?.items ?? []).map((i) => i.url));
  return (next.reels.items ?? []).filter((i) => playable(i) && !had.has(i.url));
}

/** The notification for them: one reel names itself, several are counted. */
export function reelNotice(
  fresh: Item[],
  label: string,
  site: string,
): { title: string; body: string; imageUrl: string; mediaUrl: string; link: string } {
  const one = fresh.length === 1 ? fresh[0] : null;
  const name = label.trim() || 'Spotlight';
  return {
    title: (one?.title?.trim() || (one ? `New in ${name}` : `${fresh.length} new reels in ${name}`)).slice(0, 80),
    body: (one?.subtitle?.trim() || 'A new reel just landed. Tap to watch.').slice(0, 240),
    // A still in the notification itself, when the reel is a picture.
    imageUrl: one && one.kind === 'image' ? safeUrl(one.url) : '',
    mediaUrl: '',
    // Opens the Spotlight tab in the app and /spotlight on the web.
    link: `${site.replace(/\/$/, '')}/spotlight`,
  };
}

/** Send that notification to everyone, as the signed-in admin. False if it could not go. */
export async function announceReels(fresh: Item[], label: string): Promise<boolean> {
  try {
    const { firebaseApp } = await import('@/lib/firebase');
    const { getAuth, getIdToken } = await import('firebase/auth');
    const current = getAuth(await firebaseApp()).currentUser;
    if (!current) return false;
    const token = await getIdToken(current, true);
    const res = await fetch('/api/push/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ ...reelNotice(fresh, label, window.location.origin), audience: {} }),
    });
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean };
    return body.ok === true;
  } catch {
    return false;
  }
}
