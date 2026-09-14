'use client';

import { useEffect, useRef } from 'react';
import { Close } from '@/components/icons';
import { labelled } from '@/lib/labelled';

/**
 * One panel shape for both side panes: a bottom sheet on phones, a right rail
 * from `sm` up. Escape is handled globally in <PlayerHost/>.
 */
export default function Sheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  tourTarget,
  managesScroll = false,
  inline = false,
  tone,
  headerRight,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  /** Value for data-tour, so the guided tour can spotlight this panel. */
  tourTarget?: string;
  /**
   * This sheet scrolls itself to something on open — the playing song, the
   * current line — so it must not be reset to the top underneath that.
   */
  managesScroll?: boolean;
  /**
   * Rendered IN PLACE as a column of the desktop layout — no backdrop, no
   * slide, always open, `open`/`onClose` ignored — instead of as a dialog.
   * The library sidebar on a wide screen.
   */
  inline?: boolean;
  /** A CSS colour for the whole panel (the lyrics take the artwork's). */
  tone?: string;
  /** A control beside the close button (the lyrics' share). */
  headerRight?: React.ReactNode;
}) {
  const closeBtn = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && !inline) closeBtn.current?.focus();
  }, [open, inline]);

  /**
   * OPEN AT THE TOP, EVERY TIME.
   *
   * A sheet is not unmounted when it closes — it slides away, so that it can
   * slide back — and a scroll container that is never destroyed keeps whatever
   * `scrollTop` it had. Reopening the library therefore dropped you wherever
   * you happened to have stopped reading last time, which reads as the panel
   * being broken rather than as a feature nobody asked for.
   *
   * Not for a sheet that puts you somewhere on purpose: the queue opens on the
   * song playing and the lyrics on the line being sung, which is the same
   * intention arriving at a different answer. They say so with `managesScroll`.
   */
  useEffect(() => {
    if (open && !managesScroll && body.current) body.current.scrollTop = 0;
  }, [open, managesScroll]);

  if (inline) {
    return (
      <section
        aria-label={title}
        data-tour={tourTarget}
        className="flex h-full min-h-0 flex-col"
        style={tone ? { background: tone } : undefined}
      >
        <header className="flex items-start justify-between gap-3 px-4 pb-3 pt-4">
          <div className="min-w-0">
            <h2 className="font-display text-[1.25rem] leading-tight text-cream-50">{title}</h2>
            {subtitle && <p className="mt-0.5 truncate text-[0.6875rem] text-cream-600">{subtitle}</p>}
          </div>
          {headerRight}
        </header>
        <div className="h-px shrink-0 hairline" />
        <div
          ref={body}
          className="mask-fade-b min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-2 pb-6 pt-3"
        >
          {children}
        </div>
      </section>
    );
  }

  return (
    <div
      className={`fixed inset-0 z-40 transition-opacity duration-300 ${
        open ? 'opacity-100' : 'pointer-events-none opacity-0'
      }`}
    >
      <button
        type="button"
        {...labelled('Close panel')}
        tabIndex={open ? 0 : -1}
        onClick={onClose}
        className="absolute inset-0 h-full w-full cursor-default bg-ink-900/55"
      />

      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-tour={tourTarget}
        className={`glass-strong absolute bottom-0 left-0 right-0 flex max-h-[80dvh] flex-col
          rounded-t-[28px] shadow-lift transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]
          sm:bottom-3 sm:left-auto sm:right-3 sm:top-3 sm:max-h-none sm:w-[382px] sm:rounded-[24px]
          ${open ? 'translate-y-0 sm:translate-x-0' : 'translate-y-full sm:translate-y-0 sm:translate-x-[110%]'}`}
        style={tone ? { background: tone } : undefined}
      >
        <header className="flex items-start justify-between gap-3 px-5 pb-4 pt-5">
          <div className="min-w-0">
            <h2 className="font-display text-[1.375rem] leading-tight text-cream-50">{title}</h2>
            {subtitle && <p className="mt-1 truncate text-[0.71875rem] text-cream-600">{subtitle}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-1">
          {headerRight}
          <button
            ref={closeBtn}
            type="button"
            onClick={onClose}
            {...labelled('Close')}
            tabIndex={open ? 0 : -1}
            className="icon-btn h-9 w-9 shrink-0 text-[1.0625rem]"
          >
            <Close />
          </button>
          </div>
        </header>

        <div className="h-px shrink-0 hairline" />

        {/* The bar's height as well as the usual space, so the last row can
            always be scrolled clear of it. `--mini-bar` is 0 when it is down. */}
        <div
          ref={body}
          /**
           * `overflow-x-hidden` is not tidying — it is the fix for a panel that
           * arrived scrolled sideways with its artwork cut off down the left.
           *
           * Setting `overflow-y` alone does not leave the other axis alone:
           * CSS computes `overflow-x` to `auto` the moment its partner is not
           * `visible`. So anything a pixel too wide made the whole panel
           * scrollable across, and `scrollIntoView` on the playing row then
           * scrolled it there. A sheet is a vertical list of rows; sideways is
           * never somewhere it should be able to go.
           */
          className="mask-fade-b min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-3 pt-3 pb-[calc(1.5rem+var(--mini-bar,0px))]"
        >
          {children}
        </div>
      </section>
    </div>
  );
}
