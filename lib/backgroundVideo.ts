import { create } from 'zustand';

/**
 * Lets an overlay that plays its OWN sound (the corner ad's fullscreen modal)
 * suspend Spotlight's reel while it's open — without Spotlight and the corner
 * ad needing to know about each other's `<video>` element.
 *
 * Both are muted/no-audio-focus videos (see Reels.tsx, Ads.tsx's AdCreative),
 * so nothing in the browser silences one for the other on its own; the corner
 * modal and the main song already pause each other ad hoc (AdCreative's own
 * `pausedMusic` ref), but that only ever touched the song, never a reel
 * playing independently in the background.
 */
export const useBackgroundVideoSuspended = create<{
  suspended: boolean;
  setSuspended: (v: boolean) => void;
}>((set) => ({
  suspended: false,
  setSuspended: (v) => set({ suspended: v }),
}));
