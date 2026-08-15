'use client';

import { useEffect, useState } from 'react';
import type { Track } from '@/store/player';
import { caps } from '@/lib/device';
import { thumbUrl } from '@/lib/format';

/**
 * A song's picture, with somewhere to fall back to.
 *
 * There are up to three sources and none of them is reliable on its own:
 *
 *   - a Spotify import's own cover art, which exists before the song has been
 *     matched to any video;
 *   - the video thumbnail, once it has — YouTube does not have one for every
 *     video, and serves a 404 (or nothing at all) when it does not;
 *   - the playlist cover, which is better than a hole.
 *
 * So they are tried in order, moving on whenever one fails to load. The album
 * cover goes FIRST for anything imported: it is the real artwork rather than a
 * frame of a video, and it does not change under the listener when the match
 * finally lands.
 */
export default function Artwork({
  track,
  listArt,
  className,
  width,
  height,
  eager = false,
  fallback,
}: {
  track: Track;
  listArt: string | null;
  className: string;
  width: number;
  height: number;
  eager?: boolean;
  /** Shown when every source has failed, or there is nothing to show yet. */
  fallback: React.ReactNode;
}) {
  const sources = [
    track.art,
    track.id ? thumbUrl(track.id, caps().slowNetwork) : null,
    listArt,
  ].filter((s): s is string => Boolean(s));

  const [failed, setFailed] = useState(0);

  // A new song starts again from its first source; without this the failure
  // count carries over and the next track skips straight past its own cover.
  useEffect(() => setFailed(0), [track.id, track.art]);

  const src = sources[failed];
  if (!src) return <>{fallback}</>;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={src}
      src={src}
      alt=""
      width={width}
      height={height}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed((n) => n + 1)}
      className={className}
    />
  );
}
