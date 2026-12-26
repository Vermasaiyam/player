import type { Metadata } from 'next';
import {
  CATALOG_ARTISTS,
  CATALOG_SONGS,
  type CatalogArtist,
  type CatalogSong,
  type CatalogTrack,
} from '@/lib/catalogData';
import { SITE_NAME } from '@/lib/site';

/**
 * Registry for the SEO pilot's song/artist pages — the same shape as
 * `lib/pages.ts`, for the same reason: `app/sitemap.ts` and each route's own
 * `generateMetadata` have to agree, or a page is indexed as the homepage (see
 * `lib/pages.ts`'s big comment) instead of ranking on its own.
 *
 * Unlike `lib/pages.ts`, this file DOES import `lib/catalogData` and
 * `lib/site` normally: `npm test` runs under
 * `node --import ./tools/alias.mjs --test`, and that import already teaches
 * plain `node` to resolve `@/...` and extensionless siblings — pages.ts's
 * "no relative imports" rule predates that and is not a constraint here.
 *
 * This is a 50+20 PILOT, not a framework for the whole catalogue: no
 * cross-referencing by id, no refresh scheduling — see
 * tools/catalog/build.ts for how the snapshot is made and refreshed.
 */

export { CATALOG_ARTISTS, CATALOG_SONGS };
export type { CatalogArtist, CatalogSong, CatalogTrack };

export function findSong(slug: string): CatalogSong | undefined {
  return CATALOG_SONGS.find((s) => s.slug === slug);
}

export function findArtist(slug: string): CatalogArtist | undefined {
  return CATALOG_ARTISTS.find((a) => a.slug === slug);
}

/** A song already in the catalogue with this exact title+artist, if any —
 *  so an artist's track list can link straight to its own `/song/<slug>`
 *  page instead of a home-page index fallback. */
export function findSongByTitleArtist(title: string, artist: string): CatalogSong | undefined {
  const key = `${title.trim().toLowerCase()}::${artist.trim().toLowerCase()}`;
  return CATALOG_SONGS.find((s) => `${s.title.trim().toLowerCase()}::${s.artist.trim().toLowerCase()}` === key);
}

/** Trims `s` to at most `max` characters, with an ellipsis if it had to. */
function clip(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

const TITLE_MAX = 60 - ` · ${SITE_NAME}`.length; // mirrors lib/pages.test.mts's render check

export function songMeta(slug: string): Metadata {
  const song = findSong(slug);
  if (!song) throw new Error(`No catalogue song for ${slug}`);

  const path = `/song/${song.slug}`;
  const title = clip(`${song.title} by ${song.artist}`, TITLE_MAX);
  const description = clip(
    `Listen to "${song.title}" by ${song.artist} free on Mehfil — no account, no ads between songs, works on any device.`,
    160,
  );

  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: 'music.song',
      siteName: SITE_NAME,
      title: `${title} · ${SITE_NAME}`,
      description,
      url: path,
      ...(song.image ? { images: [{ url: song.image }] } : {}),
      locale: 'en_IN',
    },
    twitter: {
      card: song.image ? 'summary_large_image' : 'summary',
      title: `${title} · ${SITE_NAME}`,
      description,
    },
  };
}

export function artistMeta(slug: string): Metadata {
  const artist = findArtist(slug);
  if (!artist) throw new Error(`No catalogue artist for ${slug}`);

  const path = `/artist/${artist.slug}`;
  const title = clip(`${artist.name} — songs, free on Mehfil`, TITLE_MAX);
  const description = clip(
    `Play ${artist.name}'s songs free on Mehfil — no account, no ads between tracks, works on any device.`,
    160,
  );

  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: 'profile',
      siteName: SITE_NAME,
      title: `${title} · ${SITE_NAME}`,
      description,
      url: path,
      ...(artist.image ? { images: [{ url: artist.image }] } : {}),
      locale: 'en_IN',
    },
    twitter: {
      card: artist.image ? 'summary_large_image' : 'summary',
      title: `${title} · ${SITE_NAME}`,
      description,
    },
  };
}

/** `MM:SS`, for a track list a crawler and a person can both read. */
export function formatSeconds(seconds?: number): string | null {
  if (!seconds || seconds <= 0) return null;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
