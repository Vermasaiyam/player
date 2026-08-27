/**
 * THE ROOMS THE PAGE SITS IN.
 *
 * One painting is the theme; these rotate slowly between them. Import-free so
 * the table can be tested on its own.
 *
 * Every number here was MEASURED off the image, not chosen by eye — see the
 * comment on each field. Re-measure if a painting is replaced, or the room will
 * either wash the text out or disappear.
 */

export type Scene = {
  id: string;
  /** In `public/`, WebP. The source PNGs live in `design/`, gitignored. */
  src: string;
  /** For the picker, when there is one. Never rendered today. */
  label: string;
  /**
   * Equalises PRESENCE, not brightness.
   *
   * The three paintings differ 2.2x in mean luminance (21.3, 32.5, 46.4), so a
   * single opacity made the daylit room shout and the candlelit one whisper.
   * Each is `0.58 * 21.3 / ownMean`, i.e. scaled to land where scene 1 landed
   * when it was tuned by eye against real text.
   */
  opacity: number;
  /**
   * How far up the painting stays solid before fading out, in percent.
   *
   * Scene 1 needs almost none: its edges already resolve to near-black (median
   * luminance 2), so it dissolves into the page's own #07070A by itself. The
   * others do not — median 12 and 26, peaking at 59 and 191 where a window or
   * a lamp meets the frame — and without a deeper fade they read as a
   * photograph pasted onto the page.
   */
  solid: number;
};

export const SCENES: Scene[] = [
  {
    id: 'baithak',
    src: '/cover_image1.webp',
    label: 'The baithak',
    opacity: 0.58,
    solid: 58,
  },
  {
    id: 'chhat',
    src: '/cover_image2.webp',
    label: 'A rooftop, city below',
    opacity: 0.38,
    solid: 48,
  },
  {
    id: 'riyaz',
    src: '/cover_image3.webp',
    label: 'The practice room',
    opacity: 0.27,
    solid: 38,
  },
];

/**
 * How long each room holds before the next fades in.
 *
 * Long on purpose. This is a room, not a slideshow: noticing it change should
 * feel like looking up and finding the light has moved, which means it must be
 * slower than anyone's attention span for it.
 */
export const SCENE_HOLD_MS = 45_000;

/** The cross-fade itself, in ms. Must be well under SCENE_HOLD_MS. */
export const SCENE_FADE_MS = 2500;

export function nextSceneIndex(current: number, total = SCENES.length): number {
  if (total <= 0) return 0;
  return (current + 1) % total;
}
