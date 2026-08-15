'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePlayer } from '@/store/player';
import { caps } from '@/lib/device';
import { track as logEvent } from '@/lib/firebase';
import { TOUR_STEPS, markTourSeen, type TourStep } from '@/lib/tour';

/**
 * The guided tour.
 *
 * A spotlight cut out of a dark overlay, plus a bubble explaining what is lit
 * up. It scrolls each target into view, opens the panel a step is about, and can
 * advance on its own.
 *
 * How the spotlight is drawn matters: rather than four divs boxing the target
 * in, the overlay is ONE element with a huge `box-shadow` spread. The element
 * sits exactly over the target, so its shadow darkens the entire rest of the
 * page and the element itself stays clear. One node, no seams between panels,
 * and it animates smoothly from one target to the next because only position
 * and size change.
 *
 * Pointer events pass through the overlay to the target underneath, so the thing
 * being described is still usable while it is being described.
 */

const AUTO_MS = 7000; // long enough to actually read a step

type Box = { top: number; left: number; width: number; height: number };

/**
 * What is on screen right now. The step and where it is pointing are ONE piece
 * of state on purpose.
 *
 * They used to be two: the card read the current step, the spotlight read a box
 * measured a beat later. So pressing Next rewrote the words instantly and only
 * then slid the highlight across — the tour appeared to describe the wrong
 * control for half a second. Measuring cannot happen sooner (a panel may still
 * be opening), so the words wait for the measurement instead.
 */
type Frame = { step: TourStep; index: number; box: Box | null };

export default function Tour() {
  const tourOpen = usePlayer((s) => s.tourOpen);
  const hasTracks = usePlayer((s) => s.tracks.length > 0);
  const set = usePlayer((s) => s.set);

  // Steps needing a loaded playlist are dropped when there is not one, so the
  // tour never points at a control that is not on screen.
  const steps = TOUR_STEPS.filter((s) => !s.needsTrack || hasTracks);

  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(true);
  const [frame, setFrame] = useState<Frame | null>(null);
  const previous = useRef<TourStep | null>(null);

  const step = steps[Math.min(i, steps.length - 1)];

  // The very first step has no previous position to be wrong about, so it shows
  // at once rather than after a measurement nobody is waiting for.
  const shown: Frame = frame ?? { step, index: i, box: null };

  const finish = useCallback(() => {
    previous.current?.after?.();
    previous.current = null;
    markTourSeen();
    setI(0);
    setAuto(true);
    setFrame(null);
    set({ tourOpen: false });
  }, [set]);

  // Run a step: undo the last one, apply this one, then measure the target.
  useEffect(() => {
    if (!tourOpen || !step) return;

    if (previous.current && previous.current.id !== step.id) previous.current.after?.();
    previous.current = step;
    step.before?.();
    logEvent('tour_step', { id: step.id, index: i });

    let raf = 0;
    let cancelled = false;

    // Words and highlight land together — see `Frame`.
    const show = (box: Box | null) => setFrame({ step, index: i, box });

    /**
     * Measured after a beat, not immediately: `before` may have just opened a
     * panel that is still animating in, and measuring mid-transition puts the
     * spotlight where the target was rather than where it lands.
     */
    const measure = () => {
      if (cancelled) return;
      if (!step.target) {
        show(null);
        return;
      }
      const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
      if (!el) {
        show(null);
        return;
      }

      el.scrollIntoView({
        behavior: caps().reducedMotion ? 'auto' : 'smooth',
        block: 'center',
        inline: 'center',
      });

      // Re-measure after the scroll settles, or the box is one scroll behind.
      raf = window.setTimeout(() => {
        if (cancelled) return;
        const r = el.getBoundingClientRect();
        const pad = 8;
        show({
          top: r.top - pad,
          left: r.left - pad,
          width: r.width + pad * 2,
          height: r.height + pad * 2,
        });
      }, caps().reducedMotion ? 60 : 420);
    };

    const start = window.setTimeout(measure, 340);
    return () => {
      cancelled = true;
      window.clearTimeout(start);
      window.clearTimeout(raf);
    };
  }, [tourOpen, step, i]);

  /**
   * Keep the spotlight glued to its target if the page moves under it — the
   * target of the step ON SCREEN, not of the one still being measured. Following
   * the pending step here would move the highlight ahead of the words again,
   * which is the whole thing this is trying to avoid.
   */
  const showing = frame?.step;
  useEffect(() => {
    if (!tourOpen || !showing?.target) return;
    const reposition = () => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${showing.target}"]`);
      if (!el) return;
      const r = el.getBoundingClientRect();
      const pad = 8;
      setFrame((f) =>
        f && f.step.id === showing.id
          ? { ...f, box: { top: r.top - pad, left: r.left - pad, width: r.width + pad * 2, height: r.height + pad * 2 } }
          : f,
      );
    };
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, { passive: true });
    return () => {
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition);
    };
  }, [tourOpen, showing]);

  /**
   * Counted from the step being SHOWN, so a second press while one is still
   * settling asks for the step after the visible one rather than skipping a step
   * the listener never saw.
   */
  const at = frame ? frame.index : i;

  const next = useCallback(() => {
    if (at >= steps.length - 1) finish();
    else setI(at + 1);
  }, [at, steps.length, finish]);

  const back = useCallback(() => setI(Math.max(0, at - 1)), [at]);

  // Auto-advance, pausable. Restarts on every step so the timer is per step.
  useEffect(() => {
    if (!tourOpen || !auto) return;
    const id = window.setTimeout(next, AUTO_MS);
    return () => window.clearTimeout(id);
  }, [tourOpen, auto, next, i]);

  useEffect(() => {
    if (!tourOpen) return;
    const onKey = (e: KeyboardEvent) => {
      // The tour owns the keyboard while it is up, otherwise the player's own
      // shortcuts fire at the same time.
      e.stopPropagation();
      if (e.key === 'Escape') finish();
      else if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        next();
      } else if (e.key === 'ArrowLeft') back();
    };
    // Capture phase, so this runs before the player's window-level handler.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [tourOpen, next, back, finish]);

  if (!tourOpen || !step) return null;

  return (
    <div className="fixed inset-0 z-[90]" role="dialog" aria-modal="true" aria-label="Guided tour">
      {/*
        The spotlight. `pointer-events-none` lets clicks reach the highlighted
        control; the huge spread shadow is what darkens everything else.
      */}
      {shown.box ? (
        <div
          className="pointer-events-none absolute rounded-2xl transition-all duration-500 ease-out"
          style={{
            top: shown.box.top,
            left: shown.box.left,
            width: shown.box.width,
            height: shown.box.height,
            boxShadow: '0 0 0 9999px rgba(4,5,8,0.82)',
            outline: '2px solid rgba(212,175,97,0.85)',
            outlineOffset: 2,
          }}
        />
      ) : (
        <div className="pointer-events-none absolute inset-0 bg-[rgba(4,5,8,0.82)]" />
      )}

      <TourCard
        step={shown.step}
        index={shown.index}
        total={steps.length}
        box={shown.box}
        auto={auto}
        onToggleAuto={() => setAuto((a) => !a)}
        onNext={next}
        onBack={back}
        onSkip={finish}
      />
    </div>
  );
}

