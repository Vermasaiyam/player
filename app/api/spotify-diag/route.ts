import { NextResponse } from 'next/server';
import { spotifyApiConfigured, fetchSpotifyListViaApi } from '@/lib/spotifyApi';

/**
 * TEMPORARY diagnostic: is the official Spotify API path live, and where does it
 * break? Returns ONLY booleans + counts — never any key material. Removed once
 * the integration is confirmed.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const configured = spotifyApiConfigured();
  let apiCount = -1; // -1 threw, -2 API returned null (token/fetch failed), >=0 ok
  let note: string | null = null;
  try {
    const r = await fetchSpotifyListViaApi('playlist', '5Rrf7mqN8uus2AaQQQNdc1');
    apiCount = r ? r.tracks.length : -2;
  } catch (e) {
    note = (e instanceof Error ? e.name + ': ' + e.message : String(e)).slice(0, 140);
  }
  return NextResponse.json(
    { configured, apiCount, note },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
