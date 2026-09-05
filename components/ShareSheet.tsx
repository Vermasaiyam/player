'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { likedSongs, usePlayer, type SavedList } from '@/store/player';
import Sheet from '@/components/Sheet';
import { QRCodeCanvas } from 'qrcode.react';

import { renderShareCard, type ShareCardSpec } from '@/lib/shareCard';
import { shareCardImage, shareUrlFor, songShareUrl, listShareUrl, copy } from '@/lib/shareClient';
import { shareText, shortTitle } from '@/lib/share';
import { shareQuote } from '@/lib/quotes';
import { thumbUrl } from '@/lib/format';
import { isOwnList } from '@/lib/ownLists';
import { songsForList } from '@/components/HomeShelves';
import { buildShareAllUrl } from '@/lib/playlistBundle';
import { SITE_URL } from '@/lib/site';
import { Spinner } from '@/components/icons';

/**
 * The Spotify-style share sheet: a rendered card (cover, name, the first songs,
 * the MEHFIL wordmark) and a Share button that hands the card, as a PNG, to the
 * OS share sheet — the web twin of the app's `showPlaylistShareSheet`.
 *
 * Shares whatever the opener pointed at: the playing song / list by default, or
 * a SPECIFIC one when `shareSong` / `shareList` is set (a row's "…" menu, the
 * playlist detail screen) — so it isn't tied to what happens to be playing.
 *
 * The card is rendered when the sheet opens, so the Share tap itself does no
 * async work before `navigator.share` (iOS only opens the sheet while the tap is
 * still live). Where a browser can't share files it falls back to the text share.
 */
