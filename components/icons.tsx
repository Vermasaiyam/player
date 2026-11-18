/**
 * Hand-rolled 24px icon set. A dozen inline paths beat shipping an icon
 * library for a single-screen app.
 */
type Props = { className?: string };

const base = 'h-[1.25em] w-[1.25em]';

function Svg({ className, children, fill }: Props & { children: React.ReactNode; fill?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className={`${base} ${className ?? ''}`}
      fill={fill ? 'currentColor' : 'none'}
      stroke={fill ? 'none' : 'currentColor'}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

export const Play = (p: Props) => (
  <Svg {...p} fill>
    <path d="M8 5.14v13.72a1 1 0 0 0 1.54.84l10.3-6.86a1 1 0 0 0 0-1.68L9.54 4.3A1 1 0 0 0 8 5.14Z" />
  </Svg>
);

export const Pause = (p: Props) => (
  <Svg {...p} fill>
    <rect x="6" y="4.5" width="4" height="15" rx="1.4" />
    <rect x="14" y="4.5" width="4" height="15" rx="1.4" />
  </Svg>
);

export const Next = (p: Props) => (
  <Svg {...p} fill>
    <path d="M5 6.2v11.6a1 1 0 0 0 1.53.85l8.3-5.8a1 1 0 0 0 0-1.7l-8.3-5.8A1 1 0 0 0 5 6.2Z" />
    <rect x="17" y="5" width="2.5" height="14" rx="1.25" />
  </Svg>
);

export const Prev = (p: Props) => (
  <Svg {...p} fill>
    <path d="M19 6.2v11.6a1 1 0 0 1-1.53.85l-8.3-5.8a1 1 0 0 1 0-1.7l8.3-5.8A1 1 0 0 1 19 6.2Z" />
    <rect x="4.5" y="5" width="2.5" height="14" rx="1.25" />
  </Svg>
);

export const Shuffle = (p: Props) => (
  <Svg {...p}>
    <path d="M17 4l3 3-3 3M17 14l3 3-3 3" />
    <path d="M4 7h3.5c1.8 0 3 1.1 4 2.6M20 7h-3.6c-2.9 0-4 2.5-5.4 5S8.9 17 6 17H4M20 17h-2.5c-1.6 0-2.7-.8-3.6-2" />
  </Svg>
);

export const Repeat = (p: Props) => (
  <Svg {...p}>
    <path d="M17 3l3 3-3 3" />
    <path d="M20 6H8a4 4 0 0 0-4 4v1M7 21l-3-3 3-3" />
    <path d="M4 18h12a4 4 0 0 0 4-4v-1" />
  </Svg>
);

export const Volume = (p: Props) => (
  <Svg {...p}>
    <path d="M4 9.5h3l4.5-3.8a.8.8 0 0 1 1.3.6v11.4a.8.8 0 0 1-1.3.6L7 14.5H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z" />
    <path d="M16.5 9a4.2 4.2 0 0 1 0 6M19 6.5a7.6 7.6 0 0 1 0 11" />
  </Svg>
);

export const Muted = (p: Props) => (
  <Svg {...p}>
    <path d="M4 9.5h3l4.5-3.8a.8.8 0 0 1 1.3.6v11.4a.8.8 0 0 1-1.3.6L7 14.5H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z" />
    <path d="M17 10l4 4M21 10l-4 4" />
  </Svg>
);

export const List = (p: Props) => (
  <Svg {...p}>
    <path d="M4 7h11M4 12h11M4 17h7" />
    <circle cx="18.5" cy="16" r="2.5" />
    <path d="M21 16V8.5l-3 1" />
  </Svg>
);

export const Home = (p: Props) => (
  <Svg {...p}>
    <path d="M3.5 10.5 12 4l8.5 6.5V19a1 1 0 0 1-1 1h-4v-5.5h-7V20h-4a1 1 0 0 1-1-1z" />
  </Svg>
);

export const Library = (p: Props) => (
  <Svg {...p}>
    <rect x="3.5" y="4" width="5" height="16" rx="1.4" />
    <rect x="10.5" y="4" width="4" height="16" rx="1.4" />
    <path d="M17.6 4.8l3 14.2-2.4.5-3-14.2z" />
  </Svg>
);

export const Plus = (p: Props) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);

export const More = (p: Props) => (
  <Svg {...p}>
    <circle cx="12" cy="5" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="12" cy="19" r="1.4" fill="currentColor" stroke="none" />
  </Svg>
);

export const Check = (p: Props) => (
  <Svg {...p}>
    <path d="M4.5 12.5 9.5 17.5 19.5 6.5" />
  </Svg>
);

export const Close = (p: Props) => (
  <Svg {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Svg>
);

/** A circle with a bar through it — "never play this". */
export const Ban = (p: Props) => (
  <Svg {...p}>
    <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M5.6 5.6l12.8 12.8" />
  </Svg>
);

export const Flag = (p: Props) => (
  <Svg {...p}>
    <path d="M5 21V4m0 0h10.5l-1.6 3.2L15.5 10H5" />
  </Svg>
);

export const Trash = (p: Props) => (
  <Svg {...p}>
    <path d="M4 7h16M9.5 7V5h5v2M6 7l1 12.2A1.8 1.8 0 0 0 8.8 21h6.4A1.8 1.8 0 0 0 17 19.2L18 7" />
  </Svg>
);

export const User = (p: Props) => (
  <Svg {...p}>
    <circle cx="12" cy="8" r="3.6" />
    <path d="M4.8 20a7.2 7.2 0 0 1 14.4 0" />
  </Svg>
);

export const Share = (p: Props) => (
  <Svg {...p}>
    <path d="M12 3v13M12 3 8 7M12 3l4 4M5 14v4.5A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V14" />
  </Svg>
);

export const Search = (p: Props) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.2-4.2" />
  </Svg>
);

export const Pencil = (p: Props) => (
  <Svg {...p}>
    <path d="M4 20h4L20 8a2.8 2.8 0 0 0-4-4L4 16v4Z" />
  </Svg>
);

export const External = (p: Props) => (
  <Svg {...p}>
    <path d="M13.5 5H19v5.5M19 5l-7.5 7.5" />
    <path d="M18 14.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3.5" />
  </Svg>
);

export const Heart = (p: Props) => (
  <Svg {...p}>
    <path d="M12 20s-7.5-4.6-7.5-9.4A4.1 4.1 0 0 1 12 8.1a4.1 4.1 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20Z" />
  </Svg>
);

// Pin/unpin a playlist. Outline by default; add `fill-current` when pinned.
export const Star = (p: Props) => (
  <Svg {...p}>
    <path d="M12 3.5l2.6 5.27 5.82.85-4.21 4.1.99 5.8L12 17.77l-5.2 2.75.99-5.8L3.58 9.62l5.82-.85L12 3.5Z" />
  </Svg>
);

export const Gauge = (p: Props) => (
  <Svg {...p}>
    <path d="M4.2 17a8.5 8.5 0 1 1 15.6 0" />
    <path d="M12 13.5l3.6-3.3" />
    <circle cx="12" cy="14.4" r="1.5" fill="currentColor" stroke="none" />
  </Svg>
);

export const Lyrics = (p: Props) => (
  <Svg {...p}>
    <path d="M5 4.5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1Z" />
    <path d="M7.5 9h9M7.5 12.5h9M7.5 16h5" />
  </Svg>
);

export const Swap = (p: Props) => (
  <Svg {...p}>
    <path d="M4 8h13l-3-3M20 16H7l3 3" />
  </Svg>
);

export const Screen = (p: Props) => (
  <Svg {...p}>
    <rect x="2.5" y="4.5" width="19" height="12.5" rx="2.2" />
    <path d="M9 20.5h6M12 17v3.5" />
  </Svg>
);

/** Four corners pushing outwards: the universal "make this fill the screen". */
export const Expand = (p: Props) => (
  <Svg {...p}>
    <path d="M9 3.5H3.5V9M15 3.5h5.5V9M9 20.5H3.5V15M15 20.5h5.5V15" />
  </Svg>
);

export const Headphones = (p: Props) => (
  <Svg {...p}>
    <path d="M4 13v-1a8 8 0 0 1 16 0v1" />
    <rect x="2.5" y="13" width="4.5" height="7" rx="2.2" />
    <rect x="17" y="13" width="4.5" height="7" rx="2.2" />
  </Svg>
);

export const Spinner = ({ className }: Props) => (
  <svg viewBox="0 0 24 24" aria-hidden className={`${base} animate-spin ${className ?? ''}`}>
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2" fill="none" />
    <path
      d="M21 12a9 9 0 0 0-9-9"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      fill="none"
    />
  </svg>
);
