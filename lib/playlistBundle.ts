'use client';

import { isOwnList } from '@/lib/ownLists';
import { toast } from '@/lib/toast';
import { copy } from '@/lib/shareClient';
import { likedSongs, usePlayer, type OwnTrack, type SavedList } from '@/store/player';

/**
 * Share the listener's Liked Songs as a playlist — one link that carries every
 * liked song, so opening it recreates them in the recipient's library (as a
 * "Liked Songs" playlist). Treats Liked like any own list: it rides the same
 * bundle transport as "Share all". Signed in gives a short `?s=` link; otherwise
 * the self-contained `?bundle=` one.
 */
export async function shareLikedSongs(): Promise<void> {
  const st = usePlayer.getState();
  const liked = likedSongs(st.songs);
  if (!liked.length) {
    toast('Like a few songs first, then share them.', 'info');
    return;
  }
  const list: SavedList = {
    list: 'mehfil:liked-share',
    title: 'Liked Songs',
    count: liked.length,
    savedAt: Date.now(),
    source: 'own',
    tracks: liked.map((e): OwnTrack => ({
      id: e.v,
      title: e.t,
      ...(e.a ? { artist: e.a } : {}),
      ...(e.u ? { art: e.u } : {}),
    })),
  };
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const url = await buildShareAllUrl(origin, [list]);
  try {
    if (typeof navigator !== 'undefined' && navigator.share) {
      await navigator.share({ title: 'My Liked Songs on Mehfil', url });
      return;
    }
  } catch {
    /* the reader dismissed the share sheet, or it isn't available — copy instead */
  }
  const ok = await copy(url);
  toast(
    ok ? 'Link copied — whoever opens it gets your liked songs.' : url,
    ok ? 'ok' : 'info',
  );
}

/**
 * Sharing the WHOLE library in one link — the recipient opens it and copies
 * every playlist in one go. Self-contained: the link carries the data itself
 * (no server), base64url in a `?bundle=` query the website and the app both
 * read, in the same format (see the app's services/playlist_bundle.dart).
 *
 * A source list (opened from a URL) travels as its URL; a list the sender BUILT
 * (own / Mixes) travels with its songs, since there is no source to re-read.
 */

type Row = [string, string, string]; // [videoId, title, artist]
type Entry = { t: string; u?: string; o?: Row[] };

