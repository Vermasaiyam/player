'use client';

import { useEffect, useState } from 'react';
import { searchSaavnClient } from '@/lib/saavnSearchClient';
import { ART_STORE_KEY, decodeArtStore, encodeArtStore } from '@/lib/artStore';

/**
 * A real cover for an artist that has none yet — a song's art stands in for
 * the artist, from a quick catalogue search. Shared by the artist circles, the
 * Daily Mixes and the Recommended playlists (its genre's lead artist), so a
 * fresh home is covers rather than letter tiles. Mirrors the app's
 * withArtistArt.
 *
 * ONLY A REAL COVER IS REMEMBERED, and it is remembered ACROSS VISITS. A search
 * that came back empty — offline for a moment, a request refused — used to be
 * stored as "this artist has no picture", and every tile that asked afterwards
 * got that answer until the page was reloaded. And even a good answer was
 * thrown away on navigation, so every visit depended on a fresh round of
 * searches all landing at once. Now a miss is not stored, and a hit is kept in
 * the browser so the next visit paints its covers immediately.
 */
const cache = new Map<string, string>();
const inflight = new Map<string, Promise<string | undefined>>();

let loaded = false;
function load() {
  if (loaded) return;
  loaded = true;
  try {
    for (const [k, v] of Object.entries(decodeArtStore(localStorage.getItem(ART_STORE_KEY)))) {
      if (!cache.has(k)) cache.set(k, v);
    }
  } catch {
    /* no store is only a slower first paint */
  }
}

// Write soon, not per cover: a home fills in a dozen within a second.
let saveTimer: ReturnType<typeof setTimeout> | undefined;
function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(ART_STORE_KEY, encodeArtStore(cache));
    } catch {
      /* private mode / full quota — the covers still work this visit */
    }
  }, 2000);
}

export function artistArt(name: string): Promise<string | undefined> {
  const key = name.trim().toLowerCase();
  if (!key) return Promise.resolve(undefined);
  load();
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  const have = inflight.get(key);
  if (have) return have;
  const p = searchSaavnClient(name.trim())
    .then((hits) => hits.find((h) => h.image)?.image)
    .catch(() => undefined)
    .then((art) => {
      if (art) {
        cache.set(key, art);
        saveSoon();
      }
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
