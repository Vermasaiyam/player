'use client';

import { useEffect, useState } from 'react';
import { desktopOs } from '@/lib/installPrompt';

/**
 * Renders its children only on the named kind of device — a computer, or a
 * phone/tablet — and nothing until the browser has said which. Lets a
 * server-rendered page keep desktop-only or phone-only sections without
 * splitting into two pages.
 */
export default function DeviceOnly({ kind, children }: { kind: 'desktop' | 'phone'; children: React.ReactNode }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const desktop = desktopOs() !== null;
    setShow(kind === 'desktop' ? desktop : !desktop);
  }, [kind]);
  return show ? <>{children}</> : null;
}
