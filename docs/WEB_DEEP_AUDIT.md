# Web deep audit (Aug 2026)

Five parallel read-only audits: (1) parity with the app's recent fixes, plus deep
sweeps of (2) the playback engine, (3) state/sync/insights, (4) API security &
parsing, (5) React UI. Every finding was re-verified against the code before
acting. Fixes below are each their own commit; `tsc`, `npm test` (260), and
`npm run build` are clean.

## Fixed

- **Audio ≠ video for YouTube-sourced tracks** (the reported bug). A `?v=` single
  video / mix plays in `virtual` mode: the JioSaavn `<audio>` engine supplies
  sound while the embed shows the video. The matcher only checked length when a
  duration was sent, with film-cut forgiveness on — and a `?v=` video has no
  oEmbed duration, so no gate ran and a same-title different-length recording
  could play over the real video. Added a `strict` mode (sent for non-imported
  tracks): the JioSaavn match must match the exact video's length (no
  forgiveness, no lenient pass); with no length to verify it declines so the
  exact video's own audio plays via the embed. **Imports keep JioSaavn-first
  unchanged.** Proven on `60U-LwYARMg`: video 354s, JioSaavn offered 265s/252s
  wrong cuts alongside the 378s right one.
- **Song & device-stats sync silently failed on `undefined` fields** (data loss).
  Firestore isn't started with `ignoreUndefinedProperties` (and the stations
  fetch may create the instance first, so the setting can't be relied on), and it
  throws on any `undefined`. Song entries without artist/art/like, and the device
  doc's `since: undefined`, made `setDoc` throw — caught and swallowed — so
  likes/history/listening never reached the account. Now stripped before write.
- **Sign-out didn't clear the play log / device baseline** (privacy). The next
  person on a shared browser inherited the previous user's listening, and
  `pushDeviceStats` sent their events to the new account. Now removed on sign-out.
- **Recap card gated on the wrong range** (parity). Gated on `recapReady` for the
  selected chip, but the Recap is always all-time — narrowing to "Today" hid an
  available Recap. Now gated on all-time readiness.
- **Insights/Recap stuck on "loading" when the account fetch fails.**
  `fetchCombinedInsights` resolves to null for both a miss and an error, so a
  signed-in user offline was stuck forever. Added a `settled` flag → fall back to
  local figures once the fetch resolves either way.
- **Recap reopened frozen if paused when closed.** The component stays mounted, so
  `paused`/`muted` persisted. Reset them in the open effect.
- **Cold-start virtual queue stalled on a failed resolve.** `rebuildAroundQuery`
  marked the track missing but never advanced, so `ensurePlayer` never built the
  embed. Now skips to the next playable track (or stops with a message), matching
  `playVirtual`.
- **`/api/ytchannel` had no rate limit** — a 12-page (~1MB each) fan-out route
  inheriting the generous default. Pinned to the strict tier with its peers.

## Deferred (documented, low severity / by-design)

- **Previous-in-shuffle plays the linear-previous track** (`store/player.ts` `prev`).
  Wrong song, but one press and self-correctable; the shuffle served-bag stores no
  order to walk back. Needs a shuffle history to fix — worth doing, not urgent.
- **Multi-tab last-writer-wins** can clobber a library/songs edit until the next
  Firestore pull re-merges. Inherent to zustand `persist`; a real edge.
- **Insights "flash then jump"** — below the headline, local figures show while the
  account fetch is in flight, then jump to the combined totals. This is the
  deliberate "never blank while it reads" design (the headline is guarded because
  it's the prominent number); left as-is.
- **`beforeinstallprompt` captured only in a mount effect** — Chrome can fire it
  before hydration, so the Android "Get the app" bar may not appear. A reliable
  fix needs an early document-level capture (touches `layout`); deferred.
- **Insights minor math**: combined active-days can double-count the migration day
  (+1, once); `dayIndex` streak/active-day arithmetic is off by one on DST days
  (twice a year). Cosmetic.
- **Unlike tombstones never evicted** — slow unbounded growth of the songs doc /
  localStorage (mirror of the app finding). A TTL would bound it.
- **API hardening (low)**: the response-size guard is a no-op when
  `Content-Length` is absent (mitigated by the fixed upstream host allow-list);
  `/api/ytlist` clamps `limit` to the signed-in ceiling with no server-side guest
  tier (bounded by MAX_PAGES); `/api/spotify/art` returns plaintext (public cover
  URLs only) unlike its encrypted siblings.
- **Theater on a not-yet-matched import track** shows a black box until the track
  resolves (`syncEngineToMode` bails with no video id). Edge.

## Checked and confirmed sound (no action)
SSRF (every upstream URL is a hard-coded host with a validated id; `im=`/`sp=`
unwrap re-enters the allow-list); MAX_INPUT / strict ids / no ReDoS; secret
handling (RSA key server-only, never `NEXT_PUBLIC_`); encryption fail-open is
safe; continuation loops all bounded with loop-detection; both-players-at-once,
double-advance-at-end, next()-wraparound-vs-repeat, and the audio-engine handoff
are all guarded (generation counter, `settling`, `endedFired`, `retryInFlight`);
toasts sit above every sheet; listeners/timers/observers are cleaned up.
