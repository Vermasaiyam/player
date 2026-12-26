import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import CatalogShell from '@/app/_catalog/CatalogShell';
import { CATALOG_ARTISTS, artistMeta, findArtist, findSongByTitleArtist, formatSeconds } from '@/lib/catalog';
import { SITE_SEARCH_NAME, absolute } from '@/lib/site';

/**
 * One of the SEO pilot's 20 artist pages — see tools/catalog/build.ts and
 * CONTEXT.md. Each song in the track list links to its own `/song/<slug>`
 * play link when that exact song is also in CATALOG_SONGS, else to this
 * artist's queue at that song's index — see app/page.tsx for both params.
 */

export const dynamicParams = false;

export function generateStaticParams() {
  return CATALOG_ARTISTS.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  return artistMeta((await params).slug);
}

export default async function ArtistPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const artist = findArtist(slug);
  if (!artist) notFound();

  const path = `/artist/${artist.slug}`;

  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: SITE_SEARCH_NAME, item: absolute('/') },
          { '@type': 'ListItem', position: 2, name: artist.name, item: absolute(path) },
        ],
      },
      {
        '@type': 'MusicGroup',
        name: artist.name,
        ...(artist.image ? { image: artist.image } : {}),
        url: absolute(path),
        track: artist.songs.map((s) => ({ '@type': 'MusicRecording', name: s.title })),
      },
    ],
  };

  return (
    <CatalogShell
      eyebrow="Artist"
      heading={artist.name}
      lede={`${artist.songs.length} songs, free on ${SITE_SEARCH_NAME} — no account, no ads between tracks.`}
      schema={schema}
    >
      <div className="card-3d">
        <div className="glass-strong flex flex-col items-center gap-4 rounded-2xl p-6 text-center sm:p-8">
          {artist.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={artist.image}
              alt=""
              width={120}
              height={120}
              className="h-28 w-28 rounded-full object-cover shadow-lg shadow-black/30"
            />
          ) : null}
          <a
            href={`/?playArtist=${encodeURIComponent(artist.slug)}`}
            className="inline-flex items-center gap-2 rounded-full bg-cream-50 px-6 py-3 text-[0.8125rem] font-semibold text-ink-900 transition hover:bg-white active:scale-[0.98]"
          >
            Play all on {SITE_SEARCH_NAME}
          </a>
        </div>
      </div>

      <section aria-labelledby="songs-h">
        <h2
          id="songs-h"
          className="text-balance font-display text-[1.5rem] leading-snug text-cream-50 sm:text-[1.75rem]"
        >
          Top songs
        </h2>
        <ol className="mt-4 flex flex-col gap-1">
          {artist.songs.map((song, i) => {
            const own = findSongByTitleArtist(song.title, song.artist);
            const href = own
              ? `/?play=${encodeURIComponent(own.slug)}`
              : `/?playArtist=${encodeURIComponent(artist.slug)}&playIndex=${i}`;
            const duration = formatSeconds(song.seconds);
            return (
              <li key={`${song.title}-${i}`} className="border-t border-white/[0.06] first:border-t-0">
                <a
                  href={href}
                  className="flex items-center justify-between gap-4 py-3 text-[0.875rem] text-cream-100 transition hover:text-cream-50"
                >
                  <span className="truncate">
                    <span className="mr-3 text-cream-600">{i + 1}</span>
                    {song.title}
                  </span>
                  {duration ? (
                    <span className="shrink-0 text-[0.75rem] text-cream-600">{duration}</span>
                  ) : null}
                </a>
              </li>
            );
          })}
        </ol>
      </section>
    </CatalogShell>
  );
}
