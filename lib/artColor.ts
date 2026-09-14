'use client';

import { useEffect, useState } from 'react';

/**
 * The colour a song's artwork paints the lyrics with — the cover's average
 * hue, deepened until white text sits comfortably on it. Read once per image
 * (a 16×16 draw on a canvas) and kept for the page's life. Mirrors the app's
 * ArtColor; the fallback is the app's warm brown.
 */
export const FALLBACK_TONE = '#3a2f1e';

/** Average colour → a deep, readable tone (pure; tested). */
export function toneFromRgb(r: number, g: number, b: number): string {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    else if (max === gn) h = ((bn - rn) / d + 2) / 6;
    else h = ((rn - gn) / d + 4) / 6;
  }
  const sat = Math.min(0.72, Math.max(0.28, s));
  return `hsl(${Math.round(h * 360)} ${Math.round(sat * 100)}% 30%)`;
}

const cache = new Map<string, string>();
const inflight = new Map<string, Promise<string>>();

export function artAccent(url: string | null | undefined): Promise<string> {
  if (!url) return Promise.resolve(FALLBACK_TONE);
  const hit = cache.get(url);
  if (hit) return Promise.resolve(hit);
  const have = inflight.get(url);
  if (have) return have;
  const p = new Promise<string>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const done = (tone: string) => {
      cache.set(url, tone);
      inflight.delete(url);
      resolve(tone);
    };
    img.onerror = () => done(FALLBACK_TONE);
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 16;
        const ctx = c.getContext('2d');
        if (!ctx) return done(FALLBACK_TONE);
        ctx.drawImage(img, 0, 0, 16, 16);
        const d = ctx.getImageData(0, 0, 16, 16).data;
        let r = 0, g = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) {
          r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
        }
        done(n ? toneFromRgb(r / n, g / n, b / n) : FALLBACK_TONE);
      } catch {
        done(FALLBACK_TONE); // a tainted canvas — the host refused CORS
      }
    };
    // The same cors-keyed url the share card uses (see lib/shareCard loadImage).
    img.src = url + (url.includes('?') ? '&' : '?') + 'cors=1';
  });
  inflight.set(url, p);
  return p;
}

export function useArtAccent(url: string | null | undefined): string {
  const [tone, setTone] = useState(FALLBACK_TONE);
  useEffect(() => {
    let live = true;
    void artAccent(url).then((t) => live && setTone(t));
    return () => {
      live = false;
    };
  }, [url]);
  return tone;
}
