'use client';

import { useEffect, useState } from 'react';
import type { Market } from '@/lib/market';
import { localThemes, type Theme } from '@/lib/regionThemes';

export { localThemes, type Theme };

/**
 * LOCAL TASTE FROM THE IP, WITHOUT ASKING.
 *
 * `/api/region` returns the visitor's country and state (from Vercel's edge
 * headers; no permission, nothing stored). In India the state says which music
 * is local: Punjab → Punjabi, Tamil Nadu → Tamil, and so on. The catalogue only
 * carries English and the sixteen Indian-language charts, so those are the
 * shelves we can honestly fill. Mirrors the app's lib/services/region.dart.
 */
export type Region = { country: string; region: string; city?: string; themes?: Theme[] };

/** ISO 3166-2:IN state codes → the chart language that is local there. */
export const STATE_LANGUAGE: Record<string, string> = {
  PB: 'punjabi', TN: 'tamil', KL: 'malayalam', KA: 'kannada', TG: 'telugu', AP: 'telugu',
  MH: 'marathi', GJ: 'gujarati', WB: 'bengali', OD: 'odia', OR: 'odia', AS: 'assamese',
  BR: 'bhojpuri', JH: 'bhojpuri', RJ: 'rajasthani', HR: 'haryanvi',
};

/**
 * The EXTRA chart shelves to show: local language first, then Hindi across
 * India, then English — up to three, never repeating the language the main
 * shelf already shows, so a brand-new home is full instead of one row.
 */
export function localLanguages(r: Region | null, m: Market, main: string | null): string[] {
  const local = r?.country === 'IN' ? STATE_LANGUAGE[r.region] : undefined;
  const wanted = m === 'global' ? ['english'] : [local, 'hindi', 'english'];
  const out: string[] = [];
  for (const l of wanted) if (l && l !== main && !out.includes(l)) out.push(l);
  return out.slice(0, 3);
}

export function languageTitle(l: string): string {
  return `Top ${l[0].toUpperCase()}${l.slice(1)} songs`;
}

const KEY = 'mehfil.region';

/** The visitor's region, or null until known (or if it cannot be told). */
export function useRegion(): Region | null {
  const [r, setR] = useState<Region | null>(null);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved) setR(JSON.parse(saved) as Region);
    } catch {}
    let live = true;
    let last = 0;
    const ask = () => {
      last = Date.now();
      fetch('/api/region', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((j: Region | null) => {
          if (!live || !j) return;
          setR(j);
          try {
            localStorage.setItem(KEY, JSON.stringify(j));
          } catch {}
        })
        .catch(() => {});
    };
    ask();
    // A traveller who comes back to an open tab gets the new place's shelves.
    const onShow = () => {
      if (document.visibilityState === 'visible' && Date.now() - last > 30 * 60 * 1000) ask();
    };
    document.addEventListener('visibilitychange', onShow);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', onShow);
    };
  }, []);
  return r;
}
