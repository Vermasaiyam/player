/**
 * Twitter/X reads its own `twitter:image` rather than falling back to
 * `og:image`, so the card needs its own route — but not its own artwork.
 * Re-exported from the Open Graph image so there is exactly one design to keep
 * in step.
 */
export { default, alt, size, contentType } from './opengraph-image';
