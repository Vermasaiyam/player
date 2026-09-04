'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Scan a jam QR with the device camera, in the sheet. Uses the native
 * BarcodeDetector (Chrome / Edge / Android WebView) — zero dependencies, just
 * getUserMedia + a <video>. It is NOT on iOS Safari or Firefox; there we say so
 * and the code field below is the way in. Calls onCode with the raw decoded
 * string (a ?jam= link or a bare code) — the caller parses it.
 */
export function JamScanner({ onCode, onClose }: { onCode: (raw: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const supported = typeof window !== 'undefined' && 'BarcodeDetector' in window;

  useEffect(() => {
    if (!supported) {
      setError('Scanning is not supported in this browser — type the code below instead.');
      return;
    }
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopped = false;
    // BarcodeDetector isn't in the TS DOM lib yet.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const detector = new (window as any).BarcodeDetector({ formats: ['qr_code'] });

    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const v = videoRef.current;
        if (!v) return;
        v.srcObject = stream;
        await v.play();
        const tick = async () => {
          if (stopped || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            const raw = codes[0]?.rawValue;
            if (raw) {
              onCode(raw);
              return; // stop; the effect cleanup releases the camera
            }
          } catch {
            /* a transient decode error — keep looking */
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      } catch {
        setError('Could not open the camera. Allow camera access, or type the code below.');
      }
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [supported, onCode]);

  return (
    <div className="mt-3">
      {error ? (
        <p className="text-[0.78125rem] text-cream-400">{error}</p>
      ) : (
        <div className="overflow-hidden rounded-xl bg-black ring-1 ring-white/10">
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <video ref={videoRef} playsInline muted className="mx-auto max-h-[42vh] w-full object-cover" />
        </div>
      )}
      <button
        type="button"
        onClick={onClose}
        className="mt-2 text-[0.78125rem] text-cream-400 transition hover:text-cream-50"
      >
        Cancel
      </button>
    </div>
  );
}