function b64urlEncode(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(s: string): string {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodePlaylistBundle(lists: SavedList[], maxTracks = 100): string {
  const out: Entry[] = [];
  for (const e of lists) {
    const title = e.name || e.title;
    if (e.list.startsWith('http')) {
      out.push({ t: title, u: e.list });
    } else {
      const ts = (e.tracks ?? []).slice(0, maxTracks).map((t): Row => [t.id ?? '', t.title, t.artist ?? '']);
      if (!ts.length) continue; // an empty local list carries nothing useful
      out.push({ t: title, o: ts });
    }
  }
  return b64urlEncode(JSON.stringify({ v: 1, l: out }));
}

export type BundleList = { title: string; url?: string; tracks: OwnTrack[] };

export function decodePlaylistBundle(b64: string): BundleList[] {
  try {
    const m = JSON.parse(b64urlDecode(b64)) as { l?: Entry[] };
    const out: BundleList[] = [];
    for (const e of m.l ?? []) {
      const title = e.t || 'Playlist';
      if (e.u) {
        out.push({ title, url: e.u, tracks: [] });
      } else if (Array.isArray(e.o)) {
        const tracks: OwnTrack[] = e.o
          .filter((r) => Array.isArray(r) && r.length > 0)
          .map((r) => ({ id: r[0] || undefined, title: r[1] ?? 'Unknown', artist: r[2] || undefined }));
        out.push({ title, tracks });
      }
    }
    return out;
  } catch {
    return [];
  }
}

/** The self-contained (long) link, carrying every playlist inline. */
export function buildInlineShareUrl(origin: string, lists: SavedList[]): string {
  return `${origin.replace(/\/+$/, '')}/?bundle=${encodePlaylistBundle(lists)}`;
}

const SHARE_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789'; // no look-alikes

/**
 * The share link. Signed in, the bundle is stored under a short random code and
 * the link is `?s=code` (short and tidy); otherwise it falls back to the
 * self-contained `?bundle=` link — long, but needs no account. Firestore is
 * imported lazily so this page's bundle doesn't pull it in for everyone.
 */
export async function buildShareAllUrl(origin: string, lists: SavedList[]): Promise<string> {
  const base = origin.replace(/\/+$/, '');
  const bundle = encodePlaylistBundle(lists);
  try {
    const uid = usePlayer.getState().user?.uid;
    if (uid) {
      const [{ firestore }, mod] = await Promise.all([
        import('@/lib/sync'),
        import('firebase/firestore'),
      ]);
      const { db } = await firestore();
      let code = '';
      for (let i = 0; i < 9; i++) code += SHARE_ALPHABET[Math.floor(Math.random() * SHARE_ALPHABET.length)];
      await mod.setDoc(mod.doc(db, 'shares', code), { b: bundle, at: mod.serverTimestamp() });
      return `${base}/?s=${code}`;
    }
  } catch {
    /* not signed in, rules not deployed, offline — fall back to the inline link */
  }
  return `${base}/?bundle=${bundle}`;
}

/**
 * Handle a share link opened on the web: import every playlist it carries (a
 * short `?s=` code fetched from the account, or an inline `?bundle=`), clean the
 * query out of the address bar, and open the library. No-op when neither is set.
 */
export async function importSharedFromUrl(bundle: string | null, code: string | null): Promise<void> {
  if (!bundle && !code) return;
  const b = bundle ?? (code ? await fetchShareCode(code) : null);
  const n = b ? importPlaylistBundle(b) : 0;
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('bundle');
    url.searchParams.delete('s');
    window.history.replaceState(null, '', url.pathname + url.search);
  } catch {
    /* address bar just keeps the query — harmless */
  }
  toast(
    n > 0
      ? `${n} playlist${n === 1 ? '' : 's'} added to your library`
      : 'Those playlists are already in your library',
    'ok',
  );
  usePlayer.getState().set({ libraryOpen: true });
}

/** Fetch a shared bundle by its short code (`?s=`). */
export async function fetchShareCode(code: string): Promise<string | null> {
  try {
    const [{ firestore }, mod] = await Promise.all([
      import('@/lib/sync'),
      import('firebase/firestore'),
    ]);
    const { db } = await firestore();
    const snap = await mod.getDoc(mod.doc(db, 'shares', code));
    const b = snap.data()?.b;
    return typeof b === 'string' ? b : null;
  } catch {
    return null;
  }
}

/**
 * Import every playlist from a bundle into this library. Source lists are added
 * as reopenable references; own lists are recreated with their songs. Skips ones
 * already present. Returns how many were newly added.
 */
export function importPlaylistBundle(b64: string): number {
  const lists = decodePlaylistBundle(b64);
  if (!lists.length) return 0;
  const st = usePlayer.getState();
  const now = Date.now();
  let added = 0;
  const refs: SavedList[] = [];
  for (const b of lists) {
    if (b.url) {
      const have = st.library.some((l) => l.list === b.url) || refs.some((l) => l.list === b.url);
      if (have) continue;
      refs.push({ list: b.url, title: b.title, count: 0, savedAt: now, source: 'import' });
      added++;
    } else if (b.tracks.length) {
      // Don't duplicate a same-named own list on a repeat open of the link.
      if (st.library.some((l) => isOwnList(l) && (l.name || l.title) === b.title)) continue;
      const id = st.createOwnList(b.title);
      for (const t of b.tracks) st.addToOwnList(id, t);
      added++;
    }
  }
  if (refs.length) {
    usePlayer.getState().set({ library: [...usePlayer.getState().library, ...refs] });
  }
  return added;
}
