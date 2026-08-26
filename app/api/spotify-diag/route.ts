import { NextResponse } from 'next/server';

/**
 * TEMPORARY diagnostic: why does the official Spotify path fail? Reports only
 * status codes and Spotify's own error strings (e.g. "invalid_client") — NEVER
 * the client id/secret or the access token. Removed once confirmed.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const id = process.env.SPOTIFY_CLIENT_ID ?? '';
  const secret = process.env.SPOTIFY_CLIENT_SECRET ?? '';
  const out: Record<string, unknown> = {
    idPresent: Boolean(id),
    secretPresent: Boolean(secret),
    idLen: id.length, // length only, so a stray space/newline is visible — no value
    secretLen: secret.length,
  };

  try {
    const tok = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
      },
      body: 'grant_type=client_credentials',
    });
    out.tokenStatus = tok.status;
    const data = (await tok.json()) as { access_token?: string; error?: string; error_description?: string };
    out.tokenOk = Boolean(data.access_token);
    out.tokenError = data.error ?? null; // "invalid_client" etc — safe
    out.tokenErrorDesc = data.error_description ?? null;

    if (data.access_token) {
      const pl = await fetch(
        'https://api.spotify.com/v1/playlists/5Rrf7mqN8uus2AaQQQNdc1/tracks?limit=100&offset=0',
        { headers: { Authorization: `Bearer ${data.access_token}` } },
      );
      out.playlistStatus = pl.status;
      const body = (await pl.json()) as { items?: unknown[]; next?: string | null; error?: { message?: string } };
      out.playlistItems = body.items?.length ?? null;
      out.playlistHasNext = Boolean(body.next);
      out.playlistError = body.error?.message ?? null;
    }
  } catch (e) {
    out.threw = (e instanceof Error ? e.name + ': ' + e.message : String(e)).slice(0, 140);
  }

  return NextResponse.json(out, { headers: { 'Cache-Control': 'no-store' } });
}
