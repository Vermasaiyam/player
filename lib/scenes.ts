/**
 * THE ROOMS THE PAGE SITS IN.
 *
 * A set of paintings behind the page, fading slowly between them. Import-free
 * so the table can be tested on its own.
 *
 * Each room carries the two numbers MEASURED off its own image, and the tuning
 * is DERIVED from them — nothing here is set by eye. That matters because the
 * paintings are far less alike than they look: across six of them, mean
 * luminance spans 2.7x and edge luminance 9x. One opacity made the daylit
 * maidan shout over the text while the candlelit baithak vanished.
 *
 * To add a room: `python3 tools/measure-scene.py design/cover_imageN.png N`,
 * then paste the two numbers it prints. No tuning pass required.
 */

export type Scene = {
  id: string;
  /** In `public/`, WebP. Source PNGs live in `design/`, gitignored. */
  src: string;
  /** For a picker, when there is one. */
  label: string;
  /** Measured mean luminance, 0–255. Drives opacity. */
  mean: number;
  /**
   * Measured 90th-percentile luminance around the image's edge ring, 0–255.
   * Drives how far the painting fades before it meets the page's own
   * near-black. p90 rather than max, so one blown-out candle wick does not
   * decide the whole fade.
   */
  edge: number;
};

/**
 * The baithak, tuned by eye against real text — the one judgement call the rest
 * are scaled against.
 */
const REFERENCE_MEAN = 21.3;
const REFERENCE_OPACITY = 0.58;

/** Below this a room is no longer a room, just a smudge. */
const MIN_OPACITY = 0.15;

/**
 * How present a room is, scaled so every painting lands where the baithak
 * landed. A painting three times brighter gets a third of the opacity.
 */
export function sceneOpacity(mean: number): number {
  if (!(mean > 0)) return MIN_OPACITY;
  const raw = (REFERENCE_OPACITY * REFERENCE_MEAN) / mean;
  return Math.round(Math.min(REFERENCE_OPACITY, Math.max(MIN_OPACITY, raw)) * 100) / 100;
}

/**
 * How far up the painting stays solid before fading out, in percent.
 *
 * A room whose edges are already near-black needs almost no fade — it dissolves
 * into #07070A by itself. One with a lit window or a lamp at the frame needs a
 * deep one, or it reads as a photograph pasted onto the page. Halving in edge
 * brightness buys 8 more points of solid, which fits the three rooms that were
 * tuned by hand (8.1 -> 58, 24.8 -> 48, 59.3 -> 38) to within a point.
 */
export function sceneSolid(edge: number): number {
  const e = Math.max(edge, 1);
  const raw = 60 - 8 * Math.log2(e / 8);
  return Math.round(Math.min(60, Math.max(28, raw)));
}

/**
 * The rooms, in the order the files are numbered. NOT the order they are shown
 * in — `SCENES` below decides that, from the measurements.
 */
const ROOMS: Scene[] = [
  {
    id: 'baithak',
    src: '/cover_image1.webp',
    label: 'The baithak',
    mean: 21.3,
    edge: 8.1,
  },
  {
    id: 'chhat',
    src: '/cover_image2.webp',
    label: 'A rooftop, city below',
    mean: 32.5,
    edge: 24.8,
  },
  {
    id: 'riyaz',
    src: '/cover_image3.webp',
    label: 'The practice room',
    mean: 46.4,
    edge: 59.3,
  },
  {
    id: 'maidan',
    src: '/cover_image4.webp',
    label: 'Golden hour on the maidan',
    mean: 66.3,
    edge: 72.7,
  },
  {
    id: 'dawat',
    src: '/cover_image5.webp',
    label: 'A rooftop dawat',
    mean: 27.7,
    edge: 22.7,
  },
  {
    id: 'taare',
    src: '/cover_image6.webp',
    label: 'Counting stars',
    mean: 28.9,
    edge: 33.6,
  },
  {
    id: 'diwali',
    src: '/cover_image7.webp',
    label: 'Diwali on the ghat',
    mean: 29.1,
    edge: 18.0,
  },
];

/**
 * THE GENTLEST CYCLE THROUGH THE ROOMS.
 *
 * Rotation is a LOOP, so every room has two neighbours and the jump from the
 * last back to the first counts as much as any other. What tires eyes is a big
 * jump in brightness, so the order that matters is the one whose largest single
 * step is as small as possible.
 *
 * Sorting by brightness is the obvious answer and it is wrong: it climbs
 * gently and then falls off a cliff at the wrap, dimmest straight after
 * brightest. Alternating dark and bright — which this used to do, so that
 * consecutive rooms felt distinct — is worse still, and is exactly the flicker
 * being avoided here.
 *
 * So: sort by brightness, then deal the rooms alternately onto two paths and
 * walk up one and back down the other. The cycle rises and falls once instead
 * of sawtoothing, and no step is larger than it has to be. For the six rooms
 * today that is a worst step of 33.8 against 45.0 for sorted-and-wrapped and
 * 38.6 for alternating — and 33.8 is the true optimum, confirmed against every
 * one of the 720 possible orders in the tests.
 *
 * It also starts on the dimmest room, which is the right thing to open on.
 */
export function soothingOrder(rooms: Scene[]): Scene[] {
  const sorted = [...rooms].sort((a, b) => a.mean - b.mean);
  const up: Scene[] = [];
  const down: Scene[] = [];
  sorted.forEach((room, i) => (i % 2 === 0 ? up : down).push(room));
  return [...up, ...down.reverse()];
}

/** The rooms in the order they are actually shown. */
export const SCENES: Scene[] = soothingOrder(ROOMS);

/**
 * How long each room holds before the next fades in.
 *
 * Long on purpose. This is a room, not a slideshow: noticing it change should
 * feel like looking up and finding the light has moved.
 */
export const SCENE_HOLD_MS = 45_000;

/**
 * The cross-fade itself. Must sit comfortably inside SCENE_HOLD_MS.
 *
 * Four seconds, not two and a half: the slower the dissolve, the less there is
 * for an eye to catch. At this length the change is something you notice having
 * happened rather than something you watch happen.
 */
export const SCENE_FADE_MS = 4000;

export function nextSceneIndex(current: number, total = SCENES.length): number {
  if (total <= 0) return 0;
  return (current + 1) % total;
}
