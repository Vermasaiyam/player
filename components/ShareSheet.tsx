'use client';

import { useEffect, useState } from 'react';
import { usePlayer } from '@/store/player';
import Sheet from '@/components/Sheet';
import { renderShareCard, type ShareCardSpec } from '@/lib/shareCard';
import { shareCardImage, shareUrlFor } from '@/lib/shareClient';
import { shareText, shortTitle } from '@/lib/share';
import { shareQuote } from '@/lib/quotes';
import { thumbUrl } from '@/lib/format';
import { Spinner } from '@/components/icons';

/**
 * The Spotify-style share sheet: a rendered card (cover, name, the first songs,
 * the MEHFIL wordmark) and a Share button that hands the card, as a PNG, to the
 * OS share sheet — the web twin of the app's `showPlaylistShareSheet`.
 *
 * The card is rendered when the sheet opens, so the Share tap itself does no
 * async work before `navigator.share` (iOS only opens the sheet while the tap is
 * still live). Where a browser can't share files it falls back to the text
 * share; Copy link is always there.
 */
export default function ShareSheet() {
  const kind = usePlayer((s) => s.shareOpen);
  const set = usePlayer((s) => s.set);
  const listTitle = usePlayer((s) => s.listTitle);
  const tracks = usePlayer((s) => s.tracks);
  const index = usePlayer((s) => s.index);
  const listArt = usePlayer((s) => s.listArt);
  const user = usePlayer((s) => s.user);

  const [card, setCard] = useState<{ url: string; blob: Blob } | null>(null);
  const [busy, setBusy] = useState(false);

  const song = tracks[index];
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
            title: shortTitle(listTitle?.trim() || 'A playlist'),
            subtitle: `Playlist · ${user?.name ?? 'Mehfil'}`,
            cover: listArt ?? (tracks[0]?.id ? thumbUrl(tracks[0].id) : null),
            songs: tracks.map((t) => ({ id: t.id, title: t.title ?? t.query, artist: t.artist })),
            footer: `${tracks.length} ${tracks.length === 1 ? 'song' : 'songs'}`,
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
  }, [kind, listTitle, index, tracks.length, listArt, user?.name]);

  const close = () => set({ shareOpen: null });

  const textShare = () =>
    shareText({
      kind: kind ?? 'playlist',
      url: shareUrlFor(kind ?? 'playlist'),
      listTitle,
      count: tracks.length,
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
      subtitle={kind === 'app' ? 'Mehfil' : kind === 'song' ? song?.title : listTitle || undefined}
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
