'use client';

import { useMemo } from 'react';
import { recentSongs, usePlayer } from '@/store/player';
import { usePhone } from '@/lib/useDesktop';
import { genresFor, genresFromArtists } from '@/lib/tasteGenres';
import { useMarket } from '@/lib/useMarket';
import { coverArtists, fnv1a, recGenreOrder, recPlaylistId, recPlaylistTitle } from '@/lib/dailyMix';
import { openRecPlaylist, saveRecPlaylist } from '@/lib/actions';
import { useArtistArt } from '@/lib/artistArt';
import AutoPlaylistRow, { type AutoTile } from '@/components/AutoPlaylistRow';

/**
 * Recommended playlists — auto-made playlists, one per GENRE ("Best of
 * Punjabi"), for every listener. THREE TIERS, in this order: the genres picked
 * in onboarding, then the genres the listener's actual PLAYS imply (so
 * somebody who skipped the wizard and plays nothing but hip-hop stops being
 * shown Global Pop first), then the rest in the market's order, so there is
 * always a full row. A different section from the per-artist Daily Mixes. Songs come from the genre's lead artists searched
 * side by side when a playlist is opened; tapping opens the playlist screen,
 * listening (or the +) saves it — see AutoPlaylistRow.
 */
export default function RecommendedPlaylists({ limit = 8, vertical = false }: { limit?: number; vertical?: boolean }) {
  const taste = usePlayer((s) => s.taste);
  const library = usePlayer((s) => s.library);
  const songs = usePlayer((s) => s.songs);
  const phone = usePhone();
  const m = useMarket();

  const genres = useMemo(() => {
    // Picked beats played: a genre they ticked is a statement, a genre their
    // plays imply is only evidence. Deduped, because recGenreOrder would
    // otherwise show a genre that is in both lists twice.
    const played = genresFromArtists(recentSongs(songs).map((e) => e.a ?? ''));
    const lead = [...new Set([...(taste?.genres ?? []), ...played])];
    return recGenreOrder(lead, genresFor(m)).slice(0, limit);
  }, [taste, songs, limit, m]);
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
