import { NextResponse } from 'next/server';
import { withEncryptedResponse } from '@/lib/responseEncryption';
import { searchSaavn } from '@/lib/saavn';

/**
 * A genre/artist query → a LIST of matching songs from JioSaavn, for the
 * onboarding wizard and the "Made for you" home shelf.
 *
 * Server-side because JioSaavn's endpoint sends no CORS headers. Display fields
 * only (title/artist/art/length) — playback resolves each song on demand like
 * an imported track, so no media URL leaves here.
 */

export const runtime = 'nodejs';
// `q` is copied into an upstream search URL; without a cap a megabyte of `q`
// becomes a megabyte of outbound request.
const MAX_QUERY_LENGTH = 120;

export const GET = withEncryptedResponse(async (request) => {
  const q = (new URL(request.url).searchParams.get('q') ?? '')
    .trim()
    .slice(0, MAX_QUERY_LENGTH);
  if (!q) {
    return NextResponse.json({ error: 'q is required' }, { status: 400 });
  }
  const results = await searchSaavn(q, 20);
  return NextResponse.json({ results });
});
