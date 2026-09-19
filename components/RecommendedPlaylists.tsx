'use client';

import { useMemo } from 'react';
import { usePlayer } from '@/store/player';
import { usePhone } from '@/lib/useDesktop';
import { genresFor } from '@/lib/tasteGenres';
import { market } from '@/lib/market';
import { coverArtists, fnv1a, recGenreOrder, recPlaylistId, recPlaylistTitle } from '@/lib/dailyMix';
import { openRecPlaylist, saveRecPlaylist } from '@/lib/actions';
import { useArtistArt } from '@/lib/artistArt';
import AutoPlaylistRow, { type AutoTile } from '@/components/AutoPlaylistRow';

/**
 * Recommended playlists — auto-made playlists, one per GENRE ("Best of
 * Punjabi"), for every listener: the genres picked in onboarding lead, the
 * rest follow, so there is always a full row. A different section from the
 * per-artist Daily Mixes. Songs come from the genre's lead artists searched
 * side by side when a playlist is opened; tapping opens the playlist screen,
 * listening (or the +) saves it — see AutoPlaylistRow.
 */
export default function RecommendedPlaylists({ limit = 8, vertical = false }: { limit?: number; vertical?: boolean }) {
  const taste = usePlayer((s) => s.taste);
  const library = usePlayer((s) => s.library);
  const phone = usePhone();

  const genres = useMemo(() => recGenreOrder(taste?.genres ?? [], genresFor(market())).slice(0, limit), [taste, limit]);
  // A cover per genre — a lead artist's, no two genres sharing one — filled
  // in after the row shows.
  const leads = useMemo(() => coverArtists(genres), [genres]);
  const covers = useArtistArt(leads.filter(Boolean));
  const tiles = useMemo<AutoTile[]>(
    () =>
      genres.map((g, i) => ({
        key: recPlaylistId(g.id),
        name: recPlaylistTitle(g.label),
        badge: 'Made for you',
        glyph: g.emoji,
        hue: fnv1a(g.id) % 360,
        art: leads[i] ? covers[leads[i]] : undefined,
      })),
    [genres, leads, covers],
  );
  const savedKeys = useMemo(() => new Set(library.map((l) => l.list)), [library]);
  const byKey = (key: string) => genres.find((g) => recPlaylistId(g.id) === key);

  return (
    <AutoPlaylistRow
      title="Recommended playlists"
      tiles={tiles}
      savedKeys={savedKeys}
      wide
      vertical={vertical}
      // On a phone the stacked grid shows five, then "N more" — a wide window
      // has room for the whole set.
      collapsedCount={vertical && phone ? 5 : undefined}
      onOpen={async (t) => {
        const g = byKey(t.key);
        return g ? openRecPlaylist(g) : false;
      }}
      onSave={async (t) => {
        const g = byKey(t.key);
        return g ? saveRecPlaylist(g) : false;
      }}
    />
  );
}
