'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * A popup that cannot be cropped, wherever it is opened from.
 *
 * WHY A PORTAL AND NOT `absolute`: the song menus live inside the shelves, and
 * every shelf clips — the carousels are `overflow-x-auto` so they can scroll
 * sideways, and the list shelf is `overflow-hidden` for its rounded corners. An
 * absolutely positioned panel is a child of that box, so the box cuts it off.
 * On a tile near the left edge the menu lost its whole left-hand side: labels
 * arriving as "ueue" and "laylist".
 *
 * `position: fixed` alone does NOT fix it here. Fixed elements are positioned
 * against the viewport only while no ancestor creates a containing block, and
 * the tiles sit under `card-3d` transforms, which do exactly that. The panel
 * has to leave the tree, so it renders on `document.body`.
 *
 * Being outside the tree means it also has to place itself. It is anchored to
 * the trigger's right edge — where a menu button expects its menu — then
 * CLAMPED into the viewport on both axes, and flipped above the trigger when
 * there is no room below. So it cannot run off any edge of any screen, which is
 * the property the old version could not have.
 */

/** Distance between the trigger and the panel. */
const GAP = 8;
/** Closest the panel may come to any edge of the screen. */
const EDGE = 8;

export default function MenuPanel({
  anchorRef,
  open,
  onClose,
  label,
  children,
}: {
  /** The button the menu belongs to; the panel is placed against it. */
  anchorRef: React.RefObject<HTMLElement>;
  open: boolean;
  onClose: () => void;
  /** Names the menu for a screen reader. */
  label: string;
  children: React.ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  // `document` does not exist while this renders on the server.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  /**
   * Measured and placed BEFORE the browser paints, so the panel is never seen
   * at the top-left corner on its way to where it belongs.
   */
  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const a = anchorRef.current;
    const p = panel.current;
    if (!a || !p) return;

    const r = a.getBoundingClientRect();
    const w = p.offsetWidth;
    const h = p.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Right edges aligned, then pulled back inside the screen if that puts it
    // out. The clamp is what the `absolute` version could never do.
    const left = Math.min(Math.max(EDGE, r.right - w), Math.max(EDGE, vw - w - EDGE));

    // Below the trigger by default; above it when the bottom of the screen is
    // closer than the menu is tall.
    let top = r.bottom + GAP;
    if (top + h > vh - EDGE) top = r.top - h - GAP;
    top = Math.min(Math.max(EDGE, top), Math.max(EDGE, vh - h - EDGE));

    setPos({ left, top });
  }, [open, anchorRef]);

  /**
   * A scroll or a resize moves the trigger and would leave the panel behind, so
   * the menu closes rather than floating somewhere unrelated.
   *
   * The GESTURE, not the `scroll` event: opening a menu near the bottom can
   * scroll it into view by itself, and a plain scroll listener would fire on
   * that and shut the menu the instant it opened.
   */
  useEffect(() => {
    if (!open) return;
    const shut = () => onClose();
    window.addEventListener('wheel', shut, true);
    window.addEventListener('touchmove', shut, true);
    window.addEventListener('resize', shut);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('wheel', shut, true);
      window.removeEventListener('touchmove', shut, true);
      window.removeEventListener('resize', shut);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open || !ready) return null;

  return createPortal(
    <>
      {/* Click-away catcher, under the panel and over everything else. */}
      <button
        type="button"
        aria-hidden
        tabIndex={-1}
        onClick={onClose}
        className="fixed inset-0 z-[90] cursor-default"
      />
      <div
        ref={panel}
        role="menu"
        aria-label={label}
        className="fixed z-[91] w-52 overflow-hidden rounded-xl bg-ink-800 py-1 shadow-xl ring-1 ring-white/10"
        style={{
          left: pos?.left ?? 0,
          top: pos?.top ?? 0,
          // Hidden for the single frame between rendering (to be measured) and
          // being placed. `visibility` rather than `display`, because a panel
          // with no box has no size to measure.
          visibility: pos ? 'visible' : 'hidden',
        }}
      >
        {children}
      </div>
    </>,
    document.body,
  );
}
