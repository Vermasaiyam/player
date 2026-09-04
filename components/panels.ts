'use client';

import dynamic from 'next/dynamic';
import type { ComponentType } from 'react';
import { caps } from '@/lib/device';

/**
 * THE DIALOGS, SPLIT OUT OF THE FIRST LOAD.
 *
 * Every component here is a closed panel on arrival — an `aria-modal` sheet
 * that slides in when something is pressed. Imported statically they were still
 * parsed and executed before the first note played: sixteen panels, ~4,000
 * lines, inside a single 356KB page chunk, on a page whose whole promise is
 * that it works on a cheap phone and a weak connection.
 *
 * `ssr: false` because none of them render anything until opened, so there is
 * nothing for the server to send and the initial HTML gets smaller too.
 *
 * WHAT IS DELIBERATELY NOT HERE: `About`, `Faq`, `FaqSchema` and `Footer` stay
 * statically imported in page.tsx. They are read by crawlers, and FaqSchema's
 * FAQPage markup is only valid where the answers it describes are actually
 * visible — splitting them would strip the answers out of the served HTML and
 * invalidate the structured data. `Crossfade`, `Toasts` and `MiniPlayer` stay
 * too: they are on the playback path and are expected to appear without a
 * fetch first.
 *
 * `warmPanels()` at the bottom is the other half of this and is not optional.
 */

/** Every panel reads the store rather than taking props. */
type Panel = ComponentType;

const loaders: Array<() => Promise<unknown>> = [];

/**
 * `dynamic()`, remembering the loader so `warmPanels()` can pull the same
 * chunk. Calling the same `import()` twice is deduped by the bundler, so the
 * warm-up and the real render resolve to one download.
 */
function panel(load: () => Promise<{ default: Panel }>): Panel {
  loaders.push(load);
  return dynamic(load, { ssr: false });
}

export const Tour = panel(() => import('@/components/Tour'));
export const Onboarding = panel(() => import('@/components/Onboarding'));
export const Queue = panel(() => import('@/components/Queue'));
export const LibrarySheet = panel(() => import('@/components/LibrarySheet'));
export const Insights = panel(() => import('@/components/Insights'));
export const Recap = panel(() => import('@/components/Recap'));
export const AddToPlaylist = panel(() => import('@/components/AddToPlaylist'));
export const AuthSheet = panel(() => import('@/components/AuthSheet'));
export const JamSheet = panel(() => import('@/components/JamSheet'));
export const MergeChoice = panel(() => import('@/components/MergeChoice'));
export const PlaylistDetail = panel(() => import('@/components/PlaylistDetail'));
export const ArtistDetail = panel(() => import('@/components/ArtistDetail'));
export const ArtistsSheet = panel(() => import('@/components/ArtistsSheet'));
export const ShareSheet = panel(() => import('@/components/ShareSheet'));
export const Lyrics = panel(() => import('@/components/Lyrics'));
export const DebugLog = panel(() => import('@/components/DebugLog'));

let warmed = false;

/**
 * Pull the panel chunks once the page has gone quiet.
 *
 * WITHOUT THIS, SPLITTING IS A BAD TRADE. It would buy a faster first load by
 * selling a stall the first time anyone presses Queue — starting a fetch at the
 * exact moment someone is waiting, on the exact connection least able to serve
 * it. Fetching during idle instead spends the same bytes when nobody is
 * waiting, so the first open is as instant as it was before.
 *
 * `requestIdleCallback` and not a timer: it waits for a frame with time left
 * over, which on a slow phone is genuinely later than any fixed delay would
 * guess. Safari has never shipped it, hence the timeout fallback.
 *
 * A SLOW CONNECTION OPTS OUT, and that is the whole reason this is a function
 * and not an unconditional import. `requestIdleCallback` means the CPU is idle;
 * it says nothing about the radio. On 2G or 3G — or with Save-Data asked for —
 * these chunks would be pulled speculatively across the same thin link that the
 * next paste needs for artwork, metadata and the audio itself, to save a wait
 * on a panel that may never be opened. So there they are not warmed at all and
 * `dynamic` fetches each one when it is genuinely needed. Paste-and-play is the
 * promise; a sheet opening half a second later is not.
 */
export function warmPanels(): void {
  if (typeof window === 'undefined' || warmed) return;
  warmed = true;
  if (caps().slowNetwork) return; // covers Save-Data too — see lib/device.ts

  const run = () => {
    // Failures are ignored on purpose: a chunk that will not load now is
    // retried by `dynamic` when the panel is really opened, and a warm-up has
    // no business surfacing an error to someone who is only listening.
    for (const load of loaders) void load().catch(() => {});
  };

  // Not in lib.dom yet, so it is declared here rather than asserted at the call.
  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (w.requestIdleCallback) w.requestIdleCallback(run, { timeout: 4000 });
  else w.setTimeout(run, 2000);
}