export default function ShareSheet() {
  const kind = usePlayer((s) => s.shareOpen);
  const set = usePlayer((s) => s.set);
  const shareSong = usePlayer((s) => s.shareSong);
  const shareList = usePlayer((s) => s.shareList);
  const shareArtist = usePlayer((s) => s.shareArtist);
  const listTitle = usePlayer((s) => s.listTitle);
  const listId = usePlayer((s) => s.listId);
  const sourceUrl = usePlayer((s) => s.sourceUrl);
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const listArt = usePlayer((s) => s.listArt);
  const user = usePlayer((s) => s.user);
  const library = usePlayer((s) => s.library);
  const songsMap = usePlayer((s) => s.songs);
  const jamCode = usePlayer((s) => s.jam?.code ?? null);

  // Liked Songs, shared as a playlist (kind 'liked'): the card shows the liked
  // covers, and the link carries every liked song through the bundle transport.
  const liked = useMemo(() => likedSongs(songsMap), [songsMap]);
  const likedList: SavedList = useMemo(
    () => ({
      list: 'mehfil:liked-share',
      title: 'Liked Songs',
      count: liked.length,
      savedAt: Date.now(),
      source: 'own',
      tracks: liked.map((e) => ({
        id: e.v,
        title: e.t,
        ...(e.a ? { artist: e.a } : {}),
        ...(e.u ? { art: e.u } : {}),
      })),
    }),
    [liked],
  );

  const [card, setCard] = useState<{ url: string; blob: Blob } | null>(null);
  const [busy, setBusy] = useState(false);
  // A hidden QRCodeCanvas renders the jam join link; its pixels are read into
  // the share card so the QR is baked INTO the shared image (middle, code below).
  const qrRef = useRef<HTMLCanvasElement>(null);
  const [qrData, setQrData] = useState<string | null>(null);
  // Card (square) or Story (9:16) format. Reset whenever the sheet's subject
  // changes so reopening a different share doesn't stay stuck on story.
  const [format, setFormat] = useState<'card' | 'story'>('card');

  // Song to share: the explicit one, else what's playing.
  const song = shareSong ?? tracks[index];

  // List to share: the explicit one, else the playing queue.
  const listName = shareList ? shareList.name ?? shareList.title : listTitle?.trim() || 'A playlist';
  // When the list being shared is the one currently loaded, its real songs are
  // in the live queue — use those (with ids and art) so the card shows the cover
  // and rows even for a mix/imported list whose songs aren't in the index yet.
  const shareListActive =
    !!shareList &&
    (shareList.list === listId ||
      shareList.list === sourceUrl ||
      (tracks.length > 0 && !!listTitle && (shareList.name ?? shareList.title) === listTitle));
  const queueSongs = tracks.map((t) => ({
    id: t.id,
    title: t.title ?? t.query,
    artist: t.artist,
    art: t.art,
  }));
  const listSongs = shareList
    ? shareListActive && queueSongs.length
      ? queueSongs
      : songsForList(shareList.list, shareList, [])
    : queueSongs;
  const listCount = shareList ? shareList.count || listSongs.length : tracks.length;
  const listCover = listArt && !shareList
    ? listArt
    : listSongs[0]?.id
      ? thumbUrl(listSongs[0].id)
      : shareList?.seed // a mix's cover is its seed video, even before songs load
        ? thumbUrl(shareList.seed)
        : null;
  const owner = shareList && !isOwnList(shareList) ? 'Mehfil' : user?.name ?? 'Mehfil';

  // Every playlist you've saved, as a card — the first four named, one cover.
  const allCount = library.length;
  const allSongs = library
    .slice(0, 4)
    .map((l) => ({ id: undefined, title: l.name ?? l.title, artist: `${l.count} ${l.count === 1 ? 'song' : 'songs'}` }));
  const allCover =
    library[0] ? songsForList(library[0].list, library[0], [])[0]?.id ?? null : null;

  const spec: ShareCardSpec | null = !kind
    ? null
    : kind === 'app'
      ? { kind, title: 'Mehfil', subtitle: 'A quieter way to listen.', cover: '/icon-512.png', songs: [], footer: 'mehfilmusic.vercel.app' }
      : kind === 'jam'
        ? {
            kind,
            title: jamCode ?? '— — — —',
            subtitle: 'Scan the code, or enter it in Mehfil',
            cover: null,
            songs: [],
            footer: '',
            qr: qrData,
          }
        : kind === 'playlists'
          ? {
              kind,
              title: 'My playlists',
              subtitle: `${allCount} ${allCount === 1 ? 'playlist' : 'playlists'} on Mehfil`,
              cover: allCover ? thumbUrl(allCover) : null,
              songs: allSongs,
              footer: `${allCount} ${allCount === 1 ? 'playlist' : 'playlists'}`,
            }
          : kind === 'liked'
            ? {
                // The card renders playlist-style; the outer kind drives the link.
                kind: 'playlists' as const,
                title: 'Liked Songs',
                subtitle: `${liked.length} ${liked.length === 1 ? 'song' : 'songs'} on Mehfil`,
                cover: liked[0] ? (liked[0].u ?? thumbUrl(liked[0].v)) : null,
                songs: liked.slice(0, 4).map((e) => ({ id: e.v, title: e.t, artist: e.a })),
                footer: `${liked.length} ${liked.length === 1 ? 'song' : 'songs'}`,
              }
        : kind === 'artist'
            ? {
                // Renders playlist-style (cover, name, songs); outer kind drives the link.
                kind: 'playlists' as const,
                title: shortTitle(shareArtist?.name ?? 'Artist'),
                subtitle: 'Artist',
                cover: shareArtist?.cover ?? null,
                songs: (shareArtist?.songs ?? []).slice(0, 4),
                footer: 'Artist',
              }
        : kind === 'song'
            ? {
                kind,
                title: shortTitle(song?.title ?? 'This song'),
                subtitle: song?.artist ?? 'Playing on Mehfil',
                cover: song?.art ?? (song?.id ? thumbUrl(song.id) : null),
                songs: [],
                footer: 'Now playing',
              }
            : {
                kind,
                title: shortTitle(listName),
                subtitle: `Playlist · ${owner}`,
                cover: listCover,
                songs: listSongs.map((t) => ({ id: t.id, title: t.title, artist: t.artist })),
                footer: `${listCount} ${listCount === 1 ? 'song' : 'songs'}`,
              };

  // Story format re-renders the same subject on a 9:16 canvas (not for the
  // brand-only app/jam cards, which have no cover).
  const renderSpec: ShareCardSpec | null =
    spec && format === 'story' ? { ...spec, kind: 'story' } : spec;

  // Reset to the square card whenever the shared subject changes.
  useEffect(() => {
    setFormat('card');
  }, [kind, shareSong?.id, shareList?.list]);

  // Render the card whenever the sheet opens (or what it shows changes). The
  // object URL is revoked on cleanup so a re-render doesn't leak blobs.
  useEffect(() => {
    if (!renderSpec) {
      setCard(null);
      return;
    }
    let live = true;
    let made: { url: string; blob: Blob } | null = null;
    void renderShareCard(renderSpec).then((r) => {
      if (!live) {
        if (r) URL.revokeObjectURL(r.url);
        return;
      }
      made = r;
      setCard(r);
    });
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made.url);
    };
    // The spec is derived from these; re-render when any of them change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, format, shareSong?.id, shareList?.list, listTitle, index, tracks.length, listArt, user?.name, jamCode, qrData, allCount, liked.length]);

  // The link to send, computed up front (the share-all bundle needs an async
  // build) so the Share tap does no async work before navigator.share.
  const [link, setLink] = useState('');
  useEffect(() => {
    let live = true;
    void (async () => {
      let u = '';
      if (kind === 'jam') u = jamCode ? `${SITE_URL}/?jam=${jamCode}` : SITE_URL;
      else if (kind === 'playlists')
        u = await buildShareAllUrl(typeof window !== 'undefined' ? window.location.origin : '', library);
      else if (kind === 'liked')
        u = await buildShareAllUrl(typeof window !== 'undefined' ? window.location.origin : '', [likedList]);
      else if (kind === 'app') u = shareUrlFor('app');
      else if (kind === 'artist')
        u = `${SITE_URL}/?artist=${encodeURIComponent(shareArtist?.name ?? '')}`;
      else if (kind === 'song') u = songShareUrl(song?.id);
      else if (shareList) u = listShareUrl(shareList) ?? shareUrlFor('playlist');
      else if (kind) u = shareUrlFor('playlist');
      if (live) setLink(u);
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, jamCode, shareList?.list, song?.id, allCount, liked.length, shareArtist?.name]);

  // Read the hidden QR canvas into a data-URL for the card. The QRCodeCanvas is a
  // child, so its draw effect has already run when this parent effect fires.
  useEffect(() => {
    if (kind !== 'jam' || !link) {
      setQrData(null);
      return;
    }
    try {
      setQrData(qrRef.current?.toDataURL('image/png') ?? null);
    } catch {
      setQrData(null);
    }
  }, [kind, link]);

  const close = () => set({ shareOpen: null, shareSong: null, shareList: null, shareArtist: null });

  const [copied, setCopied] = useState(false);
  const doCopy = async () => {
    if (!link) return;
    const ok = await copy(link);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }
  };

  const textShare = () => {
    if (kind === 'jam') {
      return {
        title: 'Join my Mehfil jam',
        text: `🎧 Listen together on Mehfil — join my jam with code ${jamCode ?? ''}.`,
        url: link,
      };
    }
    if (kind === 'playlists') {
      return {
        title: 'My Mehfil playlists',
        text: `🎶 My ${allCount} Mehfil playlist${allCount === 1 ? '' : 's'} — open this to copy them all in one go.`,
        url: link,
      };
    }
    if (kind === 'liked') {
      return {
        title: 'My Liked Songs on Mehfil',
        text: `❤️ My ${liked.length} liked song${liked.length === 1 ? '' : 's'} — open this to get them all.`,
        url: link,
      };
    }
    return shareText({
      kind: kind === 'song' ? 'song' : kind === 'app' ? 'app' : 'playlist',
      url: link,
      listTitle: listName,
      count: listCount,
      song: song?.title,
      artist: song?.artist,
      quote: shareQuote(),
    });
  };

  const doShare = async () => {
    if (!kind || busy) return;
    setBusy(true);
    try {
      if (card) await shareCardImage(card.blob, textShare(), kind);
      else {
        const { performShare } = await import('@/lib/shareClient');
        await performShare(textShare(), kind);
      }
      close();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={!!kind}
      onClose={close}
      title="Share"
      subtitle={
        kind === 'app'
          ? 'Mehfil'
          : kind === 'jam'
            ? 'Jam'
            : kind === 'playlists'
              ? 'My playlists'
              : kind === 'song'
                ? song?.title
                : listName
      }
    >
      <div className="flex flex-col items-center gap-5 px-2 pb-2">
        {kind && (
          <div className="flex gap-1.5 rounded-full bg-white/[0.06] p-1">
            {(['card', 'story'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFormat(f)}
                aria-pressed={format === f}
                className={`rounded-full px-4 py-1.5 text-[0.8125rem] font-medium capitalize transition ${
                  format === f ? 'bg-gold-400 text-ink-900' : 'text-cream-200 hover:text-cream-50'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        )}
        <div className="grid min-h-[180px] w-full place-items-center">
          {card ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={card.url}
              alt="Share card preview"
              className="max-h-[52vh] w-full max-w-[320px] rounded-2xl object-contain shadow-lift"
            />
          ) : (
            <Spinner className="text-2xl text-cream-500" />
          )}
        </div>

        {/* The jam join link as a QR, rendered off-screen and read into the card
            so it's baked into the shared image (middle, code below). */}
        {kind === 'jam' && link && (
          <QRCodeCanvas ref={qrRef} value={link} size={360} marginSize={0} level="M" className="hidden" />
        )}

        <button
          type="button"
          onClick={() => void doShare()}
          disabled={busy}
          className="flex w-full max-w-[320px] items-center justify-center gap-2 rounded-full bg-gold-400 px-5 py-3 font-semibold text-ink-900 transition hover:brightness-105 active:scale-[0.98] disabled:opacity-50"
        >
          {busy ? <Spinner className="text-[0.9375rem]" /> : null}
          {busy ? 'Preparing…' : 'Share'}
        </button>

        <button
          type="button"
          onClick={() => void doCopy()}
          disabled={!link}
          className="flex w-full max-w-[320px] items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium text-cream-200 transition hover:text-cream-50 disabled:opacity-40"
        >
          {copied ? 'Link copied' : 'Copy link'}
        </button>
      </div>
    </Sheet>
  );
}
