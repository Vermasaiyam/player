import assert from 'node:assert/strict';
import test from 'node:test';
import {
  JAM_ALPHABET,
  JAM_CODE_LENGTH,
  JAM_NUDGE,
  JAM_NUDGE_START,
  JAM_SEEK,
  JAM_SETTLE_MS,
  canControl,
  jamChanged,
  jamCode,
  jamFollow,
  jamFromUrl,
  jamTarget,
  readJamCode,
  type JamTimeline,
} from './jam.ts';

const line = (over: Partial<JamTimeline> = {}): JamTimeline => ({
  videoId: 'abc', position: 30, since: 1_000_000, playing: true, rate: 1, ...over,
});

test('a code cannot contain a character anyone would misread aloud', () => {
  for (const bad of ['I', 'O', '0', '1', '8', 'B']) {
    assert.ok(!JAM_ALPHABET.includes(bad), `${bad} is in the alphabet`);
  }
  // A predictable "random" source: every index in turn.
  let i = 0;
  const code = jamCode(() => (i++ % JAM_ALPHABET.length) / JAM_ALPHABET.length);
  assert.equal(code.length, JAM_CODE_LENGTH);
});

test('a code is read the way somebody types it, and refused when it is wrong', () => {
  assert.equal(readJamCode('acdefg'), 'ACDEFG');
  assert.equal(readJamCode('  ACD-EFG '), 'ACDEFG');
  assert.equal(readJamCode('ACDEF'), null, 'too short');
  assert.equal(readJamCode('ACDEFGH'), null, 'too long');
  // The whole reason those characters are out of the alphabet: refusing is a
  // better answer than sending someone to a room that does not exist.
  assert.equal(readJamCode('ACDEF0'), null);
  assert.equal(readJamCode('ACDEFI'), null);
});

test('a jam link carries its code', () => {
  assert.equal(jamFromUrl('https://mehfilmusic.vercel.app/?jam=ACDEFG'), 'ACDEFG');
  assert.equal(jamFromUrl('https://mehfilmusic.vercel.app/?im=x&jam=acdefg&v=1'), 'ACDEFG');
  assert.equal(jamFromUrl('https://mehfilmusic.vercel.app/'), null);
  assert.equal(jamFromUrl('https://mehfilmusic.vercel.app/?jam=nope'), null);
});

test('who may change what the room hears', () => {
  const closed = { host: 'host-uid', open: false };
  assert.equal(canControl(closed, 'host-uid'), true);
  assert.equal(canControl(closed, 'guest-uid'), false);
  assert.equal(canControl({ ...closed, open: true }, 'guest-uid'), true);
  // Signed out is not "everyone" — there is nobody to attribute a change to.
  assert.equal(canControl({ ...closed, open: true }, null), false);
});

test('the timeline says where the song is, and a paused room is frozen', () => {
  assert.equal(jamTarget(line(), 1_000_000), 30);
  assert.equal(jamTarget(line(), 1_010_000), 40, 'ten seconds later');
  assert.equal(jamTarget(line({ rate: 2 }), 1_010_000), 50, 'at double speed');
  assert.equal(jamTarget(line({ playing: false }), 1_999_999), 30, 'paused does not run');
  // A device whose clock is behind the server must never be asked for a
  // negative time — the player would refuse it and stay wherever it was.
  assert.equal(jamTarget(line({ position: 2 }), 990_000), 0);
});

test('an audio-only song (no videoId) still syncs, keyed by title+artist', () => {
  // The host is on a JioSaavn song with no videoId; a guest on another song must
  // still be told to load it — keying on videoId alone would drop it.
  const f = jamFollow({
    local: { videoId: 'old', title: 'Old Song', position: 12, playing: true, rate: 1 },
    remote: line({ videoId: null, title: 'Kesariya', artist: 'Arijit Singh' }),
    serverNowMs: 1_005_000,
  });
  assert.equal(f.load, 's:kesariya|arijit singh');
  assert.equal(f.setPlaying, true);

  // Same song by identity (a guest that resolved it but has no id yet) → alone.
  const settled = jamFollow({
    local: { videoId: null, title: 'Kesariya', artist: 'Arijit Singh', position: 35, playing: true, rate: 1 },
    remote: line({ videoId: null, title: 'Kesariya', artist: 'Arijit Singh' }),
    serverNowMs: 1_005_000,
  });
  assert.equal(settled.load, null);
});

test('a device on another song loads it and lands at the right second', () => {
  const f = jamFollow({
    local: { videoId: 'old', position: 12, playing: true, rate: 1 },
    remote: line(),
    serverNowMs: 1_005_000,
  });
  assert.equal(f.load, 'v:abc');
  assert.equal(f.seekTo, 35, 'five seconds on from the published position');
  assert.equal(f.setPlaying, true);
});

test('a device already in step is left completely alone', () => {
  const f = jamFollow({
    local: { videoId: 'abc', position: 30.05, playing: true, rate: 1 },
    remote: line(),
    serverNowMs: 1_000_000,
  });
  assert.deepEqual(f, {
    load: null, seekTo: null, setPlaying: null, playerRate: null, nudging: false,
  });
});

