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
  jamChanged,
  jamFollow,
  type JamTimeline,
} from '@/lib/jam';
import { askToJoin, dropMember, jamDeviceId, publishJam, serverNow, watchJam, watchMembers } from '@/lib/jamRoom';
import { loadList, playTasteTracks, resumeAfterJam, snapshotForJam, type JamResumeSnapshot } from '@/lib/actions';
import { trackQuery } from '@/lib/resolveClient';
import { usePlayer } from '@/store/player';
import { chime } from '@/lib/chime';
import { toast } from '@/lib/toast';

/** How often to check for drift nobody announced. */
const TICK_MS = 3000;

/**
 * A browser notification to the HOST that someone is asking to join — for when
 * the tab isn't the thing they're looking at. Clicking it focuses the tab and
 * opens the jam sheet, where the host lets them in (that write is synced to
 * everyone). Best-effort: no permission, no Notification API → nothing, and the
 * request still shows in the sheet's member list.
 *
 * A plain Notification carries no action buttons (those need a service worker);
 * the click-to-open-the-sheet is the web's "let them in".
 */
function notifyJoinRequest(name: string): void {
  try {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted') return;
    const n = new Notification(`${name} wants to join your jam`, {
      body: 'Open Mehfil to let them in.',
      icon: '/icon-192.png',
      tag: 'mehfil-jam-join', // one at a time, not a stack
    });
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        /* focus can throw in some embeds */
      }
      usePlayer.getState().set({ jamOpen: true });
      n.close();
    };
  } catch {
    /* notifications are a bonus, never a blocker */
  }
}

let remote: JamTimeline | null = null;
let published: JamTimeline | null = null;
let followedAt = 0;
let correctedAt = 0;
let nudging = false;
// What a FOLLOWER was playing before the jam, to continue on leave. Captured
// once (a host never captures; switching rooms keeps the original).
let preJam: JamResumeSnapshot | null = null;

