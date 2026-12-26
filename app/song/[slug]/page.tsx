import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import CatalogShell from '@/app/_catalog/CatalogShell';
import { CATALOG_SONGS, findSong, formatSeconds, songMeta } from '@/lib/catalog';
import { SITE_SEARCH_NAME, absolute } from '@/lib/site';

/**
 * One of the SEO pilot's 50 song pages — see tools/catalog/build.ts and
 * CONTEXT.md for what this pilot is and is not. Real per-song metadata is the
 * whole point (lib/catalog.ts's songMeta); the player itself still has no
 * per-song route, so "Play" hands off to `/?play=<slug>` (app/page.tsx reads
 * it once on mount).
 */

export const dynamicParams = false;

export function generateStaticParams() {
  return CATALOG_SONGS.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  return songMeta((await params).slug);
}

export default async function SongPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const song = findSong(slug);
  if (!song) notFound();

  const path = `/song/${song.slug}`;
  const duration = formatSeconds(song.seconds);

  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: SITE_SEARCH_NAME, item: absolute('/') },
          { '@type': 'ListItem', position: 2, name: song.title, item: absolute(path) },
        ],
      },
      {
        '@type': 'MusicRecording',
        name: song.title,
        byArtist: { '@type': 'MusicGroup', name: song.artist },
        ...(song.seconds ? { duration: `PT${song.seconds}S` } : {}),
        ...(song.image ? { image: song.image } : {}),
        url: absolute(path),
      },
    ],
  };

  return (
    <CatalogShell
      eyebrow="Song"
      heading={song.title}
      lede={`By ${song.artist}. Free on ${SITE_SEARCH_NAME} — no account, no ads between songs.`}
      schema={schema}
    >
      <div className="card-3d">
        <div className="glass-strong flex flex-col items-center gap-5 rounded-2xl p-6 text-center sm:p-8">
          {song.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={song.image}
              alt=""
              width={160}
              height={160}
              className="h-40 w-40 rounded-xl object-cover shadow-lg shadow-black/30"
            />
          ) : null}
          <div>
            <p className="font-display text-[1.375rem] leading-snug text-cream-50">{song.title}</p>
            <p className="mt-1 text-[0.8125rem] text-cream-300">{song.artist}</p>
            {duration ? (
              <p className="mt-1 text-[0.75rem] text-cream-600">{duration}</p>
            ) : null}
          </div>
          <a
            href={`/?play=${encodeURIComponent(song.slug)}`}
            className="inline-flex items-center gap-2 rounded-full bg-cream-50 px-6 py-3 text-[0.8125rem] font-semibold text-ink-900 transition hover:bg-white active:scale-[0.98]"
          >
            Play on {SITE_SEARCH_NAME}
          </a>
        </div>
      </div>
    </CatalogShell>
  );
}
