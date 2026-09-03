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

/**
 * Somebody asking to be let in, or already in.
 *
 * THIS IS THE ANSWER TO "WHAT IF THEY ARE NOT IN THE ROOM?".
 *
 * A browser cannot see the devices around it, so there is no way to PROVE
 * somebody is nearby — and every technical stand-in is worse than the problem.
 * Location needs a permission for something nobody would grant it for, and
 * would still refuse the friend on the far side of a thick wall. A code that
 * expires narrows the window without ever answering the question.
 *
 * The host can see the room. So they decide: a join is a request with a name on
 * it, and it plays nothing until they accept it. Someone who found the link is
 * a line on the host's screen, not a device that is suddenly in the music.
 */
export type JamMember = {
  uid: string;
  name: string;
  /** The host has let them in. Until then they are only asking. */
  approved: boolean;
};

const ROOMS = 'jams';

/**
 * A stable per-BROWSER id, distinct from the account uid, so two devices signed
 * into the SAME account are still two participants: each ignores only its OWN
 * writes (the echo guard) and measures its own clock offset. Without it the
 * shared uid made device B treat device A's update as its own and never follow
 * it — the "same account, no sync" bug. Falls back to a per-session id when
 * localStorage is unavailable (private mode).
 */
let deviceId: string | null = null;
export function jamDeviceId(): string {
  if (deviceId) return deviceId;
  try {
    const stored = localStorage.getItem('mehfil.jam.deviceId.v1');
    if (stored) {
      deviceId = stored;
      return stored;
    }
  } catch {
    /* private mode — fall through to a session id */
  }
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  deviceId = id;
  try {
    localStorage.setItem('mehfil.jam.deviceId.v1', id);
  } catch {
    /* not persisted; still unique for this session */
  }
  return id;
}

// ── the shared clock ────────────────────────────────────────────────────────

let offset = 0;
let measuring: Promise<void> | null = null;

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
/**
 * NOT AWAITED BY JOINING, AND THAT WAS COSTING SECONDS.
 *
 * This is two round trips, and it used to sit in front of every join, every
 * create and the listener that tells a guest they have been let in — so on a
 * phone's connection the answer arrived a second or three after it was decided,
 * which reads as the feature being broken rather than slow.
 *
 * Nothing needs it to be finished. Until it lands the offset is zero, which is
 * exactly the behaviour of trusting the device's own clock, and the only thing
 * that suffers is the precision of a correction that will be made again three
 * seconds later anyway. Publishing DOES wait for it — see `publishJam` — since
 * a timeline is the one thing that is wrong forever if the clock is.
 */
function measureClock(): Promise<void> {
  measuring ??= measure();
  return measuring;
}

/**
 * THREE SAMPLES, AND THE FASTEST ONE WINS.
 *
 * A single round trip puts the answer in the middle of the two local readings,
 * which is only right if the request and the reply took the same time. They
 * rarely do, and on a phone one of them can be several times the other — so a
 * single sample can be a hundred milliseconds out, and every device being a
 * hundred out in a different direction is what a room full of flanging is.
 *
 * The shortest round trip has the least room in it to be lopsided, so it is
 * the best estimate available. Three is enough to skip a bad one and cheap
 * enough not to matter; this runs once.
 */
async function measure(): Promise<void> {
  try {
    const { mod, db } = await firestore();
    const uid = usePlayer.getState().user?.uid;
    if (!uid) return;
    // Keyed by device, not uid, so two devices on one account don't overwrite
    // each other's clock ping mid-measurement.
    const ref = mod.doc(db, ROOMS, '_clock', 'pings', jamDeviceId());
    let best = Infinity;
    for (let i = 0; i < 3; i++) {
      const before = Date.now();
      await mod.setDoc(ref, { at: mod.serverTimestamp() });
      const snap = await mod.getDocFromServer(ref);
      const after = Date.now();
      const at = snap.data()?.at;
      const server = at && typeof at.toMillis === 'function' ? (at.toMillis() as number) : 0;
      const trip = after - before;
      if (server > 0 && trip < best) {
        best = trip;
        offset = server - (before + after) / 2;
      }
    }
    if (best === Infinity) measuring = null;
  } catch {
    // Offline, or the rules refused the ping. Zero offset is the safe default,
    // and a retry is allowed: the next join measures again rather than being
    // stuck with a guess made while the network was down.
    measuring = null;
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
    void measureClock();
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
        updatedBy: jamDeviceId(),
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
    void measureClock();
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
  void measureClock();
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
    /**
     * The one place the clock has to be right: a timeline written on a device
     * clock that is a minute out is a minute out for everybody, for good.
     *
     * The caller stamped `since` before this resolved, so it is on whatever
     * offset was known then — usually the right one, and zero on the very first
     * publish of a session. Correcting by the DIFFERENCE moves that stamp onto
     * the measured clock exactly, without needing the caller to wait.
     */
    const was = offset;
    await measureClock();
    const since = line.since + (offset - was);
    const { mod, db } = await firestore();
    await mod.updateDoc(mod.doc(db, ROOMS, code), {
      videoId: line.videoId,
      title: line.title ?? null,
      artist: line.artist ?? null,
      art: line.art ?? null,
      position: line.position,
      since,
      playing: line.playing,
      rate: line.rate,
      // Stamp the DEVICE, not the account — so the echo guard skips only this
      // device, and another device on the same account still follows.
      updatedBy: jamDeviceId(),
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

// ── who is in the room ──────────────────────────────────────────────────────

/**
 * Ask to be let in. Writes only a name and `approved: false` — the rules refuse
 * anything else, so nobody can approve themselves on the way in.
 */
export async function askToJoin(code: string): Promise<boolean> {
  if (!firebaseEnabled) return false;
  const user = usePlayer.getState().user;
  if (!user) return false;
  try {
    const { mod, db } = await firestore();
    await mod.setDoc(mod.doc(db, ROOMS, code, 'members', user.uid), {
      name: user.name,
      approved: false,
      at: mod.serverTimestamp(),
    });
    return true;
  } catch {
    return false;
  }
}

/** Everyone in the room, and everyone asking. Live. */
export async function watchMembers(
  code: string,
  onMembers: (members: JamMember[]) => void,
): Promise<() => void> {
  if (!firebaseEnabled) return () => {};
  const { mod, db } = await firestore();
  return mod.onSnapshot(
    mod.collection(db, ROOMS, code, 'members'),
    (snap) => {
      const members: JamMember[] = [];
      snap.forEach((d) => {
        const data = d.data() as Record<string, unknown>;
        members.push({
          uid: d.id,
          name: typeof data.name === 'string' ? data.name : 'Someone',
          approved: data.approved === true,
        });
      });
      onMembers(members);
    },
    () => {
      /* a dropped listener is not an emptied room */
    },
  );
}

/** The host's decision. Declining removes the row, which is the whole answer. */
export async function decideMember(code: string, uid: string, letIn: boolean): Promise<void> {
  if (!firebaseEnabled) return;
  try {
    const { mod, db } = await firestore();
    const ref = mod.doc(db, ROOMS, code, 'members', uid);
    if (letIn) await mod.updateDoc(ref, { approved: true });
    else await mod.deleteDoc(ref);
  } catch {
    /* only the host may, and only the host is offered it */
  }
}

/** Take yourself out of the room. Also what a declined guest is left with. */
export async function dropMember(code: string, uid: string): Promise<void> {
  if (!firebaseEnabled) return;
  try {
    const { mod, db } = await firestore();
    await mod.deleteDoc(mod.doc(db, ROOMS, code, 'members', uid));
  } catch {
    /* already gone, or offline */
  }
}
