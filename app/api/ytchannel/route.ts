import { NextResponse } from 'next/server';
import { withEncryptedResponse } from '@/lib/responseEncryption';
import { fetchChannelPlaylists } from '@/lib/ytchannel';
import { channelPath } from '@/lib/ytchannelParse';

/**
 * Every public playlist on a YouTube channel — the connector behind "bring my
 * playlists across".
 *
 * The channel is parsed to a path segment BEFORE it is used, in
 * `channelPath`, and this route refuses anything that does not come back from
 * it. That check is the whole security story here: the segment is concatenated
 * into a URL the server then fetches, so accepting a loose string would let a
 * caller point this at any host they liked.
 */

export const runtime = 'nodejs';

/** What one request is willing to fetch. Twelve pages of thirty, upstream. */
const MAX = 200;

export const GET = withEncryptedResponse(async (request) => {
  const channel = new URL(request.url).searchParams.get('channel') ?? '';
  const path = channelPath(channel);

  if (!path) {
    return NextResponse.json(
      {
        error:
          'That is not a YouTube channel link. Open your channel on YouTube and copy the address — it looks like youtube.com/@yourname.',
      },
      { status: 400 },
    );
  }

  const page = await fetchChannelPlaylists(path, MAX);

  if (!page) {
    return NextResponse.json(
      { error: 'Could not read that channel. Check the link, or try again in a moment.' },
      { status: 404 },
    );
  }

  if (!page.playlists.length) {
    return NextResponse.json(
      {
        error:
          'That channel has no public playlists. Private playlists and Liked Songs cannot be read here — only ones anybody could open.',
      },
      { status: 404 },
    );
  }

  return NextResponse.json(
    { channel: page.channel, playlists: page.playlists, more: page.continuation === 'more' },
    { headers: { 'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=86400' } },
  );
});