/** The bubble. Positioned near its target, but never off-screen. */
function TourCard({
  step,
  index,
  total,
  box,
  auto,
  onToggleAuto,
  onNext,
  onBack,
  onSkip,
}: {
  step: TourStep;
  index: number;
  total: number;
  box: Box | null;
  auto: boolean;
  onToggleAuto: () => void;
  onNext: () => void;
  onBack: () => void;
  onSkip: () => void;
}) {
  const card = useRef<HTMLDivElement>(null);

  // Move focus to the card on each step so a screen reader reads it out.
  useEffect(() => {
    card.current?.focus();
  }, [index]);

  /**
   * Placed below the target, or above when there is no room — and clamped to
   * the viewport, because a bubble explaining something you cannot see is
   * worse than one that is merely not where you expected.
   */
  const style: React.CSSProperties = (() => {
    const width = 340;
    if (!box) {
      return { left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: 'min(340px, calc(100vw - 32px))' };
    }
    const gap = 14;
    const below = box.top + box.height + gap;
    const room = typeof window !== 'undefined' ? window.innerHeight : 800;
    const preferAbove = step.place === 'top' || below + 210 > room;

    const top = preferAbove ? Math.max(12, box.top - 210 - gap) : Math.min(below, room - 220);
    const rawLeft = box.left + box.width / 2 - width / 2;
    const maxLeft = (typeof window !== 'undefined' ? window.innerWidth : 1200) - width - 12;
    return { top, left: Math.max(12, Math.min(rawLeft, maxLeft)), width: `min(${width}px, calc(100vw - 24px))` };
  })();

  return (
    <div
      ref={card}
      tabIndex={-1}
      className="glass-strong absolute rounded-2xl p-5 shadow-lift outline-none transition-all duration-500 ease-out"
      style={style}
    >
      <p className="text-[0.625rem] font-medium uppercase tracking-[0.3em] text-gold-400/80">
        Step {index + 1} of {total}
      </p>
      <h2
        className="mt-2.5 text-[1.1875rem] leading-snug text-cream-50"
        style={{ fontFamily: 'var(--font-display), serif' }}
      >
        {step.title}
      </h2>
      <p className="mt-2 text-[0.8125rem] leading-relaxed text-cream-200/85">{step.body}</p>

      {/* Progress, so the length of the tour is never a mystery. */}
      <div className="mt-4 h-[3px] w-full overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-gold-400 transition-all duration-500"
          style={{ width: `${((index + 1) / total) * 100}%` }}
        />
      </div>

      <div className="mt-4 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onSkip}
          className="text-[0.71875rem] text-cream-500 underline decoration-white/20 underline-offset-4 hover:text-cream-300"
        >
          Skip tour
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleAuto}
            aria-pressed={auto}
            aria-label={auto ? 'Pause the tour advancing on its own' : 'Let the tour advance on its own'}
            className="icon-btn h-8 w-8 text-[0.8125rem]"
          >
            {auto ? (
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <rect x="7" y="5" width="3.5" height="14" rx="1" />
                <rect x="13.5" y="5" width="3.5" height="14" rx="1" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M8 5.5v13l11-6.5z" />
              </svg>
            )}
          </button>
          {index > 0 && (
            <button type="button" onClick={onBack} className="pill !py-1.5 !text-[0.71875rem]">
              Back
            </button>
          )}
          <button
            type="button"
            onClick={onNext}
            className="rounded-full bg-cream-50 px-4 py-2 text-[0.75rem] font-semibold text-ink-900 transition hover:bg-white active:scale-[0.97]"
          >
            {index === total - 1 ? 'Finish' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
}
