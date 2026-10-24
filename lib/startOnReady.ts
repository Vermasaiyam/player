/**
 * Should a source that has just become ready actually start playing?
 *
 * Two things have to hold, and both are about time passing during a load. A
 * stream URL resolves slowly, and the transport stays live the whole time:
 *
 *  - the listener may have skipped on, so a late `canplay` from an abandoned
 *    track must not start over the top of the one they now want; and
 *  - the listener may have pressed PAUSE. `playing` stays true across a track
 *    switch — the button says pause and pressing it means it — and the load
 *    landing afterwards used to start the song anyway, because it replayed the
 *    autoplay it had set out with. That is the "the controls don't always
 *    work" report, and it is the same bug the app had.
 *
 * So the answer is read when the source is ready, never captured when it was
 * asked for.
 */
export function startOnReady(args: {
  /** The track the listener is on now. */
  wantId: string;
  /** The track whose source just became ready. */
  readyId: string;
  /** The listener's last word on the transport: play (true) or pause. */
  wantPlaying: boolean;
}): boolean {
  return args.wantId === args.readyId && args.wantPlaying;
}