test('a small gap is closed by SPEED, and never by a seek', () => {
  // Behind by 300ms: a seek here would be a stutter to fix something nobody
  // could point at. Three percent closes it in ten seconds, silently.
  const behind = jamFollow({
    local: { videoId: 'abc', position: 29.7, playing: true, rate: 1 },
    remote: line(),
    serverNowMs: 1_000_000,
  });
  assert.equal(behind.seekTo, null, 'no stutter');
  assert.equal(behind.playerRate, 1 + JAM_NUDGE, 'faster, to catch up');
  assert.equal(behind.nudging, true);

  const ahead = jamFollow({
    local: { videoId: 'abc', position: 30.3, playing: true, rate: 1 },
    remote: line(),
    serverNowMs: 1_000_000,
  });
  assert.equal(ahead.playerRate, 1 - JAM_NUDGE, 'slower, to be caught');
  assert.ok(0.3 > JAM_NUDGE_START && 0.3 < JAM_SEEK);
});

test('the nudge keeps going below the start line, and stops at the stop line', () => {
  // One threshold would switch on and off around its own boundary for ever.
  const stillGoing = jamFollow({
    local: { videoId: 'abc', position: 29.85, playing: true, rate: 1.03 },
    remote: line(),
    serverNowMs: 1_000_000,
    nudging: true,
  });
  assert.equal(stillGoing.nudging, true, '150ms out is under START but over STOP');
  assert.equal(stillGoing.playerRate, null, 'already at the right speed, nothing to say');

  const done = jamFollow({
    local: { videoId: 'abc', position: 29.98, playing: true, rate: 1.03 },
    remote: line(),
    serverNowMs: 1_000_000,
    nudging: true,
  });
  assert.equal(done.nudging, false);
  assert.equal(done.playerRate, 1, 'and back to the room speed, not left running fast');
});

test('a gap too big for speed is seeked, and the speed put back', () => {
  const f = jamFollow({
    local: { videoId: 'abc', position: 22, playing: true, rate: 1.03 },
    remote: line(),
    serverNowMs: 1_000_000,
  });
  assert.equal(f.seekTo, 30);
  assert.equal(f.playerRate, 1, 'never left mid-nudge after a seek');
  assert.ok(8 > JAM_SEEK);
});

test('a device that just corrected is not corrected again', () => {
  const behind = { videoId: 'abc', position: 22, playing: true, rate: 1 };
  // The player still reports the old position for a moment after a seek. Acting
  // on that is a loop that never settles, which is what JAM_SETTLE_MS is for.
  assert.equal(
    jamFollow({ local: behind, remote: line(), serverNowMs: 1_000_000, correctedAgoMs: 200 }).seekTo,
    null,
  );
  assert.equal(
    jamFollow({ local: behind, remote: line(), serverNowMs: 1_000_000, correctedAgoMs: JAM_SETTLE_MS }).seekTo,
    30,
  );
});

test('a buffering device is stopped, not behind', () => {
  const f = jamFollow({
    local: { videoId: 'abc', position: 22, playing: true, rate: 1, buffering: true },
    remote: line(),
    serverNowMs: 1_000_000,
  });
  assert.equal(f.seekTo, null, 'seeking mid-buffer only makes it buffer again');
  assert.equal(f.nudging, false, 'and there is nothing to speed up');
});

test('a paused room leaves nobody running fast', () => {
  const f = jamFollow({
    local: { videoId: 'abc', position: 40, playing: false, rate: 1.03 },
    remote: line({ playing: false }),
    serverNowMs: 1_999_999,
  });
  assert.equal(f.seekTo, null, 'a paused room is not drifting');
  assert.equal(f.playerRate, 1, 'and the nudge is taken off');
});

test('play, pause and the room speed are followed', () => {
  const paused = jamFollow({
    local: { videoId: 'abc', position: 30, playing: true, rate: 1 },
    remote: line({ playing: false }),
    serverNowMs: 1_000_000,
  });
  assert.equal(paused.setPlaying, false);

  const faster = jamFollow({
    local: { videoId: 'abc', position: 30, playing: true, rate: 1 },
    remote: line({ rate: 1.5 }),
    serverNowMs: 1_000_000,
  });
  assert.equal(faster.playerRate, 1.5);
});

test('a jam with nothing playing asks for nothing', () => {
  const f = jamFollow({
    local: { videoId: 'abc', position: 5, playing: true, rate: 1 },
    remote: line({ videoId: null }),
    serverNowMs: 1_000_000,
  });
  assert.equal(f.load, null);
  assert.equal(f.seekTo, null);
  assert.equal(f.setPlaying, null);
});

test('only real changes are published — position alone is not one', () => {
  const before = line();
  // Ten seconds later, still playing the same song: every other device already
  // knows this from the timeline it has. Publishing it would be a write a tick.
  assert.equal(jamChanged(before, line({ position: 40, since: 1_010_000 })), false);
  assert.equal(jamChanged(before, line({ playing: false })), true);
  assert.equal(jamChanged(before, line({ videoId: 'other' })), true);
  assert.equal(jamChanged(before, line({ rate: 1.5 })), true);
  // A seek: the same song at a second the old timeline does not predict.
  assert.equal(jamChanged(before, line({ position: 90, since: 1_010_000 })), true);
  assert.equal(jamChanged(null, line()), true, 'the first publish is always a change');
});
