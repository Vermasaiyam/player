/**
 * JAM — every device in the room playing the same song at the same moment.
 *
 * The hard part is not sharing what is playing, it is sharing WHEN. Two phones
 * told "play track 3" start it whenever each of them happens to finish
 * buffering, which is a second or two apart and sounds like an echo rather than
 * one loud room.
 *
 * So nothing here says "play". A jam publishes a TIMELINE — this song, this
 * many seconds into it, as of this instant on a shared clock — and every device
 * works out where it should be and puts itself there. A device that joins
 * late, or comes back from a lock screen, or buffers for three seconds, lands
 * in the right place for the same reason: it is answering the same question.
 *
 * The shared clock is the server's. Each device measures its own offset from it
 * once when it joins (see `lib/jamRoom`), because a phone's clock can be
 * minutes out and every one of those minutes would be an error here.
 *
 * WHAT THIS IS NOT: literal proximity. A browser cannot see the devices around
 * it — no Bluetooth, no local discovery — so a jam is joined with a short code
 * or the link that carries it. Devices in the same room is what it is FOR;
 * being in the same room is not how they find each other.
 *
 * No imports, so all of it can be tested without Firestore, a store or a clock.
 */

/**
 * No I, O, 0, 1, 8 or B: this gets read aloud across a room and typed by
 * someone who is dancing. Every pair those characters could be confused for is
 * one wrong room.
 */
export const JAM_ALPHABET = 'ACDEFGHJKLMNPQRSTUVWXYZ2345679';
export const JAM_CODE_LENGTH = 6;

/** A code from a random source. Injected so the shape can be tested. */
export function jamCode(random: () => number = Math.random): string {
  let out = '';
  for (let i = 0; i < JAM_CODE_LENGTH; i++) {
    out += JAM_ALPHABET[Math.floor(random() * JAM_ALPHABET.length) % JAM_ALPHABET.length];
  }
  return out;
}

/**
 * What someone typed, as a code — or null.
 *
 * Lowercase, spaces and dashes are all things people add; none of them is a
 * reason to refuse. A character that is not in the alphabet at all IS: it means
 * they misread one, and sending them to a room that does not exist is a worse
 * answer than saying the code is wrong.
 */
export function readJamCode(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase().replace(/[\s-]+/g, '');
  if (cleaned.length !== JAM_CODE_LENGTH) return null;
  for (const c of cleaned) if (!JAM_ALPHABET.includes(c)) return null;
  return cleaned;
}

