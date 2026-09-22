'use client';

import { useMemo } from 'react';
import { usePlayer } from '@/store/player';
import { artistCandidates } from '@/lib/artistCircles';
import { dailyMixId, fnv1a } from '@/lib/dailyMix';
import { openDailyMix, saveDailyMix } from '@/lib/actions';
import { artistSources } from '@/components/ArtistRow';
import { useMarket } from '@/lib/useMarket';
import { useArtistArt } from '@/lib/artistArt';
import AutoPlaylistRow, { type AutoTile } from '@/components/AutoPlaylistRow';

/**
 * Daily Mixes — a Spotify-style row of auto-made playlists, one per ARTIST,
 * for EVERY listener: a brand-new one gets mixes seeded from the genres, a
 * one-song listener from that song's artist, a regular from their habits — the
 * same artists, in the same order, as "Artists for you" (lib/artistCircles).
 * The songs are fetched when a mix is opened, in a day-stable order
 * (lib/dailyMix). Tapping opens the playlist screen; listening (or the +)
 * saves it — see AutoPlaylistRow. The Recommended playlists (per GENRE) are
 * the other, separate row.
 */
export default function DailyMixes() {
  const songs = usePlayer((s) => s.songs);
  const taste = usePlayer((s) => s.taste);
  const recentArtists = usePlayer((s) => s.recentArtists);
  const library = usePlayer((s) => s.library);
  const m = useMarket();

  const artists = useMemo(
    () => artistCandidates(artistSources(recentArtists, songs, taste, m), 6),
    [songs, taste, recentArtists, m],
  );
  // A seed artist has no cover of its own — borrow one from a song of theirs.
  const covers = useArtistArt(artists.filter((a) => !a.art).map((a) => a.name));
  const tiles = useMemo<AutoTile[]>(
    () =>
      artists.map((a, i) => ({
        key: dailyMixId(a.name),
        name: a.name,
        badge: `Daily Mix ${i + 1}`,
        art: a.art ?? covers[a.name],
        glyph: [...a.name.trim()][0]?.toUpperCase() ?? '♪',
        hue: fnv1a(a.name) % 360,
      })),
    [artists, covers],
  );
  const savedKeys = useMemo(() => new Set(library.map((l) => l.list)), [library]);

  return (
    <AutoPlaylistRow
      title="Daily Mixes"
      tiles={tiles}
      savedKeys={savedKeys}
      onOpen={(t) => openDailyMix(t.name)}
      onSave={(t) => saveDailyMix(t.name)}
    />
  );
}
