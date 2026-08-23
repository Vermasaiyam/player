/**
 * A short sound for the two moments in a jam that happen while you are looking
 * somewhere else: somebody asking to be let in, and being let in yourself.
 *
 * Both are decisions that arrive from another device, and both were silent —
 * so a host with the sheet closed never knew anyone was waiting, and a guest
 * watched a spinner with no idea whether it was still going anywhere.
 *
 * Synthesised rather than shipped: no asset to download, no `media-src` to
 * widen, and nothing that can 404. Two notes a fifth apart, up for a welcome
 * and down for a request, so the two are told apart without looking.
 *
 * Quiet on purpose — this plays OVER music. It is a cue, not an alert.
 */

const RATE = 22050;
const LEVEL = 0.22;
const NOTE_MS = 110;

/** A note's worth of samples, with the ends faded so it does not click. */
function note(hz: number, ms: number, into: Float32Array, at: number): number {
  const n = Math.round((ms / 1000) * RATE);
  const fade = Math.round(n * 0.25);
  for (let i = 0; i < n; i++) {
    // A triangle-ish tone rather than a sine: warmer, and audible at a volume
    // a pure sine is not.
    const t = (i / RATE) * hz;
    const wave = Math.sin(2 * Math.PI * t) * 0.8 + Math.sin(4 * Math.PI * t) * 0.2;
    const edge = Math.min(1, i / fade, (n - i) / fade);
    into[at + i] = wave * edge * LEVEL;
  }
  return at + n;
}

function wav(samples: Float32Array): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const bytes = new Uint8Array(buf);
  const dv = new DataView(buf);
  const tag = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i);
  };
  tag(0, 'RIFF');
  dv.setUint32(4, 36 + samples.length * 2, true);
  tag(8, 'WAVEfmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, RATE, true);
  dv.setUint32(28, RATE * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  tag(36, 'data');
  dv.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    dv.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

/** Built once each and kept — a chime is played over and over. */
const made = new Map<string, string>();

function url(kind: 'up' | 'down'): string {
  let src = made.get(kind);
  if (!src) {
    const total = Math.round(((NOTE_MS * 2) / 1000) * RATE) + 2;
    const samples = new Float32Array(total);
    // E5 and B5: a fifth, which is the interval that reads as "something
    // happened" rather than as an error.
    const [a, b] = kind === 'up' ? [659.25, 987.77] : [987.77, 659.25];
    const at = note(a, NOTE_MS, samples, 0);
    note(b, NOTE_MS, samples, at);
    src = URL.createObjectURL(wav(samples));
    made.set(kind, src);
  }
  return src;
}

/**
 * `up` — you are in. `down` — somebody is asking.
 *
 * Fails silently and must: a browser that has had no gesture on this page yet
 * will refuse, and a refused chime is not worth an error anywhere.
 */
export function chime(kind: 'up' | 'down'): void {
  if (typeof window === 'undefined') return;
  try {
    const el = new Audio(url(kind));
    el.volume = 0.5;
    void el.play().catch(() => {});
  } catch {
    /* no audio here */
  }
}