/** Pull a jam code out of a shared link, if it carries one. */
export function jamFromUrl(url: string): string | null {
  const match = /[?&]jam=([^&#]+)/i.exec(url);
  return match ? readJamCode(decodeURIComponent(match[1])) : null;
}

/** What everyone in the room is playing, and from when. */
export type JamTimeline = {
  /** The video every device should be on. Null while a jam has nothing yet. */
  videoId: string | null;
  title?: string | null;
  artist?: string | null;
  art?: string | null;
  /** Seconds into the song at `since`. */
  position: number;
  /** The instant `position` was true, on the SERVER clock, in ms. */
  since: number;
  playing: boolean;
  rate: number;
};

/**
 * A song's identity for the room — its videoId when it has one, else its
 * title+artist. Two devices that resolved the SAME song by different routes (the
 * host from JioSaavn, a guest from YouTube) share a key, so the room tracks "the
 * same song" even when one side has no videoId. It also lets an audio-only song
 * (no videoId at all) sync, which keying on videoId could not.
 */
export function jamSongKey(
  videoId: string | null | undefined,
  title: string | null | undefined,
  artist: string | null | undefined,
): string {
  if (videoId) return `v:${videoId}`;
  const t = (title ?? '').trim().toLowerCase();
  if (!t) return '';
  const a = (artist ?? '').trim().toLowerCase();
  return `s:${t}|${a}`;
}

/** Who is allowed to change what everyone hears. */
export function canControl(jam: { host: string; open: boolean }, uid: string | null): boolean {
  if (!uid) return false;
  return jam.open || jam.host === uid;
}

/**
 * Where the song should be, right now, for everybody.
 *
 * A paused jam is frozen at `position` — the clock stops with it, or every
 * device would race ahead while nothing was playing and jump on resume.
 */
export function jamTarget(t: JamTimeline, serverNowMs: number): number {
  if (!t.playing) return Math.max(0, t.position);
  const elapsed = ((serverNowMs - t.since) / 1000) * (t.rate || 1);
  return Math.max(0, t.position + elapsed);
}

/**
 * CATCHING UP WITHOUT ANYONE HEARING IT.
 *
 * Seeking to fix drift was the wrong instrument. A seek is a stutter and, on
 * the embed, a re-buffer — so the threshold had to be loose enough that the
 * cure was rarer than the disease, and 1.2s of loose is a flange in a room with
 * two devices in it. It sounded exactly as bad as being out of sync, which is
 * the thing it was supposed to fix.
 *
 * So small errors are corrected by SPEED instead. Three percent is inaudible —
 * far under the ~6% where anyone hears a pitch change, and both players hold
 * pitch anyway — and a device 300ms out closes that in ten seconds without a
 * single break in the sound. A seek is kept for the case it is actually right
 * for: an error so large the device is somewhere else in the song entirely.
 *
 * Two thresholds, not one, because a single one oscillates: start correcting at
 * START, stop at STOP, and in between leave it alone.
 */
export const JAM_NUDGE_START = 0.25;
export const JAM_NUDGE_STOP = 0.06;
export const JAM_NUDGE = 0.03;

/** Past this the device is somewhere else in the song; speed cannot fix that. */
export const JAM_SEEK = 0.9;

/**
 * A device that is buffering is not behind, it is stopped — and it will be
 * behind by exactly as much as it buffered. Correcting during the buffer makes
 * it seek to a place it then has to buffer for again. This is how long after a
 * correction to leave the next one alone.
 */
export const JAM_SETTLE_MS = 2500;

export type JamFollow = {
  /**
   * The room is on a different song — load it. This is the song's `jamSongKey`
   * (not a bare videoId): the follower rebuilds the track from the whole
   * timeline (title/artist/videoId/art) so it resolves the SAME source the host
   * did — JioSaavn-first — instead of re-resolving a bare id as YouTube (which
   * could fall to video). Non-null means "load"; the value is the identity.
   */
  load: string | null;
  /** Seek here: same song, but somewhere else in it. */
  seekTo: number | null;
  /** Start or stop, when the room disagrees with this device. */
  setPlaying: boolean | null;
  /**
   * What the player should actually RUN at — the room's speed, times a few
   * percent while this device closes a gap. Never the room's setting on its
   * own, and never written back to the room: a nudge is this device catching
   * up, not a decision anybody made.
   */
  playerRate: number | null;
  /** Whether this device is mid-catch-up, to be handed back next time. */
  nudging: boolean;
};

export const JAM_NOTHING: JamFollow = {
  load: null,
  seekTo: null,
  setPlaying: null,
  playerRate: null,
  nudging: false,
};

/**
 * What this device has to do to be in the room — the whole follower, as one
 * pure function.
 *
 * `correctedAgoMs` is what stops a correction loop: after a seek the player
 * reports the OLD position for a moment, which reads as more drift, which
 * seeks again, which never settles. See JAM_SETTLE_MS.
 */
export function jamFollow(o: {
  local: {
    videoId: string | null;
    title?: string | null;
    artist?: string | null;
    position: number;
    playing: boolean;
    rate: number;
    buffering?: boolean;
  };
  remote: JamTimeline;
  serverNowMs: number;
  correctedAgoMs?: number;
  /** Whether the last call left this device catching up. */
  nudging?: boolean;
}): JamFollow {
  const { local, remote, serverNowMs } = o;
  const settled = (o.correctedAgoMs ?? Infinity) >= JAM_SETTLE_MS;
  const roomRate = remote.rate || 1;

  // Nothing is playing in the room yet — a jam that has just been made. Keyed by
  // identity, not videoId, so an audio-only song (no videoId) still counts.
  const remoteKey = jamSongKey(remote.videoId, remote.title, remote.artist);
  if (!remoteKey) return JAM_NOTHING;

  const target = jamTarget(remote, serverNowMs);

  // A different song: everything else follows from the load, and asking for a
  // seek on a video that is about to be replaced is a wasted round trip.
  if (jamSongKey(local.videoId, local.title, local.artist) !== remoteKey) {
    return {
      load: remoteKey,
      seekTo: target,
      setPlaying: remote.playing,
      playerRate: roomRate,
      nudging: false,
    };
  }

  const out: JamFollow = { ...JAM_NOTHING };
  if (local.playing !== remote.playing) out.setPlaying = remote.playing;

  /**
   * Drift is only meaningful against a player that is actually running. A
   * buffering one is stopped, and a paused room is not drifting at all — both
   * are put back exactly on the room's speed so nothing is left running fast.
   */
  if (!remote.playing || local.buffering || !settled) {
    if (Math.abs((local.rate || 1) - roomRate) > 0.001) out.playerRate = roomRate;
    return out;
  }

  const drift = local.position - target; // positive: this device is ahead
  const size = Math.abs(drift);

  if (size > JAM_SEEK) {
    out.seekTo = target;
    out.playerRate = roomRate;
    return out;
  }

  // Hysteresis: start correcting at START, stop at STOP, leave it alone between
  // — one threshold would switch on and off around its own boundary for ever.
  const nudging = o.nudging ? size > JAM_NUDGE_STOP : size > JAM_NUDGE_START;
  out.nudging = nudging;
  const wanted = nudging ? roomRate * (drift > 0 ? 1 - JAM_NUDGE : 1 + JAM_NUDGE) : roomRate;
  if (Math.abs((local.rate || 1) - wanted) > 0.001) out.playerRate = wanted;
  return out;
}

/**
 * Whether what this device just did is worth telling the room about.
 *
 * Position is left out on purpose. It advances twice a second on its own, and
 * publishing that would be a write twice a second per device for something
 * every other device can already work out from the timeline it has.
 */
export function jamChanged(a: JamTimeline | null, b: JamTimeline): boolean {
  if (!a) return true;
  if (
    jamSongKey(a.videoId, a.title, a.artist) !== jamSongKey(b.videoId, b.title, b.artist) ||
    a.playing !== b.playing
  )
    return true;
  if (Math.abs((a.rate || 1) - (b.rate || 1)) > 0.001) return true;
  // A seek: the same song at a position the old timeline does not predict.
  return Math.abs(jamTarget(a, b.since) - b.position) > 1;
}
