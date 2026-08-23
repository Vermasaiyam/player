/**
 * The room a jam lives in: one Firestore document every device watches.
 *
 * All the thinking is in `lib/jam` — this only carries it over the wire, plus
 * the one thing that cannot be pure: agreeing on what time it is.
 *
 * THE CLOCK IS THE WHOLE PROBLEM. A phone's clock is routinely a minute out,
 * and a minute here is a minute of the song. So no device trusts its own: each
 * measures its offset from the server once when it joins, and every timestamp
 * written or read is on that shared clock.
 */

import { firebaseEnabled } from '@/lib/firebase';
import { firestore } from '@/lib/sync';
import { usePlayer } from '@/store/player';
import { jamCode, type JamTimeline } from '@/lib/jam';

export type JamRoom = {
  code: string;
  host: string;
  hostName: string;
  /** Anyone in the room may change what plays, not just whoever started it. */
  open: boolean;
};

const ROOMS = 'jams';

// ── the shared clock ────────────────────────────────────────────────────────

let offset = 0;
let measured = false;

/** Now, on the server's clock. The only time anything here should ask for. */
export function serverNow(): number {
  return Date.now() + offset;
}

/**
 * One round trip, once per session.
 *
 * Write a server timestamp, read it straight back, and put the answer in the
 * middle of the two local readings — so the error is half the round trip
 * rather than the whole of it, and never the device's clock being wrong.
 *
 * Failing is not fatal: an unmeasured offset is zero, which is exactly the
 * behaviour of trusting the device, and a room whose devices are a second
 * apart is still a room.
 */
async function measureClock(): Promise<void> {
  if (measured) return;
  try {
    const { mod, db } = await firestore();
    const uid = usePlayer.getState().user?.uid;
    if (!uid) return;
    const ref = mod.doc(db, ROOMS, '_clock', 'pings', uid);
    const before = Date.now();
    await mod.setDoc(ref, { at: mod.serverTimestamp() });
    const snap = await mod.getDocFromServer(ref);
    const after = Date.now();
    const at = snap.data()?.at;
    const server = at && typeof at.toMillis === 'function' ? (at.toMillis() as number) : 0;
    if (server > 0) {
      offset = server - (before + after) / 2;
      measured = true;
    }
  } catch {
    /* offline, or rules refused the ping — zero offset is the safe default */
  }
}

// ── the room ────────────────────────────────────────────────────────────────

type Doc = JamRoom & JamTimeline & { updatedBy: string };

function readDoc(code: string, data: Record<string, unknown>): Doc | null {
  if (typeof data.host !== 'string') return null;
  return {
    code,
    host: data.host,
    hostName: typeof data.hostName === 'string' ? data.hostName : 'Someone',
    open: data.open === true,
    videoId: typeof data.videoId === 'string' ? data.videoId : null,
    title: typeof data.title === 'string' ? data.title : null,
    artist: typeof data.artist === 'string' ? data.artist : null,
    art: typeof data.art === 'string' ? data.art : null,
    position: typeof data.position === 'number' ? data.position : 0,
    since: typeof data.since === 'number' ? data.since : 0,
    playing: data.playing === true,
    rate: typeof data.rate === 'number' ? data.rate : 1,
    updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : '',
  };
}

/** Start one. Returns the code to read out, or null if it could not be made. */
export async function createJam(open: boolean): Promise<string | null> {
  if (!firebaseEnabled) return null;
  const user = usePlayer.getState().user;
  if (!user) return null;
  try {
    const { mod, db } = await firestore();
    await measureClock();
    /**
     * Three attempts at a free code. Six characters from a 29-letter alphabet
     * is ~600 million rooms, so a collision means the first pick was unlucky
     * rather than that the space is full — and a fourth attempt would be
     * telling the user about a problem they cannot do anything about.
     */
    for (let i = 0; i < 3; i++) {
      const code = jamCode();
      const ref = mod.doc(db, ROOMS, code);
      if ((await mod.getDoc(ref)).exists()) continue;
      await mod.setDoc(ref, {
        host: user.uid,
        hostName: user.name,
        open,
        videoId: null,
        position: 0,
        since: serverNow(),
        playing: false,
        rate: 1,
        updatedBy: user.uid,
        createdAt: mod.serverTimestamp(),
      });
      return code;
    }
  } catch {
    /* offline, or rules refused the write */
  }
  return null;
}

/** Is there a room with this code? Returns it, so joining is one read. */
export async function findJam(code: string): Promise<JamRoom | null> {
  if (!firebaseEnabled) return null;
  try {
    const { mod, db } = await firestore();
    await measureClock();
    const snap = await mod.getDoc(mod.doc(db, ROOMS, code));
    if (!snap.exists()) return null;
    const doc = readDoc(code, snap.data() as Record<string, unknown>);
    return doc && { code, host: doc.host, hostName: doc.hostName, open: doc.open };
  } catch {
    return null;
  }
}

/**
 * Watch a room. Every change to the timeline arrives here, and so does the room
 * being ended — `onEnded` fires when the document goes, which is what tells a
 * guest the jam is over rather than leaving them on a song that stopped
 * updating.
 */
export async function watchJam(
  code: string,
  onDoc: (doc: Doc) => void,
  onEnded: () => void,
): Promise<() => void> {
  if (!firebaseEnabled) return () => {};
  const { mod, db } = await firestore();
  await measureClock();
  return mod.onSnapshot(
    mod.doc(db, ROOMS, code),
    (snap) => {
      if (!snap.exists()) return onEnded();
      const doc = readDoc(code, snap.data() as Record<string, unknown>);
      if (doc) onDoc(doc);
    },
    () => {
      /* a dropped listener is not an ended jam — Firestore reconnects itself */
    },
  );
}

/** Tell the room what is playing. Only ever called by a device that may. */
export async function publishJam(code: string, line: JamTimeline): Promise<void> {
  if (!firebaseEnabled) return;
  const uid = usePlayer.getState().user?.uid;
  if (!uid) return;
  try {
    const { mod, db } = await firestore();
    await mod.updateDoc(mod.doc(db, ROOMS, code), {
      videoId: line.videoId,
      title: line.title ?? null,
      artist: line.artist ?? null,
      art: line.art ?? null,
      position: line.position,
      since: line.since,
      playing: line.playing,
      rate: line.rate,
      updatedBy: uid,
    });
  } catch {
    /* refused (a guest in a closed room) or offline — the room keeps its state */
  }
}

/** The host's switch: everyone can drive, or only the host. */
export async function setJamOpen(code: string, open: boolean): Promise<void> {
  if (!firebaseEnabled) return;
  try {
    const { mod, db } = await firestore();
    await mod.updateDoc(mod.doc(db, ROOMS, code), { open });
  } catch {
    /* only the host may, and only the host is offered it */
  }
}

/**
 * End the room. Only the host can, and deleting rather than marking it closed
 * is deliberate: every guest is watching this document, so its disappearance is
 * already the message, with nothing left behind to be rejoined by an old link.
 */
export async function endJam(code: string): Promise<void> {
  if (!firebaseEnabled) return;
  try {
    const { mod, db } = await firestore();
    await mod.deleteDoc(mod.doc(db, ROOMS, code));
  } catch {
    /* a guest leaving simply stops listening; the room is not theirs to end */
  }
}
