'use client';

import { useEffect } from 'react';
import { reportError } from '@/lib/errors';

/**
 * The last-resort safety net, one level above app/error.tsx. Next's route-level
 * error boundary (error.tsx) sits INSIDE the root layout, so it can't catch a
 * throw from the root layout itself or from error.tsx. global-error replaces the
 * whole document when that happens — it must render its own <html>/<body>, and
 * gets no layout, fonts or CSS classes, so it is styled inline.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => reportError('boundary', error), [error]);
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 24,
          padding: '0 24px',
          textAlign: 'center',
          background: '#07070A',
          color: '#F5EFE0',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        <div style={{ maxWidth: 360 }}>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, margin: 0 }}>Something slipped</h1>
          <p style={{ marginTop: 12, lineHeight: 1.6, color: '#B9B29F', fontSize: '0.9375rem' }}>
            Mehfil ran into an unexpected error. Reload to start fresh.
          </p>
        </div>
        <button
          type="button"
          onClick={() => reset()}
          style={{
            border: 'none',
            borderRadius: 999,
            background: '#E7C46A',
            color: '#07070A',
            padding: '10px 24px',
            fontSize: '0.875rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Reload
        </button>
      </body>
    </html>
  );
}
