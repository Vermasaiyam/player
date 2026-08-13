'use client';

import { usePlayer } from '@/store/player';

/**
 * Ambient background: two slow gold/indigo washes plus a grain layer. Both are
 * dropped in lite mode (see globals.css) — the vignette alone still reads.
 * The current artwork bleeds through at low opacity so the room takes on the
 * colour of whatever is playing.
 */
export default function Backdrop() {
  const artId = usePlayer((s) => s.tracks[s.index]?.id);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-ink-900">
      {artId && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={artId}
          src={`https://i.ytimg.com/vi/${artId}/mqdefault.jpg`}
          alt=""
          className="ambient absolute inset-0 h-full w-full scale-125 object-cover opacity-[0.13] blur-[90px] saturate-[0.7] transition-opacity duration-1000"
        />
      )}

      <div
        className="ambient absolute -left-1/4 top-[-20%] h-[70vh] w-[70vh] animate-drift rounded-full opacity-60 blur-[110px]"
        style={{ background: 'radial-gradient(circle, rgba(200,162,74,0.28), transparent 65%)' }}
      />
      <div
        className="ambient absolute -right-1/4 bottom-[-25%] h-[65vh] w-[65vh] animate-drift-slow rounded-full opacity-50 blur-[120px]"
        style={{ background: 'radial-gradient(circle, rgba(86,102,178,0.30), transparent 65%)' }}
      />

      {/* Vignette keeps the centre readable no matter what the artwork is. */}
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
