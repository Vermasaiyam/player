'use client';

import { useEffect, useState } from 'react';
import type { DeviceKind } from '@/lib/deviceOs';
import { deviceKind } from '@/lib/installPrompt';

/**
 * Show a block only on the devices it can possibly help.
 *
 * The Download page offered the Android file to everyone. On a Mac that is a
 * file you cannot run; on an iPhone it is worse, because iOS cannot sideload at
 * all — so the one button on the page was a dead end for every iPhone visitor.
 * A button that cannot work is not a smaller problem than a missing one.
 *
 * `showBeforeKnown` IS THE POINT, and it is why this is not a one-liner.
 * Nothing can know the device until the browser runs, so a naive version
 * renders nothing on the server and the page's main action pops in after
 * hydration — a blank space exactly where the button belongs. The Android card
 * passes this flag, so the server sends it, every visitor sees an action
 * immediately, and the two minority devices quietly swap it for theirs a frame
 * later. It also keeps the APK link in the served HTML, which is what the
 * download page is meant to rank for.
 *
 * `other` — an unrecognised browser — is treated as Android, which is what the
 * page assumed for everyone before it could tell the difference.
 */
export default function DeviceOnly({
  on,
  children,
  showBeforeKnown = false,
}: {
  on: DeviceKind[];
  children: React.ReactNode;
  showBeforeKnown?: boolean;
}) {
  const [kind, setKind] = useState<DeviceKind | null>(null);
  useEffect(() => setKind(deviceKind()), []);

  const visible =
    kind === null ? showBeforeKnown : on.includes(kind === 'other' ? 'android' : kind);
  return visible ? <>{children}</> : null;
}
