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
export const JAM_ALPHABET = 'ACDEFGHJKLMNPQRSTUVWXYZ23456790'.replace('0', '');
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
 * How far out a device may be before it is worth correcting.
 *
 * Not as tight as it could be, deliberately. A seek is audible — a stutter, and
 * on the embed a re-buffer — so correcting a 200ms error makes the room sound
 * worse than the error did. Anything under this is inside the spread you get
 * from three devices decoding three streams anyway; past it, one device is
 * playing a different part of the song and that is the thing being fixed.
 */
export const JAM_DRIFT = 1.2;

/**
 * A device that is buffering is not behind, it is stopped — and it will be
 * behind by exactly as much as it buffered. Correcting during the buffer makes
 * it seek to a place it then has to buffer for again. This is how long after a
 * correction to leave the next one alone.
 */
export const JAM_SETTLE_MS = 2500;

export type JamFollow = {
  /** Load this video: the room is on a different song. */
  load: string | null;
  /** Seek here: same song, too far out of step. */
  seekTo: number | null;
  /** Start or stop, when the room disagrees with this device. */
  setPlaying: boolean | null;
  /** Match the room's speed, or the drift comes straight back. */
  setRate: number | null;
};

export const JAM_NOTHING: JamFollow = { load: null, seekTo: null, setPlaying: null, setRate: null };

/**
 * What this device has to do to be in the room — the whole follower, as one
 * pure function.
 *
 * `correctedAgoMs` is what stops a correction loop: after a seek the player
 * reports the OLD position for a moment, which reads as more drift, which
 * seeks again, which never settles. See JAM_SETTLE_MS.
 */
export function jamFollow(o: {
  local: { videoId: string | null; position: number; playing: boolean; rate: number; buffering?: boolean };
  remote: JamTimeline;
  serverNowMs: number;
  correctedAgoMs?: number;
  drift?: number;
}): JamFollow {
  const { local, remote, serverNowMs } = o;
  const drift = o.drift ?? JAM_DRIFT;
  const settled = (o.correctedAgoMs ?? Infinity) >= JAM_SETTLE_MS;

  // Nothing is playing in the room yet — a jam that has just been made.
  if (!remote.videoId) return JAM_NOTHING;

  const target = jamTarget(remote, serverNowMs);

  // A different song: everything else follows from the load, and asking for a
  // seek on a video that is about to be replaced is a wasted round trip.
  if (local.videoId !== remote.videoId) {
    return { load: remote.videoId, seekTo: target, setPlaying: remote.playing, setRate: remote.rate };
  }

  const out: JamFollow = { ...JAM_NOTHING };
  if (local.playing !== remote.playing) out.setPlaying = remote.playing;
  if (Math.abs((local.rate || 1) - (remote.rate || 1)) > 0.001) out.setRate = remote.rate;

  // Drift is only meaningful against a player that is actually running: a
  // buffering one is stopped, and its position is where it will resume.
  if (settled && !local.buffering && Math.abs(local.position - target) > drift) {
    out.seekTo = target;
  }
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
  if (a.videoId !== b.videoId || a.playing !== b.playing) return true;
  if (Math.abs((a.rate || 1) - (b.rate || 1)) > 0.001) return true;
  // A seek: the same song at a position the old timeline does not predict.
  return Math.abs(jamTarget(a, b.since) - b.position) > 1;
}
