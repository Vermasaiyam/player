'use client';

import { useEffect, useRef, useState } from 'react';
import { usePlayer, type VideoSize } from '@/store/player';
import { Close, Gauge } from '@/components/icons';

/**
 * Speed and quality, in one popover.
 *
 * On speed: YouTube's embedded player only honours the rates in
 * `getAvailablePlaybackRates()` — in practice 0.25x to 2x. Anything outside that
 * list is silently ignored by the player, so rather than pretend, the custom
 * field accepts a free value and reports what it was snapped to. Audio and video
 * are the same media element, so they cannot drift apart at any rate.
 */

const QUALITY_LABELS: Record<string, string> = {
  highres: '4320p',
  hd2880: '2880p',
  hd2160: '2160p',
  hd1440: '1440p',
  hd1080: '1080p',
  hd720: '720p',
  large: '480p',
  medium: '360p',
  small: '240p',
  tiny: '144p',
};

export default function Settings({ align = 'right' }: { align?: 'right' | 'center' }) {
  const [open, setOpen] = useState(false);
  const rate = usePlayer((s) => s.rate);
  const box = useRef<HTMLDivElement>(null);

  // Close on an outside tap; Escape is handled globally.
  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        className="pill !py-1.5 !text-[11.5px]"
        aria-expanded={open}
        aria-label="Playback settings"
        onClick={() => setOpen((v) => !v)}
      >
        <Gauge className="text-[14px] text-gold-400" />
        {rate === 1 ? 'Speed' : `${formatRate(rate)}x`}
      </button>

      {open && (
        <div
          // Opaque, not frosted: it sits over video, and a translucent panel
          // over moving footage is unreadable.
          className={`absolute bottom-[calc(100%+10px)] z-50 w-[262px] rounded-2xl border border-white/10 bg-ink-700 p-3.5 text-left shadow-lift ${
            align === 'center' ? 'left-1/2 -translate-x-1/2' : 'right-0'
          }`}
        >
          <div className="flex items-start justify-between">
            <h3 className="text-[10px] font-semibold uppercase tracking-[0.2em] text-cream-600">
              Playback
            </h3>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close settings"
              className="icon-btn h-6 w-6 text-[13px]"
            >
              <Close />
            </button>
          </div>

          <SpeedSection />
          <SizeSection />
          <QualitySection />
        </div>
      )}
    </div>
  );
}

/** 1.5 not 1.50, but 1.25 keeps both decimals. */
function formatRate(rate: number): string {
  return String(Math.round(rate * 100) / 100);
}

function SpeedSection() {
  const rate = usePlayer((s) => s.rate);
  const rates = usePlayer((s) => s.rates);
  const setRate = usePlayer((s) => s.setRate);
  const [draft, setDraft] = useState('');
  const [note, setNote] = useState<string | null>(null);

  const max = Math.max(...rates);
  const min = Math.min(...rates);

  function applyCustom(event: React.FormEvent) {
    event.preventDefault();
    const value = Number(draft);

    if (!draft.trim() || !Number.isFinite(value)) return setNote('Enter a number.');
    if (value <= 0) return setNote('Speed must be greater than zero.');
    if (!/^\d*\.?\d{0,2}$/.test(draft.trim())) return setNote('Two decimal places at most.');

    const wanted = Math.round(value * 100) / 100;
    setRate(wanted);

    const landed = usePlayer.getState().rate;
    setNote(
      Math.abs(landed - wanted) < 0.001
        ? null
        : `Snapped to ${formatRate(landed)}x — YouTube's embedded player accepts ${formatRate(min)}x to ${formatRate(max)}x.`,
    );
    setDraft('');
  }

  return (
    <section className="mt-3">
      <p className="text-[11.5px] text-cream-400">Speed</p>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {rates.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => {
              setRate(r);
              setNote(null);
            }}
            aria-pressed={r === rate}
            className={`rounded-lg px-2 py-1 text-[11.5px] tabular-nums transition ${
              r === rate
                ? 'bg-gold-400 font-semibold text-ink-900'
                : 'bg-white/[0.06] text-cream-200 hover:bg-white/[0.12]'
            }`}
          >
            {formatRate(r)}x
          </button>
        ))}
      </div>

      <form onSubmit={applyCustom} className="mt-2 flex gap-1.5">
        <input
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setNote(null);
          }}
          inputMode="decimal"
          aria-label="Custom speed"
          placeholder={`Custom (${formatRate(min)}–${formatRate(max)})`}
          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11.5px] text-cream-50 placeholder:text-cream-600"
        />
        <button
          type="submit"
          className="rounded-lg bg-white/[0.09] px-2.5 py-1 text-[11.5px] text-cream-100 hover:bg-white/[0.16]"
        >
          Set
        </button>
      </form>

      {note && <p className="mt-1.5 text-[10.5px] leading-relaxed text-gold-300/90">{note}</p>}
    </section>
  );
}

const VIDEO_SIZES: { value: VideoSize; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'large', label: 'Large' },
  { value: 'fill', label: 'Fill screen' },
];

/**
 * Video size — and in practice the picture-quality control that works.
 *
 * The player chooses a resolution to suit the box it is drawn in, so a smaller
 * stage genuinely gets a lighter stream. Asking for a quality level outright is
 * only a request (see QualitySection), which is why this sits above it.
 */
function SizeSection() {
  const videoMode = usePlayer((s) => s.videoMode);
  const videoSize = usePlayer((s) => s.videoSize);
  const setVideoSize = usePlayer((s) => s.setVideoSize);
  if (!videoMode) return null; // nothing to size while only listening

  return (
    <section className="mt-4 border-t border-white/[0.07] pt-3">
      <p className="text-[11.5px] text-cream-400">Video size</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {VIDEO_SIZES.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            onClick={() => setVideoSize(value)}
            aria-pressed={value === videoSize}
            className={`rounded-lg px-2 py-1 text-[11.5px] transition ${
              value === videoSize
                ? 'bg-gold-400 font-semibold text-ink-900'
                : 'bg-white/[0.06] text-cream-200 hover:bg-white/[0.12]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[10.5px] leading-relaxed text-cream-600">
        A smaller picture uses less data.
      </p>
    </section>
  );
}

function QualitySection() {
  const quality = usePlayer((s) => s.quality);
  const qualities = usePlayer((s) => s.qualities);
  const setQuality = usePlayer((s) => s.setQuality);
  if (!qualities.length) return null;

  return (
    <section className="mt-4 border-t border-white/[0.07] pt-3">
      <p className="text-[11.5px] text-cream-400">Preferred quality</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {['', ...qualities].map((level) => (
          <button
            key={level || 'auto'}
            type="button"
            onClick={() => setQuality(level)}
            aria-pressed={level === quality}
            className={`rounded-lg px-2 py-1 text-[11.5px] transition ${
              level === quality
                ? 'bg-gold-400 font-semibold text-ink-900'
                : 'bg-white/[0.06] text-cream-200 hover:bg-white/[0.12]'
            }`}
          >
            {level ? (QUALITY_LABELS[level] ?? level) : 'Auto'}
          </button>
        ))}
      </div>
      {/* Honest, because it is verifiably true: selecting 144p leaves the
          reported quality unchanged. YouTube's player picks its own resolution
          and treats this as a hint at best, so promising otherwise would be a
          control that quietly does nothing. Video size above does work. */}
      <p className="mt-1.5 text-[10.5px] leading-relaxed text-cream-600">
        YouTube picks the final quality — it may not follow this.
      </p>
    </section>
  );
}
