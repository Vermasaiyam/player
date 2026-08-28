'use client';

import { useEffect, useState } from 'react';
import { usePlayer } from '@/store/player';
import Sheet from '@/components/Sheet';
import { renderShareCard, type ShareCardSpec } from '@/lib/shareCard';
import { shareCardImage, shareUrlFor, songShareUrl, listShareUrl } from '@/lib/shareClient';
import { shareText, shortTitle } from '@/lib/share';
import { shareQuote } from '@/lib/quotes';
import { thumbUrl } from '@/lib/format';
import { isOwnList } from '@/lib/ownLists';
import { songsForList } from '@/components/HomeShelves';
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
  const listTitle = usePlayer((s) => s.listTitle);
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const listArt = usePlayer((s) => s.listArt);
  const user = usePlayer((s) => s.user);

  const [card, setCard] = useState<{ url: string; blob: Blob } | null>(null);
  const [busy, setBusy] = useState(false);

  // Song to share: the explicit one, else what's playing.
  const song = shareSong ?? tracks[index];

  // List to share: the explicit one, else the playing queue.
  const listName = shareList ? shareList.name ?? shareList.title : listTitle?.trim() || 'A playlist';
  const listSongs = shareList
    ? songsForList(shareList.list, shareList, [])
    : tracks.map((t) => ({ id: t.id, title: t.title ?? t.query, artist: t.artist, art: t.art }));
  const listCount = shareList ? shareList.count || listSongs.length : tracks.length;
  const listCover =
    listArt && !shareList ? listArt : listSongs[0]?.id ? thumbUrl(listSongs[0].id) : null;
  const owner = shareList && !isOwnList(shareList) ? 'Mehfil' : user?.name ?? 'Mehfil';

  const spec: ShareCardSpec | null = !kind
    ? null
    : kind === 'app'
      ? { kind, title: 'Mehfil', subtitle: '', cover: null, songs: [], footer: '' }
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

  // Render the card whenever the sheet opens (or what it shows changes). The
  // object URL is revoked on cleanup so a re-render doesn't leak blobs.
  useEffect(() => {
    if (!spec) {
      setCard(null);
      return;
    }
    let live = true;
    let made: { url: string; blob: Blob } | null = null;
    void renderShareCard(spec).then((r) => {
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
  }, [kind, shareSong?.id, shareList?.list, listTitle, index, tracks.length, listArt, user?.name]);

  const close = () => set({ shareOpen: null, shareSong: null, shareList: null });

  const shareLink = () => {
    if (kind === 'app') return shareUrlFor('app');
    if (kind === 'song') return songShareUrl(song?.id);
    if (shareList) return listShareUrl(shareList) ?? shareUrlFor('playlist');
    return shareUrlFor('playlist');
  };

  const textShare = () =>
    shareText({
      kind: kind ?? 'playlist',
      url: shareLink(),
      listTitle: listName,
      count: listCount,
      song: song?.title,
      artist: song?.artist,
      quote: shareQuote(),
    });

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
      subtitle={kind === 'app' ? 'Mehfil' : kind === 'song' ? song?.title : listName}
    >
      <div className="flex flex-col items-center gap-5 px-2 pb-2">
        <div className="grid min-h-[180px] w-full place-items-center">
          {card ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={card.url}
              alt="Share card preview"
              className="w-full max-w-[320px] rounded-2xl shadow-lift"
            />
          ) : (
            <Spinner className="text-2xl text-cream-500" />
          )}
        </div>

        <button
          type="button"
          onClick={() => void doShare()}
          disabled={busy}
          className="flex w-full max-w-[320px] items-center justify-center gap-2 rounded-full bg-gold-400 px-5 py-3 font-semibold text-ink-900 transition hover:brightness-105 active:scale-[0.98] disabled:opacity-50"
        >
          {busy ? <Spinner className="text-[0.9375rem]" /> : null}
          {busy ? 'Preparing…' : 'Share'}
        </button>
      </div>
    </Sheet>
  );
}
