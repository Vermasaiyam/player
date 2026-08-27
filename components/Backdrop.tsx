'use client';

import { useEffect, useRef, useState } from 'react';
import { usePlayer } from '@/store/player';
import { caps } from '@/lib/device';
import {
  SCENES,
  SCENE_FADE_MS,
  SCENE_HOLD_MS,
  nextSceneIndex,
  sceneOpacity,
  sceneSolid,
} from '@/lib/scenes';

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

  /**
   * Which room is lit. Rotates on its own — see SCENE_HOLD_MS.
   *
   * Always starts at 0 rather than a random room: the server renders this too,
   * and a random first index would differ between the server's HTML and the
   * client's first paint, which React reports as a hydration mismatch and
   * resolves by throwing the server's markup away.
   */
  const [room, setRoom] = useState(0);

  /**
   * Which rooms have been mounted at all.
   *
   * Six paintings are 809KB. Rendering them all up front spends that before a
   * note has played, on a page whose whole promise is that it works on a weak
   * connection — and five of them are invisible for the first three quarters of
   * an hour. A room is mounted when it is about to be lit, and never unmounted:
   * once fetched it is in the browser's cache, and keeping the element means the
   * cross-fade back to it has something to fade.
   */
  const [seen, setSeen] = useState<number[]>([0]);

  useEffect(() => {
    // Lite mode (slow network, few cores, little RAM, or reduce-motion) keeps
    // the first room and never changes it. The painting stays — it is the
    // identity — but nothing about it moves.
    if (caps().lite || SCENES.length < 2) return;

    const id = window.setInterval(() => {
      // A hidden tab must not cross-fade: the work is invisible, and on a phone
      // this is exactly the sort of background timer that gets the page frozen.
      if (typeof document !== 'undefined' && document.hidden) return;
      setRoom((n) => {
        const next = nextSceneIndex(n);
        // Mount it in the same batch as lighting it. The fade runs for 2.5s
        // from zero opacity, so a fetch that lands inside that window is
        // invisible; one that lands later simply arrives a moment into the
        // fade, which is still a fade and not a pop.
        setSeen((was) => (was.includes(next) ? was : [...was, next]));
        return next;
      });
    }, SCENE_HOLD_MS);

    return () => window.clearInterval(id);
  }, []);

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
        {/**
         * WARM, not the blue this used to be.
         *
         * The room is now the mehfil itself (below), and that painting is
         * measurably one hue: 0% of its saturated pixels fall outside
         * yellow/orange/red. A blue wash was the only cool thing in the frame
         * and it read as a colour cast over the candlelight rather than depth.
         */}
        <div
          className="ambient depth-near absolute -right-1/4 bottom-[-22%] h-[65vh] w-[65vh] rounded-full blur-[120px]"
          style={{ background: 'radial-gradient(circle, rgba(184,124,58,0.26), transparent 65%)' }}
        />

        {/**
         * THE ROOM. A mehfil by lamplight, sitting on the floor of the page.
         *
         * A FIXED SHARE OF THE VIEWPORT HEIGHT, cropped — not the image's own
         * 21:9 laid across the full width.
         *
         * At `w-full` the painting is only as tall as the width allows: on a
         * 390px phone that is 167px of an 844px screen, so the room was a thin
         * strip at the very bottom and the phone got no theme at all. Measured
         * in a real browser before this was changed.
         *
         * `object-cover` + `object-bottom` instead. The sides of the painting
         * are deliberately empty near-black, so a narrow screen crops them away
         * and keeps the centre — which is DENSER with subject than the full
         * frame, not sparser (25.4% lit pixels in a 9:16 centre crop against
         * 9.1% across the whole image). Bottom-anchored either way, because the
         * musicians sit in the lower two-thirds and the empty upper room is
         * what the title reads against.
         *
         * Dimmer on a phone (0.45 vs 0.58): the crop puts the lamplight — the
         * brightest thing in the painting — directly behind the caption under
         * the paste box, which is the faintest text on the page. Checked in a
         * browser at 390x844.
         *
         * NO edge mask is needed to blend it: the painting already resolves to
         * near-black on every side (measured 0–19 per channel against the
         * page's own #07070A), so it dissolves into the ground on its own. The
         * one gradient below is insurance for a short landscape viewport, where
         * the top edge can land mid-screen instead of off it.
         *
         * DELIBERATELY NOT `.ambient`, which lite mode sets to `display: none`.
         * The ambient layers are hidden there because they animate; this is a
         * static 70KB image and it IS the app's identity, so hiding it would
         * leave a cheap phone — or anyone who asked for reduced motion — with
         * no room at all. Lite mode drops its parallax instead (globals.css).
         */}
        <div className="room depth-room absolute inset-x-0 bottom-0 h-[46vh] select-none overflow-hidden md:h-[62vh]">
          {SCENES.map((s, i) =>
            seen.includes(i) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={s.id}
                src={s.src}
                alt=""
                aria-hidden
                fetchPriority={i === 0 ? 'high' : 'low'}
                decoding="async"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover object-bottom transition-opacity ease-in-out motion-reduce:transition-none"
                style={{
                  /**
                   * `--room-dim` is 0.78 below md and 1 above (globals.css), so
                   * a phone gets a fainter room without a second breakpoint's
                   * worth of classes: the crop puts the painting's brightest
                   * light behind the faintest text on the page there.
                   */
                  opacity:
                    i === room ? `calc(var(--room-dim, 1) * ${sceneOpacity(s.mean)})` : 0,
                  transitionDuration: `${SCENE_FADE_MS}ms`,
                  maskImage: `linear-gradient(to top, #000 ${sceneSolid(s.edge)}%, transparent 100%)`,
                  WebkitMaskImage: `linear-gradient(to top, #000 ${sceneSolid(s.edge)}%, transparent 100%)`,
                }}
              />
            ) : null,
          )}
        </div>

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
