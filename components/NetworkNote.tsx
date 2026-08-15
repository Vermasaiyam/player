'use client';

import { useEffect, useState } from 'react';
import { caps } from '@/lib/device';

/**
 * Two honest signals for bad conditions: offline, and "we already turned things
 * down for you". Silent otherwise.
 */
export default function NetworkNote() {
  const [offline, setOffline] = useState(false);
  const [lite, setLite] = useState(false);

  useEffect(() => {
    setOffline(!navigator.onLine);
    setLite(caps().lite);
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  if (offline) {
    return (
      <p className="pill !border-red-400/25 !bg-red-500/10 !text-[0.71875rem] !text-red-200">
        <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
        No internet — the music will carry on once you are back online
      </p>
    );
  }

  if (lite) {
    return (
      <p className="text-[0.65625rem] text-cream-600/80">
        Saving data — keeping things light so the music does not stop
      </p>
    );
  }

  return null;
}
