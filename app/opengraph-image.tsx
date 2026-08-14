import { ImageResponse } from 'next/og';
import { SITE_TAGLINE } from '@/lib/site';

/**
 * The 1200x630 card that appears when the link is shared — WhatsApp, Slack,
 * Twitter/X, LinkedIn, iMessage, Google's own preview.
 *
 * Generated rather than committed as a binary, using `next/og` which ships with
 * Next (no new dependency, nothing to re-export by hand when the wording
 * changes). Rendered once at build and served from the CDN thereafter.
 *
 * Deliberately Latin-only text: the Devanagari wordmark would need a font file
 * fetched at render time, and a card that fails to generate is worse than a
 * card that says "Mehfil".
 */

export const alt = 'Mehfil — play any YouTube or Spotify playlist, distraction-free';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#07070A',
          position: 'relative',
        }}
      >
        {/* The two colour washes from the app's own backdrop, flattened. */}
        <div
          style={{
            position: 'absolute',
            top: -220,
            left: -160,
            width: 700,
            height: 700,
            borderRadius: 9999,
            background: 'radial-gradient(circle, rgba(200,162,74,0.30), transparent 65%)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            bottom: -260,
            right: -140,
            width: 640,
            height: 640,
            borderRadius: 9999,
            background: 'radial-gradient(circle, rgba(86,102,178,0.32), transparent 65%)',
          }}
        />

        <div
          style={{
            fontSize: 22,
            letterSpacing: 14,
            textTransform: 'uppercase',
            color: 'rgba(212,175,97,0.85)',
          }}
        >
          A listening room
        </div>

        <div
          style={{
            fontSize: 152,
            fontWeight: 700,
            color: '#F7F3EA',
            letterSpacing: -4,
            marginTop: 18,
            lineHeight: 1,
          }}
        >
          Mehfil
        </div>

        <div
          style={{
            fontSize: 38,
            color: 'rgba(247,243,234,0.72)',
            marginTop: 26,
            textAlign: 'center',
            maxWidth: 900,
          }}
        >
          {SITE_TAGLINE}
        </div>

        <div
          style={{
            display: 'flex',
            gap: 18,
            marginTop: 48,
            fontSize: 24,
            color: 'rgba(247,243,234,0.55)',
          }}
        >
          <span>YouTube</span>
          <span style={{ color: 'rgba(212,175,97,0.7)' }}>·</span>
          <span>YouTube Music</span>
          <span style={{ color: 'rgba(212,175,97,0.7)' }}>·</span>
          <span>Spotify</span>
        </div>
      </div>
    ),
    size,
  );
}
