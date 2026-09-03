# Mehfil — for AI agents

A Next.js 14 music player with no database, no accounts and no server-side
state. All audio comes from a single YouTube IFrame embed. Companion to the
Flutter [app](../mehfil_app); they share a backend + Firebase project and are
expected to stay **feature-consistent** — anything shared (playback rules,
dedup/identity logic in `lib/ownLists.ts` / `lib/format.ts`, a new feature)
should land on **both** repos or be a conscious web-only choice.

> **Read [CONTEXT.md](CONTEXT.md) first.** It maps the architecture, the two
> queue modes, the data sources (none of them official APIs), caching, security
> and env — and §3 lists the things that are already known **not** to work.
> Reintroducing one of those is the most likely way to break this app.
>
> **Keep CONTEXT.md updated whenever functionality or conventions change** —
> that is part of "done", not a follow-up.

## Definition of done (every change)

- [ ] `npx tsc --noEmit` clean.
- [ ] `npm run build` clean.
- [ ] `npm test` passes, and **anything parsing hostile or third-party input has
      a test** (pasted links, scraped YouTube/Spotify pages, rate limiting).
      Those parsers fail silently: an empty result looks exactly like a private
      playlist.
- [ ] **Verified in a real browser** where the change is user-visible. Compiling
      is not evidence. If it could not be verified, say so plainly rather than
      implying it was.
- [ ] Existing behaviour is unchanged unless changing it was the request.

## Before you "fix" playback

Playback bugs here are rarely where they look. Before changing the reconcile
loop or the embed lifecycle:

1. Check CONTEXT.md §3 — the idea may already be known not to work.
2. Reproduce it. `window.mehfilDiag()` in the console prints a flight recorder:
   every state transition, which actions were ours, unexplained pauses, stalls
   with buffer already ahead, backward jumps.
3. Distinguish **`intent`** (what the listener asked for) from **`playing`**
   (what the player is doing). Most bugs are the two disagreeing.

## Do NOT

- **Do not add a dependency** for something a few lines can do. The whole app is
  `next`, `react`, `zustand` and `firebase` (analytics only). Keep it that way.
- **Do not weaken the security posture**: CSP allowlist, per-IP rate limits on
  every new `/api/*` route, strict id patterns and `MAX_INPUT` on pasted text,
  encrypted API responses. Never prefix `RSA_PRIVATE_KEY` with `NEXT_PUBLIC_`.
- **Do not hide the player iframe** by shrinking it, making it transparent, or
  moving it off-screen. Every one of those kills background playback. See §3.
- **Do not change the running order without `detachQueue()`** — the embed owns
  its own playlist and will keep playing it.
- **Do not lock body scroll**, and do not make theater `fixed`.
- **Do not touch unrelated code** while implementing something. No drive-by
  refactors.
- **Do not claim something is verified when it is not.** A test harness result
  that measured the harness (an unfocused window, a synthetic click, a stale
  service worker) is not a verification.

## Writing style

Comments explain **why**, especially where the obvious approach is wrong — most
comments here exist because something failed in a way that was not predictable
from the code. Prose the listener reads (FAQ, errors, the tour, the About cards)
is plain, honest English: no jargon, and limitations stated rather than hidden.

## Commits

Commit and push to `main`, **one thing per commit** — do not batch several fixes
or features together, even when they were asked for in a single message. Author
as **vermasaiyam9@gmail.com**, **no `Co-Authored-By` trailer**. Conventional
messages (`feat(...)`, `fix(...)`), with a body explaining the root cause when it
was not obvious.

Bump `VERSION` in `public/sw.js` whenever the service worker's logic changes.

Deliver docs as **repo markdown**, never a published claude.ai artifact (this is
a shared work account).
