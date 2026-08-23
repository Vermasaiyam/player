/**
 * Keeping this device in step with the room.
 *
 * Two jobs, and they must not chase each other:
 *
 *   FOLLOW — the room's timeline arrives, this device works out where it should
 *   be and puts itself there. Also on a slow tick, because drift accumulates
 *   quietly: nothing changes, no snapshot arrives, and a phone that decodes a
 *   fraction slow is four seconds out by the end of a song.
 *
 *   PUBLISH — when the person at THIS device changes something, the room is
 *   told. Only when they may (see `canControl`), and never as a reaction to
 *   following, which would be an echo that never dies down.
 *
 * The echo is stopped twice over, because once was not enough: a device ignores
 * the snapshot of its own write, and stops publishing for a moment after it has
 * followed one.
 */

import {
  JAM_SETTLE_MS,
  canControl,
  jamChanged,
  jamFollow,
  type JamTimeline,
} from '@/lib/jam';
import { askToJoin, dropMember, publishJam, serverNow, watchJam, watchMembers } from '@/lib/jamRoom';
import { loadList } from '@/lib/actions';
import { usePlayer } from '@/store/player';
import { toast } from '@/lib/toast';

/** How often to check for drift nobody announced. */
const TICK_MS = 3000;

let remote: JamTimeline | null = null;
let published: JamTimeline | null = null;
let followedAt = 0;
let correctedAt = 0;

function local() {
  const s = usePlayer.getState();
  const t = s.tracks[s.index];
  return {
    state: s,
    videoId: t?.id ?? null,
    position: s.position,
    playing: s.playing,
    rate: s.rate,
    buffering: s.buffering,
    track: t,
  };
}

function follow(): void {
  if (!remote) return;
  // Not let in yet. The room's timeline is readable — the code is the secret —
  // but hearing it before the host has said yes is exactly what the approval
  // is for.
  if (!usePlayer.getState().jamApproved) return;
  const me = local();
  const plan = jamFollow({
    local: me,
    remote,
    serverNowMs: serverNow(),
    correctedAgoMs: Date.now() - correctedAt,
  });

  if (plan.load) {
    followedAt = Date.now();
    correctedAt = Date.now();
    // A guest plays the room's song and nothing else — the jam broadcasts what
    // is playing, not a queue, so there is no list to open here. Their own
    // queue is left exactly as it was for when they leave.
    loadList(plan.load, plan.setPlaying !== false, { index: 0, startAt: plan.seekTo ?? 0 });
    return;
  }

  if (plan.setRate != null) me.state.setRate(plan.setRate);
  if (plan.seekTo != null) {
    correctedAt = Date.now();
    followedAt = Date.now();
    me.state.seek(plan.seekTo);
  }
  if (plan.setPlaying != null && plan.setPlaying !== me.playing) {
    followedAt = Date.now();
    me.state.toggle();
  }
}

function publish(): void {
  const jam = usePlayer.getState().jam;
  if (!jam) return;
  const uid = usePlayer.getState().user?.uid ?? null;
  if (!canControl(jam, uid)) return;
  // Just followed: whatever changed here was the room's doing, and telling the
  // room about its own change is the echo.
  if (Date.now() - followedAt < JAM_SETTLE_MS) return;

  const me = local();
  const line: JamTimeline = {
    videoId: me.videoId,
    title: me.track?.title ?? null,
    artist: me.track?.artist ?? null,
    art: me.track?.art ?? null,
    position: me.position,
    since: serverNow(),
    playing: me.playing,
    rate: me.rate,
  };
  if (!jamChanged(published, line)) return;
  published = line;
  void publishJam(jam.code, line);
}

/**
 * Runs for the life of the page. Does nothing at all until a jam is joined, so
 * mounting it costs one store subscription.
 */
export function startJamEngine(): () => void {
  let stopWatch: (() => void) | null = null;
  let stopMembers: (() => void) | null = null;
  let timer: number | null = null;
  let code: string | null = null;

  const leave = () => {
    // Take our row out of the room on the way, so a host is not left looking at
    // somebody who has gone.
    const uid = usePlayer.getState().user?.uid;
    if (code && uid) void dropMember(code, uid);
    stopWatch?.();
    stopMembers?.();
    stopWatch = null;
    stopMembers = null;
    if (timer !== null) window.clearInterval(timer);
    timer = null;
    remote = null;
    published = null;
    code = null;
    usePlayer.getState().set({ jamMembers: [], jamApproved: false });
  };

  const enter = (jam: { code: string; host: string }) => {
    code = jam.code;
    const uid = usePlayer.getState().user?.uid ?? null;
    const host = jam.host === uid;

    /**
     * The host is in their own room already. Everyone else ASKS, and hears
     * nothing until they are let in — see JamMember in lib/jamRoom for why a
     * person decides this rather than a distance.
     */
    usePlayer.getState().set({ jamApproved: host, jamMembers: [] });
    if (!host) void askToJoin(jam.code);

    void watchMembers(jam.code, (members) => {
      if (usePlayer.getState().jam?.code !== jam.code) return;
      const mine = members.find((m) => m.uid === uid);
      const approved = host || mine?.approved === true;
      const state = usePlayer.getState();
      if (state.jamApproved !== approved) {
        // Being let in is the moment the music should start, so catch up now
        // rather than on the next tick.
        state.set({ jamApproved: approved });
        if (approved) follow();
      }
      state.set({ jamMembers: members });
      /**
       * The host declined, or removed them later: the row is gone. Say so and
       * leave, rather than sitting in a room that is not listening.
       */
      if (!host && !mine && state.jam?.code === jam.code) {
        state.set({ jam: null });
        toast('The host did not let you into that jam.', 'bad');
      }
    }).then((stop) => {
      if (usePlayer.getState().jam?.code === jam.code) stopMembers = stop;
      else stop();
    });
    void watchJam(
      jam.code,
      (doc) => {
        usePlayer.getState().set({ jam: { code: doc.code, host: doc.host, hostName: doc.hostName, open: doc.open } });
        // Our own write coming back. Following it would mean seeking to a
        // position we published a round trip ago, which is a stutter for
        // nothing on the one device that was already right.
        if (doc.updatedBy === uid) return;
        remote = doc;
        follow();
      },
      () => {
        // The host ended it, so say so — a guest whose music simply stopped
        // changing has no way to tell that from a bad connection.
        if (usePlayer.getState().jam?.code === code) {
          usePlayer.getState().set({ jam: null });
          toast('The jam ended.');
        }
      },
    ).then((stop) => {
      // Left again while the listener was being set up.
      if (usePlayer.getState().jam?.code === jam.code) stopWatch = stop;
      else stop();
    });

    timer = window.setInterval(follow, TICK_MS);
  };

  let last: string | null = null;
  const unsubscribe = usePlayer.subscribe((state) => {
    const now = state.jam?.code ?? null;
    if (now !== last) {
      last = now;
      leave();
      if (state.jam) enter(state.jam);
      return;
    }
    if (now) publish();
  });

  return () => {
    leave();
    unsubscribe();
  };
}
