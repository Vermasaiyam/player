'use client';

import { useEffect, useState } from 'react';
import { searchSaavnClient } from '@/lib/saavnSearchClient';

/**
 * A real cover for an artist that has none yet — a song's art stands in for
 * the artist, from a quick JioSaavn search. Cached for the page's life, so the
 * seed artists are not refetched every render. Shared by the artist circles,
 * the Daily Mixes and the Recommended playlists (its genre's lead artist), so
 * a fresh home is covers rather than letter tiles. Mirrors the app's
 * withArtistArt.
 */
const cache = new Map<string, string | undefined>();
const inflight = new Map<string, Promise<string | undefined>>();

export function artistArt(name: string): Promise<string | undefined> {
  const key = name.trim().toLowerCase();
  if (!key) return Promise.resolve(undefined);
  if (cache.has(key)) return Promise.resolve(cache.get(key));
  const have = inflight.get(key);
  if (have) return have;
  const p = searchSaavnClient(name.trim())
    .then((hits) => hits.find((h) => h.image)?.image)
    .catch(() => undefined)
    .then((art) => {
      cache.set(key, art);
      inflight.delete(key);
      return art;
    });
  inflight.set(key, p);
  return p;
}

/** Covers for these names, filled in as they arrive; missing until then. */
export function useArtistArt(names: string[]): Record<string, string | undefined> {
  const [arts, setArts] = useState<Record<string, string | undefined>>({});
  const key = names.join('|');
  useEffect(() => {
    let live = true;
    for (const name of names) {
      void artistArt(name).then((art) => {
        if (live && art) setArts((cur) => (cur[name] === art ? cur : { ...cur, [name]: art }));
      });
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return arts;
}
