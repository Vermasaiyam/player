'use client';

import { useEffect, useRef } from 'react';
import { usePlayer } from '@/store/player';
import { caps } from '@/lib/device';

/**
 * The room the player sits in: a real 3D scene rather than a flat gradient.
 *
 * Layers are placed at different `translateZ` depths inside one `perspective`
 * container, so scrolling moves them by different amounts and the space reads as
 * having depth. Everything is driven by a single CSS variable (`--sy`, the
 * scroll progress) written at most once per animation frame — no per-layer JS,
 * no layout reads in the scroll handler, so it stays smooth on a cheap phone.
 *
 * Lite mode (slow network, few cores, little RAM, or reduce-motion) drops the
 * whole scene to a static vignette via `.ambient` in globals.css.
 */
export default function Backdrop() {
  const artId = usePlayer((s) => s.tracks[s.index]?.id);
  const scene = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (caps().lite) return; // nothing to drive

    let frame = 0;
    const write = () => {
      frame = 0;
      const el = scene.current;
      if (!el) return;

      const max = document.documentElement.scrollHeight - window.innerHeight;
      const progress = max > 0 ? Math.min(1, window.scrollY / max) : 0;

      /**
       * On the scene element, NOT on <html>.
       *
       * A custom property set on the root invalidates style for the whole
       * document: the engine cannot know which of the ~5,000 nodes read it, so
       * every one is re-resolved — on every frame of every scroll. Measured on
       * a 4x-throttled CPU that was ~1.8s of recalc and a median frame of 34ms.
       * Scoped here, only the five layers below can inherit it.
       */
      el.style.setProperty('--sy', progress.toFixed(4));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(write);
    };

    write();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-ink-900">
      <div ref={scene} className="scene absolute inset-0">
        {/* Deepest: a receding grid floor. Reads as a horizon rather than a
            texture, and costs one gradient. */}
        <div className="ambient depth-far absolute inset-x-[-40%] bottom-[-30%] h-[85vh] origin-bottom" />

        {/* Two colour washes at different depths — they separate as you scroll,
            which is what actually sells the parallax. */}
        <div
          className="ambient depth-mid absolute -left-1/4 top-[-18%] h-[70vh] w-[70vh] rounded-full blur-[110px]"
          style={{ background: 'radial-gradient(circle, rgba(200,162,74,0.30), transparent 65%)' }}
        />
        <div
          className="ambient depth-near absolute -right-1/4 bottom-[-22%] h-[65vh] w-[65vh] rounded-full blur-[120px]"
          style={{ background: 'radial-gradient(circle, rgba(86,102,178,0.32), transparent 65%)' }}
        />

        {/* The artwork tints the whole room, closest to the camera so it drifts
            the most. */}
        {artId && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={artId}
            src={`https://i.ytimg.com/vi/${artId}/mqdefault.jpg`}
            alt=""
            className="ambient depth-art absolute inset-0 h-full w-full object-cover opacity-[0.13] blur-[90px] saturate-[0.7] transition-opacity duration-1000"
          />
        )}
      </div>

      {/* Vignette and grain are flat, above the scene — they frame it. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(125% 95% at 50% 32%, transparent 28%, rgba(7,7,10,0.34) 62%, rgba(7,7,10,0.92) 100%)',
        }}
      />
      <div
        className="grain absolute inset-0 opacity-[0.20] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E\")",
        }}
      />
    </div>
  );
}