function local() {
  const s = usePlayer.getState();
  const t = s.tracks[s.index];
  return {
    state: s,
    videoId: t?.id ?? null,
    // Title/artist go to jamSongKey, so a song with no videoId still matches the
    // room's identity instead of looking like a different (empty-id) song.
    title: t?.title ?? null,
    artist: t?.artist ?? null,
    /**
     * OFF THE PLAYER, NOT THE STORE.
     *
     * `state.position` is written by a timer, and a hidden tab's timers are
     * throttled to about once a minute — so a device that published from the
     * store while in the background told the room a position up to a minute
     * stale, and every other device jumped backwards to meet it.
     */
    position: s.player?.getCurrentTime?.() ?? s.position,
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
    nudging,
  });
  nudging = plan.nudging;

  if (plan.load) {
    followedAt = Date.now();
    correctedAt = Date.now();
    // A guest plays the room's song and nothing else — the jam broadcasts what
    // is playing, not a queue, so there is no list to open here.
    if (remote.videoId) {
      // A YouTube-backed song: the embed loads it directly (web's engine).
      loadList(remote.videoId, plan.setPlaying !== false, { index: 0, startAt: plan.seekTo ?? 0 });
    } else {
      // An audio-only song (no videoId — a JioSaavn track the host played by
      // name): play it as a single virtual track resolved the SAME way the host
      // did, JioSaavn-first, so the same song plays instead of the room dropping
      // it for having no id.
      playTasteTracks(
        [
          {
            title: remote.title ?? '',
            ...(remote.artist ? { artist: remote.artist } : {}),
            ...(remote.art ? { art: remote.art } : {}),
            query: trackQuery(remote.title ?? '', remote.artist ?? undefined),
            saavn: true,
          },
        ],
        0,
        'Jam',
      );
      if (plan.seekTo) me.state.seek(plan.seekTo);
      if (plan.setPlaying === false) me.state.toggle();
    }
    return;
  }

  /**
   * STRAIGHT ONTO THE PLAYER, never through `setRate`.
   *
   * A catch-up nudge is this device closing a gap, not a speed anybody chose.
   * Through the store it would light up the Speed control at 1.03x, persist to
   * the next session, and — worse — be published back to the room as the
   * room's new speed, which every other device would then match, and chase.
   */
  if (plan.playerRate != null) {
    try {
      me.state.player?.setPlaybackRate?.(plan.playerRate);
    } catch {
      /* a player mid-rebuild; the next tick asks again */
    }
  }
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
  const state = usePlayer.getState();
  const jam = state.jam;
  if (!jam) return;
  // The host drives always; in an open room any device drives. Host is the
  // device that STARTED the room (jamHost), not the account — so a second device
  // on the same account doesn't publish over the room in a closed jam.
  if (!(jam.open || state.jamHost)) return;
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
    /**
     * INTENT, NOT `playing` — what the person asked for, not what their
     * browser is currently managing.
     *
     * A backgrounded tab, a stalled stream and a re-buffer all set `playing`
     * to false without anybody deciding anything, and publishing those paused
     * the whole room from one device's hiccup. Intent only moves when somebody
     * presses something. The room keeps going and this device catches back up,
     * which is the right way round.
     */
    playing: me.state.intent === 'play',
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
  let onVisible: (() => void) | null = null;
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
    if (onVisible) {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      onVisible = null;
    }
    remote = null;
    published = null;
    nudging = false;
    code = null;
    usePlayer.getState().set({ jamMembers: [], jamApproved: false });
  };

  const enter = (jam: { code: string; host: string }) => {
    code = jam.code;
    const uid = usePlayer.getState().user?.uid ?? null;
    // Host-ness is the DEVICE that started the room (jamHost), not the account —
    // so a second device on the same account is a follower that ASKS to join.
    const host = usePlayer.getState().jamHost;
    // Remember what a follower was playing, to continue it on leave. Once only,
    // so switching rooms keeps the ORIGINAL pre-jam song; a host never captures.
    if (!host && !preJam) preJam = snapshotForJam();

    /**
     * The host is in their own room already. Everyone else ASKS, and hears
     * nothing until they are let in — see JamMember in lib/jamRoom for why a
     * person decides this rather than a distance.
     */
    usePlayer.getState().set({ jamApproved: host, jamMembers: [] });
    // The host may not be looking at the tab when someone asks, so line up a
    // browser notification too — ask permission now (closest to the gesture of
    // starting the jam), and show it when a request arrives (see below).
    if (host && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      void Notification.requestPermission().catch(() => {});
    }
    // Counted rather than diffed by uid: somebody leaving and somebody else
    // asking in the same snapshot is one request, and it should sound once.
    let waiting = 0;
    if (!host) void askToJoin(jam.code);

    void watchMembers(jam.code, (members) => {
      if (usePlayer.getState().jam?.code !== jam.code) return;
      const mine = members.find((m) => m.uid === uid);
      const approved = host || mine?.approved === true;
      const state = usePlayer.getState();

      /**
       * SAY IT OUT LOUD, because both of these arrive while you are looking
       * somewhere else. A host with the sheet closed never knew anyone was
       * waiting; a guest watched a spinner with no idea it was going anywhere.
       */
      if (host) {
        const asking = members.filter((m) => !m.approved).length;
        if (asking > waiting) {
          chime('down');
          const who = members.find((m) => !m.approved)?.name ?? 'Someone';
          toast(`${who} wants to join your jam.`);
          notifyJoinRequest(who);
        }
        waiting = asking;
      }

      if (state.jamApproved !== approved) {
        // Being let in is the moment the music should start, so catch up now
        // rather than on the next tick.
        state.set({ jamApproved: approved });
        if (approved) {
          chime('up');
          toast("You're in — the room's song is starting.");
          follow();
        }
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
        /**
         * THE ROOM'S STATE IS ALWAYS TAKEN, EVEN FROM OUR OWN WRITE. Only
         * ACTING on our own is skipped.
         *
         * Not doing this is what made the music change by itself. Once any
         * other device published, `remote` froze at that song — so when this
         * device's own queue moved on, the next tick saw "the room is on a
         * different song" and dragged it back to the old one. The device that
         * had just chosen the song was the one being overruled, by a timeline
         * it had already replaced.
         */
        remote = doc;
        // Our own write coming back. Following it would mean seeking to a
        // position we published a round trip ago: a stutter for nothing, on
        // the one device that was already right. Matched by DEVICE, not account,
        // so a second device on the same account is NOT mistaken for us — it
        // follows, which is what makes same-account multi-device jam sync.
        if (doc.updatedBy === jamDeviceId()) return;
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

    /**
     * COMING BACK IS THE MOMENT IT MATTERS MOST.
     *
     * A hidden tab's timers are throttled to about once a minute, so the tick
     * above is no use to a device that has just been woken — and that device is
     * the one furthest out, because a foreground-only song went silent while it
     * was away. Ask immediately instead of up to a minute later.
     */
    onVisible = () => {
      if (!document.hidden) follow();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
  };

  let last: string | null = null;
  const unsubscribe = usePlayer.subscribe((state) => {
    const now = state.jam?.code ?? null;
    if (now !== last) {
      last = now;
      leave();
      if (state.jam) {
        enter(state.jam);
      } else if (preJam) {
        // Truly leaving (not switching rooms) → continue the pre-jam song.
        const p = preJam;
        preJam = null;
        resumeAfterJam(p);
      }
      return;
    }
    if (now) publish();
  });

  return () => {
    leave();
    unsubscribe();
  };
}
