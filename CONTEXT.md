# Mehfil — architecture and hard-won rules

A Next.js 14 (App Router) music player. You paste a playlist link — YouTube,
YouTube Music, Spotify, Apple Music, JioSaavn, Gaana or Deezer — and it plays
start to finish on one quiet screen. No account, no database, no server-side
state.

Live: <https://mehfilmusic.vercel.app> · Repo: <https://github.com/Vermasaiyam/player>
(default branch `main`).

Read this before changing anything. §3 in particular is a list of things that
are already known not to work — every one of them cost a debugging session.

---

## 1. The shape of it

```
Browser                                   Our server (Vercel, Node runtime)
─────────────────────────────────────     ─────────────────────────────────────
components/*  UI, reads the store         middleware.ts     per-IP rate limit
store/player.ts  ONE zustand store        app/api/meta      video id → title
lib/actions.ts   the playback engine      app/api/resolve   song name → video id
  └─ YouTube IFrame embed (the audio)     app/api/import    any other service:
public/sw.js     offline shell                              playlist → song list
lib/trackCache   localStorage cache       app/api/spotify/art  track → cover
                                          app/api/ytlist    playlist → video ids
                                          app/api/lyrics    LRCLIB proxy
                                          app/api/enc/...   RSA public key
```

**There is no database and nothing is stored about anyone.** The library, the
caches and the resume point all live in the visitor's own `localStorage`.

**All audio comes from one YouTube IFrame embed**, created once, lazily, in
`lib/actions.ts:createPlayer` and never re-parented. Everything else is chrome
around it.

## 1b. The routes — one app, four documents

`app/page.tsx` is the app: the player, and every `?list=` share link is that
same document with a different queue loaded client side. It canonicalises to
`/` for exactly that reason.

Four static pages exist alongside it, and they are **not** part of the player:

| Route | The query it exists to answer |
| --- | --- |
| `/spotify-to-youtube` | play spotify playlist on youtube free |
| `/how-it-works` | music player without suggestions |
| `/faq` | the long-tail questions (`lib/faq.ts`) |
| `/download` | mehfil apk, playlist player android |

They share `components/PageShell.tsx` and are registered once in
`lib/pages.ts`, which `app/sitemap.ts` and the homepage footer both read.

**Three rules, all of which have a silent failure mode:**

1. **Add a page to `lib/pages.ts` and nowhere else.** The sitemap and the footer
   follow from it. A page missing from the footer is an orphan Google largely
   ignores; missing from the sitemap, it may never be crawled.
2. **Use `pageMeta(slug)` for the page's `metadata`.** The root layout sets
   `canonical: '/'`, so a page that does not override it is indexed *as the
   homepage* and ranks for nothing — while looking completely finished.
   `lib/pages.test.mts` fails if this breaks.
3. **These pages stay server components.** No `'use client'`, and do not reuse
   `TopBar`, `Backdrop` or `Footer` — all three read the store and would drag
   the whole player onto a page that never plays anything. They currently ship
   ~148 B of page JS each against the player's 85 kB.

**FAQPage structured data may only appear where the answers are visible** —
Google's rule, and it is why `components/FaqSchema.tsx` is rendered by `/` and
`/faq` rather than sitting in the root layout's graph, where it applied to
every route.

## 1c. The SEO pilot — 50 song pages + 20 artist pages

`/song/<slug>` and `/artist/<slug>` are a small, **curated pilot**, not full
catalogue coverage — the one gap an SEO audit found in an otherwise
deliberately one-page site (§1b above explains why `?list=` URLs are not
indexed; these are genuinely separate documents with real per-page metadata,
which is why they are allowed to exist where `?list=` is not).

- **Data**: `lib/catalogData.ts` is a GENERATED, checked-in snapshot — trending
  JioSaavn songs across a few languages (~50, deduped) and each curated
  artist's top songs (~12 each, 20 artists). Regenerate it with
  `node --import ./tools/alias.mjs tools/catalog/build.ts` and commit the
  result; there is no database, and JioSaavn's own cache (`lib/saavn.ts`) is
  only 6h/24h ISR, so a build-time file is the correct persistence layer here.
  `.github/workflows/refresh-catalog.yml` reruns the script weekly (Sunday
  03:00 UTC) and auto-commits when the content changed, so titles/art/durations
  stay current without a manual rerun. Artist slugs are always stable (that
  list is hardcoded by name); a song that drops out of the trending top 50
  between runs does lose its page — accepted as the cost of using real
  trending data, same risk a daily rerun would only make worse.
- **Registry**: `lib/catalog.ts` mirrors `lib/pages.ts` — `findSong`/`findArtist`,
  `songMeta`/`artistMeta` (real per-item title/description, canonical
  `/song/<slug>` or `/artist/<slug>`). `app/sitemap.ts` reads it, at a lower
  priority and `monthly` changeFrequency than the content pages.
- **Routes**: `app/song/[slug]/page.tsx` and `app/artist/[slug]/page.tsx`,
  `generateStaticParams` + `dynamicParams = false` (same convention as
  `app/[go]/page.tsx`), JSON-LD (`MusicRecording` / `MusicGroup`). They share
  `app/_catalog/CatalogShell.tsx` — visually like `PageShell` but without its
  `CONTENT_PAGES` footer cross-links, since these 70 pages are not that set.
- **Playback handoff**: a song page's "Play" link and an artist page's "Play
  all" / per-track links are `/?play=<song-slug>` and
  `/?playArtist=<artist-slug>[&playIndex=<n>]`. `app/page.tsx` reads them once
  on mount, looks the slug up in `lib/catalog.ts`, and calls `playTasteTracks`
  — then strips the param, mirroring the `?open=` handoff in
  `components/PlayerHost.tsx`. Deliberately NOT the existing `?artist=<name>`
  / `?song=<title>&by=<artist>` params (`lib/actions.ts`'s `restoreSession`):
  those already mean something else (opening the live artist search view, and
  playing an arbitrary shared song by name), and reusing them for a slug would
  have broken both features.

## 2. The two queue modes — the single most important concept

`store/player.ts` has `mode: 'yt' | 'virtual'`.

- **`yt`** — a real YouTube playlist is loaded into the embed, and **the embed
  owns the running order**. It advances itself. We cannot reorder it, add to it,
  or reliably learn when one song ends.
- **`virtual`** — we own the queue. Each song is loaded by id, one at a time, and
  `next`/`prev`/shuffle/repeat are all ours. An import is always virtual.

**Anything that changes the running order must switch to virtual first**, via
`detachQueue()` — reordering, adding songs, repeat-one. `detachQueue` reloads the
current video on its own (`loadVideoById` at the current second), which detaches
it from the embed's playlist. Skip that and the list on screen is not the list
that plays.

### The two ENGINES (separate from the two modes)

`store/player.ts` also has `engine: 'yt' | 'audio'`, and it is orthogonal to
`mode`. The engine is WHAT plays; the mode is WHOSE running order it is.

- **`yt`** (default, always) — the YouTube IFrame embed. The only thing that can
  play a `mode: 'yt'` playlist, and the fallback for everything.
- **`audio`** — a plain `<audio>` element wrapped to mimic the embed's interface
  (`lib/audioEngine.ts`), playing a real audio URL from `/api/stream`. Selected
  ONLY when the operator has set `NEXT_PUBLIC_STREAM_ENABLED=1`, the queue is
  `mode: 'virtual'` (imports and mixes), **and the browser is a touch device**
  (`touchDevice()` — `(hover: none) and (pointer: coarse)`). Chosen in
  `useAudioEngine()` in `lib/actions.ts`; built by `createAudioPlayer` instead
  of `createPlayer`.
- **Never on a laptop.** Desktop browsers keep an iframe playing behind another
  window, so the embed already survives the background there. The engine bought
  nothing and cost real songs: a JioSaavn miss turned into a skip as soon as the
  tab was hidden. A laptop is the embed and nothing else, and never calls
  `/api/stream`.

Why it exists: the embed refuses background music on phones (Premium, enforced
in their player). A real `<audio>` element does not — the phone keeps it playing
with the screen off, lock-screen controls and all. The audio comes from a
**self-hosted cobalt** instance the operator runs (`STREAM_ENDPOINT`); this repo
extracts nothing itself and will not — `/api/stream` only forwards to that
service and 302-redirects to its audio. With nothing configured the engine is
always `yt` and the app is unchanged. The audio engine reuses the whole
reconcile/transport/media-session machinery unchanged; `isAudioEngine()` guards
the two places that assumed an iframe (liveness in the reconcile loop and
`ensurePlayer`).

## 3. Things that are known NOT to work

Each of these looks reasonable and is wrong. Do not reintroduce them.

| Idea | What actually happens |
| --- | --- |
| A store `set()` early in boot, before `persist.rehydrate()` | It used to SAVE THE DEFAULTS OVER the real blob, and the rehydrate that followed read back what it had just overwritten. Measured: taste saved as `true` on one visit read `false` from the first millisecond of the next, so the genre wizard asked again every visit. Writes are now held until a rehydrate has run (`storage` + `onRehydrateStorage` in `store/player.ts`). Do not remove that gate, and do not "fix" it by dropping `skipHydration` — that exists to keep SSR markup and the first client render identical. |
| Opening the tour on a plain timer | It raced the first-run taste decision, which is async, and both overlays opened on top of each other. First run is a SEQUENCE — genres, then the sign-in nudge, then the tour — gated by `tourMayStart()` in `lib/firstRun.ts` and `tasteDecided` in the store. The Android app gets the same order for free by awaiting each step (`_startFirstRunFlow`). |
| `setPlaybackQuality()` to pick a resolution | Ignored — YouTube deprecated it in 2019. Verified: selecting 144p left the reported quality at `large`. **Video SIZE is the only real lever**: the player picks a rendition to suit the box it is drawn in. |
| Hide the player with `h-px w-px opacity-0` | Invisible media in a hidden tab gets throttled or paused. Background playback dies. |
| Park the player at `left: -9999px` | Entirely outside the viewport is the condition for Chrome to throttle a cross-origin frame. It now sits **inside** the viewport at `-z-20`, behind the opaque `<Backdrop/>`. |
| Repeat-one on the `ENDED` event, in `yt` mode | Mid-playlist the embed often never reports `ENDED` — it just advances. Repeat-one must `detachQueue()` first. |
| Handing the player's mount to React as `dangerouslySetInnerHTML` | It keeps React from *owning* the node, which was the point, but not from *writing* it: React re-applied the same constant `<div id="mehfil-player-mount">` on commits where nothing about it had changed, and every write after YouTube had swapped in its iframe destroyed the player. `ensurePlayer` rebuilt it `GRACE_MS` later, the next commit wiped it again, and the site played nothing at all — the position never left 0.03s while the embed reported `PLAYING`. Measured live on 2 Nov 2026: `el#1 had="<iframe id=\"mehfil-player-mount\"...>" sets="<div id=\"mehfil-player-mount\"></div>"`. The wrapper is rendered empty and the mount appended by a ref instead. |
| Wrapping a floating promise in `try`/`catch` | `try { void navigator.clipboard?.writeText(t) } catch {}` catches nothing: `writeText` REJECTS, it does not throw, so a refused clipboard escaped as an unhandled rejection and filed itself as a crash — 8 of the 11 documents in the live error list on 2 Nov. The guard for a promise is `.catch`; the `try` only covers a property read that throws outright. (The mirror of the `localStorage` lesson in `lib/stats.ts`, where reading the property IS the throw.) |
| Trust `player.getPlayerState()` for liveness | With its iframe gone the object keeps answering **from its own cache** instead of throwing. Liveness is read from the DOM: `document.getElementById(MOUNT_ID)?.tagName === 'IFRAME'`. |
| Answer a failed thumbnail with a transparent 1×1 and a 200 | To the page that is a *successful* load, so `onError` never fires and nothing can fall back. `public/sw.js` returns a bodiless 504; `components/Artwork.tsx` walks its sources. |
| `clients.claim()` in the service worker | A new worker seizing already-loaded pages serves chunk hashes that no longer exist → dead UI. `skipWaiting` only. |
| Set `--sy` (scroll progress) on `:root` | Invalidates style for every node in the document, every frame of every scroll. Measured: 18 long tasks, 450ms worst frame. It lives on `.scene`. |
| `index` as a playerVar | Not supported (only `cuePlaylist`/`loadPlaylist` take one). It was silently ignored and the resume opened at track 1. |
| HTML5 drag-and-drop for the queue | Mouse-only; does nothing on a phone. Pointer Events + `touch-none`. |
| `document.hidden` as "the listener is away" | It is only true when this tab stops being the active tab in its own WINDOW. Another app, another Space, DevTools in its own window — all leave it FALSE while the browser suspends the video anyway. Recovery then skipped the track as unplayable, and the next, and the next. Measured: focused → 2 skips in 22s; unfocused → 0. **`hasFocus()` is the other half.** |
| Loading a mix (`list=RD…`) into the embed | Answers error 150 and never plays. Measured directly. A mix has no playlist page to scrape either, and the watch page is refused from a datacenter IP — so `lib/ytmix.ts` reads it from YouTube's internal `next` endpoint and plays it as a virtual queue. |
| Walking a whole watch response for a mix's songs | The recommendations rail uses the same renderer shapes, so a naive walk returned 44 unrelated videos with the 25-song mix buried inside — wrong in a way that still looks like a working queue. `findMix` narrows to the mix subtree first. |
| Requiring a resolved video id before building the embed | An imported queue has none: songs are matched to videos at play time, so on arrival nothing is matched. `ensurePlayer` returned for want of an id, `playVirtual` returns for want of a player, and the two deadlocked — play, next and the queue rows all dead, silently. `ensurePlayer` resolves the current track first. |
| A bare `.icon-btn { position: relative }` in `globals.css` | Ties with Tailwind's `.absolute` on specificity and, sitting later in the file, wins — so any positioned icon button silently reverts to `relative`. It cost two sessions: once in the hover-label rule, again in the `(pointer: coarse)` block, where it broke phones only. **Any global rule targeting a utility class must use `:where()`.** |
| A `position: fixed` theater overlay | Forces a body scroll lock, which traps the reader on one screen. Theater is an ordinary block in normal flow. **One deliberate exception:** a phone in LANDSCAPE with video on (`(orientation: landscape) and (max-width: 1023px)`) goes `fixed inset-0` and fills the screen, because nobody rotates a phone to read a page. No scroll lock is taken even then, the mini bar is suppressed, and the header carries an explicit Exit full screen — nothing can un-rotate a handset, so without a door that state is a trap. |
| Listing a host in `img-src` and expecting the service worker to fetch it | The headers apply to `/:path*`, which includes `/sw.js`, and **a worker inherits the CSP delivered with its own script**. A `fetch()` inside it is `connect-src`, not `img-src` — so every thumbnail 504'd for anyone controlled by a worker, while a first visit looked perfect. `i.ytimg.com` is now in both. |
| Changing the CSP without bumping `VERSION` in `public/sw.js` | An installed worker keeps running under the policy it installed with. Same bytes → no update → the fix reaches nobody who already has the app. |
| `window.addEventListener('load', …)` inside a React effect | The effect runs after hydration, which is after `load` — so the listener is added to an event that already fired and never runs. The service worker was therefore registered only when the timing happened to go the other way: offline gave the browser's dinosaur page, and the same build was sometimes controlled by a worker and sometimes not. Check `document.readyState` first. |
| Assuming a HIDDEN page stops the music | It does not. Measured: hidden the whole time, a song ran from 0:13 to 0:44 and carried on. What kills it is the page being **frozen**, which is what a phone does to a background tab — and a frozen page returns with its video reset to 0:00 and paused. Chrome does not freeze a page that is making a sound, but ours makes it from inside a cross-origin iframe, so the top-level page counts as silent. `lib/keepAudible.ts` plays a 60Hz tone at -56 dBFS while music is playing, for exactly that reason. Do not "optimise" it away. |
| Expecting a phone to keep playing after switching apps | The browser pauses the video inside the embed, and the recovery loop cannot answer — a backgrounded page's timers are throttled to almost nothing. The PAUSED **event** is still delivered, so the resume lives in `onStateChange` itself: a pause that was not the listener's own answers with `playVideo()` immediately (measured: 2ms), bounded to 3 pulls per rolling 30s so a platform that keeps re-pausing (iOS without a gesture) is not fought forever. The media-notification Play button is the fallback, which is why its handler calls `ensurePlayer()` itself. |
| Trusting a pause that arrives just after the page comes back | A sleeping page does not stop **receiving** the embed's messages, it stops **running** them — they queue, and the browser's own pause is delivered in the first instant the page wakes, when it is visible and focused again and looks exactly like the listener pressing pause. `intent` then dropped to `pause` and the music never resumed. A pause only counts as the listener's if the page has ALSO been in front for 1.5s (`frontSince` in `lib/actions.ts`). |
| Building the radio from the first few hits of each seed artist | A pure function of the seeds: the same twenty songs, in the same order, every single time — so a searched song led into one fixed list that came back again and again. The radio now seeds each REAL artist name out of the credit (`artistNames` — an artist page is found by exact name, so a joined "Pritam, Arijit Singh" matched nobody) and reads each one's own CATALOGUE (`artistSongsClient`, 50 a page — a search of an artist's NAME just repeats their mega-hits) and draws from the pool with `pickRadio` (`lib/radioPick.ts`): interleaved by rank, the last 80 played songs dropped, then a random draw biased toward the front. Up to three more seeds come from the GENRE the current artists belong to (`genresFromArtists` → that genre's other artists, drawn at random) and are read with a PLAIN SEARCH, their best-known songs — a catalogue read of a genre mate goes deep enough to surface their devotional and qawwali work, which a Bollywood song does not lead into. History seeds are a fallback now, not a co-seed. so a searched song leads into its own kind of music and into a different corner of it each run — the seeds vary, not just the order. Relevance kept, repetition gone. Mirrored in the app's `PlayerController.pickRadio`. |

| Revealing a skip link on `:focus-visible` alone | It is a heuristic, and on a touch screen it says yes to focus that SCRIPT moved before the first touch — measured: the close button every sheet focuses on open matches `:focus-visible` on a phone, while the same `.focus()` after a tap does not. The "Skip to the player" pill ended up sitting across the top of the page, over the header, on a device with no Tab key in existence to have asked for it. The reveal is gated on `@media (pointer: fine)` in `app/page.tsx`. The link itself is untouched: first in the document, focusable, read aloud, and visible the moment a real keyboard reaches it. |
## 4. Playback control flow

`components/PlayerHost.tsx` renders the mount point — an EMPTY
`display:contents` wrapper whose single child div is appended by a ref
(`attachMount`), so React holds no reference to the div the IFrame API replaces
with its iframe, and is given neither `children` nor `dangerouslySetInnerHTML`
for that wrapper, so it never writes to its contents either; React deleting a
node YouTube had already replaced is what crashed the page to the error boundary
mid-playlist on 22 Oct 2026 — and runs a **500ms reconcile loop** that re-derives the truth from the player instead of trusting our own
flags. It is the recovery mechanism for everything:

- No embed, or an embed that never reported ready → `ensurePlayer()` rebuilds it
  (after an 8s grace, so a slow line is not torn down).
- `intent === 'play'` but the player is idle → nudge, up to four times, then skip
  the track as unplayable.
- **Two exceptions that must never count as stalls**, or the queue skips through
  itself: the listener is **away** — `document.hidden || !document.hasFocus()` —
  and `!unlocked` (no gesture yet, so the browser is refusing sound).

`intent` is what the listener asked for; `playing` is what the player is doing.
They drift apart constantly and the difference is the point.

**A finished load asks what the listener wants NOW** (`startOnReady`). A source
takes seconds to resolve and the transport stays live the whole time — a switch
leaves `playing` true, so the button says pause and people press it. Both
players used to start the song anyway when the source came up, because each
replayed the autoplay it had set out with: the `<audio>` engine from its
`canplay` (first load AND the network-blip retry), the embed from its `onReady`.
That is the "the controls don't always work" report, on both players, and the
same bug the app had. The engine now keeps `wantPlaying` — set by `load`, by
`playVideo`, cleared by `pauseVideo`/`stopVideo` — and the embed re-reads
`intent`. A paused retry still seeks back to where the listener was first, so
their place survives and comes back on the next press.

**The queue looks ahead** (`prewarmNext`, on every PLAYING). It resolves the
next few searches — not just the first four of the list, which left every song
from the fifth on paying a `/api/resolve` at the gap — and asks `/api/stream`
about the next song now. A 404 or 501 (`noAudioHere`) means JioSaavn does not
have it, so it joins `embedOnly` a whole song early and goes straight to the
embed instead of being discovered there by the audio engine failing on it mid-
gap. It asks twice: once now, for that answer, and once about forty seconds
before the song ends, because the redirect is only cacheable for a minute and
the warm that saves the switch is the late one (a single long timer, which a
page making sound keeps running in the background). Shuffle picks its next song
at random when it needs one, so only the searches are warmed then.

The bytes themselves cannot be pre-loaded here: the audio host sends no CORS
headers — deliberately, see `createAudioEngine` — so the page may not read,
store or hand on any of them, and only the element itself can fetch them.

## 5. Data sources, none of them official APIs

There is no YouTube or Spotify API key anywhere. Everything is read from public
pages, which means **every one of these parsers can break without notice, and
some break silently**:

- `lib/resolve.ts` — YouTube search results (~1MB) → best video id for a song.
- `lib/ytlistParse.ts` — a playlist page → video ids. YouTube recently replaced
  `playlistVideoRenderer` with `lockupViewModel` wholesale; **both shapes are
  handled and unit-tested**, because an empty result looks exactly like a private
  playlist.
- `lib/ytmix.ts` — a MIX (`list=RD…`), from YouTube's internal `next` endpoint.
  The embed cannot play mixes at all, so they become a virtual queue.
- `lib/ytchannelParse.ts` — a channel's `/playlists` page → every public
  playlist on it. This is the **connector** (`components/Connectors.tsx`, in the
  library panel): paste your channel link and your playlists come across. See
  §5d for what it deliberately cannot do.
- `lib/spotify.ts` — the embed page's `__NEXT_DATA__` → titles, artists, the list
  cover. Tried twice, a beat apart: a shared host gets refused sometimes.
- `lib/spotifyArt.ts` + `/api/spotify/art` — per-track covers via public oEmbed.
- `lib/importParse.ts` + `lib/importList.ts` — **every other service**, split the
  same way `ytlistParse` is split from `ytlist`: the parsing has no imports and is
  unit-tested, the fetching lives next door.
  - Apple Music — the `serialized-server-data` blob on the catalogue page. The
    slug in a link is decorative; only the id and the storefront are used.
  - JioSaavn — `api.php?__call=webapi.get`, what their own web player calls.
  - Gaana — `window.__PRELOADED_STATE__`, left in the page by their server render.
  - Deezer — `api.deezer.com`, genuinely public and unauthenticated. It answers a
    private or missing list with **200 and an `error` object**, which reads as a
    successful empty playlist unless you look.
  - Each of those pages carries recommendation rails BUILT FROM THE SAME SHAPES as
    the track list, so every lookup addresses the track list directly rather than
    walking for it — the same trap `findMix` exists for.
- **No audio comes from any of them.** Spotify's is DRM-protected and the rest are
  no different: each song is matched to a YouTube video instead.

**Which recording plays** is `pickBest` in `lib/saavnMatch.ts`, mirrored line for
line by the app's `JioSaavnService.pickBest` — the two scorers have to agree or
the phone and the site play different audio. A hit must share a word of the
title, and a hit that **names its artists and agrees with none of them is
skipped**, not merely penalised: five of the first eight reports from the report
button were a same-title recording by another band whose length happened to fit
(Muse's *Hysteria* at 227 seconds against another band's 226, inside the
tolerance). Refusing costs nothing — the caller falls back to YouTube, which has
the real song — and ONE name in common is enough, because JioSaavn routinely
credits fewer artists than an import knows about. `npm run accuracy` scores the
whole corpus against the live catalogue; run it before touching any of this.

Every upstream call is wrapped in `singleflight` (one shared fetch per key) and
answered with cache headers so the CDN absorbs repeats.

## 5d. The connectors, and why there is no OAuth

`components/Connectors.tsx` → `/api/ytchannel` → `lib/ytchannel.ts`. Paste a
YouTube channel link, get every **public** playlist on it, add them to the
library — where the existing sync carries them to the account like anything else.

What it cannot do, and why the gap is deliberate rather than unfinished:

- **Liked Songs and private playlists are not on the page at all.** They belong
  to the signed-in Google account, and reaching them needs the
  `youtube.readonly` OAuth scope. Google classifies that as **sensitive**: a
  public app must pass verification (privacy policy, verified homepage, demo
  video, a review measured in weeks) before anybody but hand-added test users
  can sign in. Half-shipping it would mean a connector that works for one
  account.
- **There is no Spotify equivalent, and it is not an oversight.** A Spotify
  profile page carries no playlist data whatsoever — checked, the HTML has zero
  playlist references, it is drawn client-side from their API. So Spotify is
  OAuth or nothing, and a Spotify app is capped at **25 named users** until
  Spotify grants a quota extension, which they review case by case. Note also
  that Spotify could never supply audio: a connector would read track names and
  match them to YouTube, which is exactly what pasting a Spotify link already
  does.

`channelPath()` in `lib/ytchannelParse.ts` is a **trust boundary** — what it
returns is concatenated into a URL the SERVER fetches, so a loose parser here is
request forgery. It is checked on both sides: in the browser for a useful error
message (`apiFetch` collapses every non-2xx to `null`, so the route's own
wording never reaches anyone), and again on the server, because a guard that
only runs in the browser is not a guard.

Imports go through `importLists()` in the store, never `rememberList()` in a
loop: that one stamps `playedAt` and increments `plays`, so importing forty
would claim you had just played all forty. `importLists` also only takes what
fits under `LIBRARY_MAX` — an earlier version put the new ones first and sliced,
which let a 200-playlist channel delete a library of pinned and renamed lists.

## 5e. Accounts & sync (`lib/sync.ts`, `lib/auth.ts`)

Optional Firebase accounts (Google / email+password). The device is the source
of truth; Firestore (`users/{uid}` totals + `users/{uid}/playlists`) is a
replica. Writes are the scarce resource, so `planPush` only sends what actually
changed. Wired in `PlayerHost.tsx` off the `uid`.

Four sync moments:
- **On sign-in** (`syncOnSignIn`): reads the account first, then decides —
  account-empty adopts this browser, browser-empty adopts the account, an
  already-linked browser merges silently. Only when **both** sides already hold
  playlists on a **first** link is there no correct automatic answer, so it asks
  once (keep both / account / this browser) via the `MergeChoice` dialog, which
  registers itself through `setMergeChoicePrompt`. Null prompt ⇒ `merge`.
- **On tab-hide** (`syncOnLeave`): pushes this browser's changes up. Not forced —
  `planPush` skips when nothing moved.
- **On sign-out** (`signOutOfMehfil`): pushes **before** signing out, while the
  account is still writable, then `clearLocalAfterSignOut` wipes the device copy.
- **Once a day** (`maybeDailySync`): opportunistic on open and on the tab
  returning to the foreground (not a timer) — pulls other devices' changes so a
  long-open or returning session catches up, at most one reconcile per day.

The merge/plan primitives live apart and are unit-tested: `lib/syncMerge.ts`
(`mergeLibraries`, `mergeTotals`) and `lib/syncPlan.ts` (`planPush`,
`fingerprintList`).

## 5b. Text size, and why every size is in `rem`

Type sizes across the app are `rem`, never `px`, and `html { font-size: calc(100%
* var(--text-scale, 1)) }` is the one number they all multiply. Two things fall
out of that, and both were asked for:

- A browser or phone set to larger text enlarges the WHOLE interface, together.
  With `px` sizes it changed nothing at all.
- Settings → Text size (in the library panel) sets `--text-scale`, which is the
  reader's own multiplier on top of that. It is persisted with the rest of the
  session.

Anything that must not overflow when both are turned up needs to be able to wrap
or truncate: the top bar wraps, and the stat labels — single words with
letter-spacing, so they have nowhere to wrap to — truncate rather than run out
over the card edge. **Check a change at 125% browser text and the `Larger` step
before calling it done**; that combination is where layout breaks first.

## 5c. Every icon-only control needs a name — and a tooltip

A control whose face is an icon and nothing else **must** carry both an
`aria-label` and a `title`. Spread `labelled()` from `lib/labelled.ts` rather
than writing the two out separately:

```tsx
<button {...labelled('Previous track')} className="icon-btn">
  <Prev />
</button>
```

Why both, and why one helper:

- `aria-label` is what a screen reader announces. Without it the button is
  announced as "button", which is useless.
- `title` is the tooltip a mouse gets after resting on the control. Without it,
  an icon whose meaning is not obvious — a shuffle, a repeat-one, a drag handle
  — has no way to explain itself to somebody who can see perfectly well.
- Written as two attributes they eventually disagree, and the version people can
  *see* is usually the one left stale. One argument cannot drift.

`title` rather than a tooltip component of our own: the browser draws it outside
the page, so no `overflow` clips it and no `z-index` buries it, it follows the
reader's own timing and font size, and a phone — where hover does not exist —
ignores it instead of being handed a box that has to be dismissed.

**Do not add a tooltip to a control that already shows its label.** Repeating
text that is on screen is noise, and the tooltip covers what it is describing.
The exception is a label the layout hides at some widths (`hidden sm:inline` in
the top bar): those are icon-only on a phone, so they need the name.

This is part of "done" for any new feature, in the same way a test is.

## 5f. Where the listener is, and what leads the home

`lib/market.ts` answers one question — lead with Indian music or with global? —
from the **clock and the device language**, with no location permission and
nothing sent anywhere. (Firebase Analytics does derive a country from the IP,
but it keeps that server-side for its own reports and never hands it to the
client, so it cannot be used for this.)

The order of its three tests is the whole design, and it is load-bearing:

1. An **Indian language** settles it anywhere on earth — a phone set to Hindi
   wants Hindi music in Ohio too.
2. Otherwise the **UTC offset**, because it is the only signal that says where
   the person actually is. +4:00 to +6:00 is `in`, everything else `global`.
3. Only with no clock at all does the locale's **region** get a say.

Never take the locale's region literally on its own: most browsers in India
report `en-US` or `en-GB`, and reading that as "American" would move the entire
home audience off Bollywood. That is what test 2 is protecting.

What the market changes is the **seeds**, never the listener's own choices —
`lib/tasteGenres.ts`. `genresFor(m)` returns the same genres in a market's
order, with a global twelve for the genres whose artist lists were Indian by
default (hip-hop, dance, workout, lo-fi, romance, indie, 90s, rock, classical);
`popularSeedsFor(m)` is the "Popular right now" fallback. Both are pure and take
the market as an argument, so the data module stays import-free and testable;
the components call `market()` themselves. Picked artists always win — region
only fills the gap where nothing has been chosen.

**A global seed is an artist's NAME, never a description.** JioSaavn's search is
weighted to India: `top english songs` returns *Kiya Kiya*, `pop hits` returns
*Popat Bole*. Every global name in that file was checked against the live
catalogue, and the ones that came back as something else (Drake → a Punjabi song
called Drake, Queen → a Haryanvi one, Erik Satie → a Tamil one) are deliberately
absent. Check any new one the same way before adding it.

**Listening outranks the market everywhere except the chart.** The rows that
are about the listener take the region only as a starting point and hand it
back as evidence arrives: Daily Mixes and "Artists for you" run one waterfall
(played artists → taste → one lead artist per genre, `lib/artistCircles.ts`),
and the Recommended playlists now run picked genres → **genres the plays
imply** (`genresFromArtists`, matched against every market's artist lists so an
American playing Divine still gets Hip-Hop) → the market's order. A picked
genre still beats a played one: a tick is a statement, a play is evidence. The
chart row is the deliberate exception — it is about the place, not the person.

**"Popular right now" is the catalogue's own chart**, not a search —
`trendingSaavn` in `lib/saavn.ts`, reached through `/api/search?kind=trending`
with the language in `q` and cached six hours. `content.getTrending` takes
`entity_language`, which is the only way to get a *current* English list: the
ordinary search is India-weighted, so no wording works (see above). The rows
come back in the same shape as a search result, so `rowsToHits` parses them.
Empty chart → the market's artist seeds, exactly as before. Only the no-taste
shelf is the chart; once somebody has picked artists that row is about them.

**Which chart** is `chartLanguageFor(locale, market)`: the device's own
language when the catalogue carries it — a Tamil phone gets the Tamil chart in
Chennai or in Toronto — else the market's, Hindi or English. `CHART_LANGUAGE`
holds the sixteen Indian languages the source actually answers to, each one
checked against the live endpoint; **there is no Spanish, Korean, Japanese,
French, Arabic or Portuguese chart at the source**, so the rest of the world
gets English rather than an empty shelf. `en` is deliberately not a key: most
phones and browsers in India report en-US or en-GB, so English can only ever be
the market default, never something a language code asks for. The names are
fixed because they are the catalogue's own spelling — nothing about what plays
is, every chart is fetched live, and a language that stops answering falls back
to the market default. On the web it arrives through `useChartLanguage()`,
`null` until the browser has said, so the shelf waits one frame instead of
fetching the Hindi chart and then the Tamil one (see `lib/useMarket.ts`).

`tasteForEditing` validates a saved taste against **every** market's artists, not
the current one's — a taste picked in Delhi and edited in Toronto must come back
ticked as it was left. Mirrored in the app's `lib/services/market.dart` and
`lib/data/taste_genres.dart`; the two rules must stay identical or the same
person gets a different home on their phone and their laptop.

## 6. Caching

`lib/trackCache.ts` — bounded `localStorage`, coalesced writes, halves itself on
a quota error. Kinds: `meta`, `resolve`, `lyrics`, `art`, `splist`.

**`splist` (an imported list, keyed `<platform>:<kind>:<id>`) is what makes a
refresh reliable**: the page
renders from cache first and only then asks the source again, so a refused
upstream fetch is invisible instead of "could not read that link".

**The audio itself is not cacheable.** It plays inside a cross-origin iframe, so
the stream is not reachable from this origin — it cannot be intercepted, stored
or pre-buffered. What is cached is every round trip *around* the audio.

## 6b. Feedback, and the one admin

Anyone — signed in or not — can send a message and an optional rating from the
section above the footer. It goes to Firestore's `feedback` collection and
nowhere else, with no page URL, no device details and no identity beyond the
account name when there is one.

**Nobody scrolls that far, so they are asked.** `components/ReviewPrompt.tsx`
puts one line under the player — once a song has actually been counted, never
before — that takes them to the form. `lib/reviewPrompt.ts` owns when: a day
after the first pass, then three, a week, a fortnight, a month, until they send
something, at which point it stops for good. The app runs the same rule in
`lib/services/review_prompt.dart`.

**Reading it back is a Firestore rule, not a UI check.** `admin/{uid}` is a
document only the console can create; its existence is the permission.
`lib/feedback.ts:isAdmin` asks the same question the rules ask, purely so an
inbox that would be empty is not rendered — a browser that lies about the answer
still gets nothing back.

`firestore.rules` in the repo root is the source of truth for all of this and is
**not deployed from here**: paste it into the console, or
`firebase deploy --only firestore:rules`. The client assumes those rules exist,
and a client assuming rules that do not exist is the shape of a data leak.

**Errors** (`lib/errors.ts`, `lib/errorReport.ts`): the website's crash log, since
Crashlytics has no web SDK. Uncaught errors / rejections / boundary catches become
one bounded `errors` document each (kind, message, stack, path, UA, deploy stamp,
the diagnostics trace tail) — write-only for the world, admin-read, de-duped and
capped per session so a throwing loop is one write. The admin's Feedback section
grows an "Errors" panel; an Analytics `exception` event fires too. Two filters keep
the collection worth reading: `fromExtension` (every located frame belongs to a
browser extension) and `isNoise` (a stackless "Script error." from a cross-origin
script, a Firebase Installations failure, a wallet extension's `window.ethereum`,
an abort with no reason — the browser's own word for a cancelled fetch — and a
`Failed to fetch` thrown *inside* an extension frame, which is the extension's
network, not ours) — 29 of the first 49 reports were one of those.

**Moderating what comes back.** The admin half of the Feedback section is no
longer read-only: a review can be **hidden** (archived — it drops out of the
list, a toggle brings it back) or **deleted**, and a report can be deleted;
either can be copied, one row or the whole filtered list, as plain text for
pasting to whoever can fix it. Reports are read apart by `reportGroup` —
song · app · crash — because one collection holds three jobs that are acted on
by different people.

`firestore.rules` is where this is actually enforced, and the shape matters: an
admin `update` on `feedback` may touch **nothing but a `hidden` boolean**
(`diff().affectedKeys().hasOnly(['hidden'])`), so no console, no script and no
compromised session can rewrite what somebody wrote and leave it looking
original. On `errors`, `update` stays **false even for an admin** — a report
that can be edited is evidence that can be altered, and deleting one is honest
where rewriting it is not.

**Reporting a problem that is NOT about a song.** `components/ReportProblem.tsx`
takes a `general` flag: with it, the sheet drops the song it was about and
offers `APP_ISSUES` instead (something is broken, a sign-in or account problem,
something looks wrong, something else). It is reached from **Library → Something
wrong?** — until it existed the only way to tell us anything was to be playing
something, because the reporter lived behind the player's "…". Everything else
is unchanged: the same `errors` collection, the same once-per-(issue, song,
install, hour) id, the same automatic context. The app has the twin, under
**Settings → Report a problem**.

## 6b2. The app's update policy lives here, in a document

`config/updates` — a master switch and three allowances (how many launches a
major / minor / patch update may be passed over before the app stops taking no
for an answer). The website never acts on it: it updates itself. It is edited
here, at `/admin/updates` (`components/UpdatesAdmin.tsx`, `lib/updates.ts`),
because the admin lives on the website — and the parsing and the bounds are in
`lib/updatePolicy.ts`, a pure twin of the app's `models/update_policy.dart`,
because a document this page writes is one the app has to be able to read.

The defaults are the app's old hardcoded numbers (0 / 6 / 12) and `-1` means
never force. Everything is bounded in `firestore.rules` as well as in both
parsers: this is the one setting that can lock a listener out of their music.
The merchant's guide is `docs/UPDATES.md`.

## 6b3. One message to everyone, and why it has a server behind it

Notifications to every listener at once — phones and browsers, signed in or
not. Composed at `/admin/notify` (`components/NotifyAdmin.tsx`), shaped by
`lib/broadcast.ts` (the pure twin of the app's `models/broadcast.dart`), and
sent by `/api/push/send`, which is the only place a message can be sent from.

**How the notification LOOKS is decided here, not in the app.** Android draws a
message that has a `notification` block without ever waking Dart, so nothing
about its appearance can be put right on the phone — `fcmTopicMessage` has to
carry the lot: `image` (what makes it expand to a picture), `icon`, `color`,
`notification_priority`, `default_sound`, `default_vibrate_timings` and
`visibility`. Without them the small icon came through in the system's default
grey and the message read like a line of plain text. The app's manifest names
the same gold as its `default_notification_color`, for a sender that sets none.

It needs a server for two reasons Firestore cannot cover. Sending to a **topic**
is an FCM call, not a document write — and FCM's HTTP v1 API only accepts an
OAuth token minted from a service account (the legacy server key is gone), so
the credential can never be in the browser. And a send is irreversible: the
route verifies the caller's Firebase ID token and looks up `admin/{uid}` itself
rather than trusting anything the page says (`lib/adminAuth.ts`,
`lib/googleAuth.ts`).

Everyone is on ONE topic, `all`. A browser joins it by registering its FCM
token with `/api/push/register`, which subscribes it server-side; the app
subscribes itself (`services/push_service.dart`). There is no list of
recipients anywhere, which is the point: no account needed, and nothing to
leak.

**Off by default, and inert without its two secrets.** With no
`FIREBASE_SERVICE_ACCOUNT` the send route answers `not-configured` and the
prompt never appears; with no `NEXT_PUBLIC_FIREBASE_VAPID_KEY` the browser half
cannot ask for permission. `components/PushPrompt.tsx` waits 45 s before it
offers anything and remembers a no. The guide is `docs/NOTIFICATIONS.md`.

## 6b4. Reports the admin console showed, and what became of each

Nine reports from 21–26 Nov, all on build `1e7682a`, all resolved:

  * **Two "play pressed, nothing happened" (`play:user-no-player`).** Two causes.
    `loadIframeApi` cached a REJECTED promise for the life of the page, so one
    failed load of the YouTube script left every later press dead until a
    reload — a failure is now forgotten (and a script that never answers times
    out at 15 s). And a song once marked `missing` was never retried by the
    reconcile loop, so play on it did nothing forever; the press now clears the
    mark and looks again, and if it is still not found the queue moves on.
  * **One `removeChild` NotFoundError** that took the whole page to the error
    boundary. Page translation and extensions move nodes under React, whose
    commit phase has no catch. `lib/domGuard.ts` makes removing an already-gone
    node (and inserting before a moved reference) quiet instead of fatal.
  * **Five "NetworkError when attempting to fetch resource"** from one Firefox
    on Android, each on page load with an EMPTY stack. Dropped as noise only
    when the stack is empty (`isNoise`); the same message from our own code
    has a stack and still reaches the admin. A bare "Failed to fetch" stays
    logged on purpose.
  * **One "Loading chunk failed"** — a tab left open across a deploy. The error
    boundary reloads once per tab (sessionStorage flag, so a genuinely missing
    chunk cannot loop) and does not report it.

The console also has **Delete all** on Inbox and Reports: it deletes exactly
what is listed (the hidden toggle and the report filter apply), says how many
first, and drops only the ids that really went. App and website are the same.

## 6c. Ads, and the switch that has to leave no trace

`config/ads` in Firestore is the only place ads exist. Nothing about them is in
the code: not a link, not an image, not which screen shows what. `lib/ads.ts`
watches that one document, caches the last good copy in `localStorage` so a
cold start is not a flash of nothing, and hands it to `AdsProvider`.

**Off has to be free.** The master switch is off, and while it is, every one of
the components in `components/Ads.tsx` returns `null` — not an empty `div`, not
a zero-height box with margin. A page with ads off is byte-identical to the page
before any of this existed, and the widget tests in the app assert exactly that
(`test/ads_widget_test.dart`), because a promise that "it does nothing when off"
is the kind that rots quietly.

The built-in creatives are a choice too: `HOUSE_ADS_BY_ID` holds them, the
document's `house` list says which an admin kept, and keeping none means a
format with no creatives of its own shows nothing rather than falling back.
An image or a video whose text fields are filled draws those words over the
picture under a scrim (`overlay`), so nobody has to choose between their own
artwork and the wording.

The spot between songs is a LIST, not one clip: `audio.items` holds a creative
per spot, each with its own sound (`AdItem.clipUrl`) and its own card, and
`audio.useBuiltin` keeps the bundled `/ads/nirmaan_spot.m4a` in that rotation
rather than instead of it. `audioCreatives(cfg)` resolves the order (built-in
first, then theirs, with the old single-`clipUrl` document folded in as one
spot) and `lib/audioAd.ts` walks it one per break, remembering where it got to
in `mehfil.ads.audio.ix.v1`. Keeping none is a real answer: no spot plays.

`lib/adsConfig.ts` is the whole brain and is pure — no Firebase, no React, no
`window` — so `node --test` can run the frequency caps, the https-only link
check and the audio-ad arithmetic directly. The Dart twin is
`lib/models/ad_config.dart` and the two are kept to the same rules by hand;
when you change one, change the other, the way the rest of this project's
twins work.

**Links are validated, not trusted.** `safeLink` accepts `https://` and nothing
else, so an admin's typo or a tampered document can never put a `javascript:`
or an `http:` URL behind an ad. Items that fail parsing are dropped one by one —
a bad item cannot take the whole config down.

**Rules cannot loop**, so per-item validation lives in the parsers above; the
`config/{doc}` block in `firestore.rules` does what rules can do: world-read
(the app cannot show an ad it cannot read), admin-write, a fixed key list, a
size cap per section.

Audio ads run on their own `Audio` element (`lib/audioAd.ts`) and the app runs
them on a second `AudioPlayer`, so the queue, the history, On Repeat and the
listening stats never see one. An ad is not a song anybody played.

`/admin/ads` is the admin screen, `noindex`, same `admin/{uid}` permission as
the feedback inbox. `docs/ADS.md` is the version of all this written for
whoever is actually selling the ads.

## 6c2. Never play this — blocked songs and artists

Two lists in the store, persisted with everything else: `blockedSongs` (by
video id, with the title and credit kept beside it so the list is readable) and
`blockedArtists` (names as the listener saw them). The RULE is `lib/blocked.ts`
and is pure — the store owns the state, that module owns the matching, and the
matching is tested without building a queue.

**An artist is matched per NAME, not per credit.** "Arijit Singh, Pritam" is
two artists, and blocking one must not depend on the other being there, so
`artistNames` splits the credit first — the same split the site shows artists
with, so what gets blocked is what the listener was looking at.

**Lowercase is the whole of the matching.** No fuzzy matching and no aliases:
blocking "Honey Singh" does not block "Yo Yo Honey Singh". Guessing would
silently hide songs nobody chose to hide, which is the one failure a listener
cannot diagnose.

**NOTHING BLOCKED MAY SOUND, BY ANY ROUTE.** A listener who blocks a song and
then hears it has been told the feature works and watched it not work, so the
rule is enforced at every point a song can start — not once, hopefully, in the
place the bug was reported from:

- `playVirtual` and `playAt` are the GUARANTEE for anything WE start: a row
  tapped, next, previous, the end of a track. Both move to `nextAllowedIndex`,
  which wraps **once** and then gives up — blocking an artist and opening their
  page is a real way to reach a queue where everything is blocked, and that has
  to stop rather than spin.
- `toggle` refuses to RESUME a blocked song. A song blocked while it sat paused
  used to come straight back on the play button, a media key or the OS media
  controls, none of which go near a list anyone can see.
- `syncPlaylist` catches the embed advancing ITSELF. In `mode: 'yt'` the
  running order belongs to YouTube: when a song ends it starts the next video in
  its own copy of the playlist without asking us. That is where we find out.
- `refuseIfBlocked` in `actions.ts` is the last line, and it is the one that
  covers routes nobody has thought of yet: it runs when sound actually starts
  (`PLAYER_STATE.PLAYING`, matched on the video sounding rather than `index`,
  which the embed's own advance has not caught up with), and again whenever a
  credit arrives late — `hydrateTitles` and `adoptVideoData` are often the first
  time we know WHO is singing, and the answer can be someone blocked.
- `leaveIfBlocked` in the store runs from `blockSong`/`blockArtist`, so a block
  made anywhere moves off the song playing instead of waiting for it to end.
  Paused is left alone on purpose: nothing is being heard, and `toggle` will
  refuse it — blocking must never START audio.
- `playTasteTracks` filters as the queue is BUILT, so a shelf does not still
  list someone the listener blocked. That is what makes the queue LOOK like the
  guarantee; it is not the guarantee itself.

**A blocked song also LOOKS blocked — and looks blocked RATHER THAN BROKEN.**
`components/BlockedGate.tsx` dims any row it wraps, marks it with a ⊘, swallows
the click and offers to lift the block — naming what is
actually in the way (`blockReason`), because "unblock this song" on a song held
back by its artist is a button that leaves the row exactly as grey as it was.
Every surface that lists songs wraps its rows in it: the home shelves and song
cards, a playlist, the queue, up next, search (library, catalogue and the
YouTube fallback alike), the library panel and an artist's page.

The ⊘ is not decoration. Dimming on its own already means "we could not find
this song" in the queue (`t.missing`), and in the app it means "not available
offline" — so a blocked row that was only dimmed was indistinguishable from a
broken one, which is a different problem with a different answer. The mark is
drawn OUTSIDE the dimmed layer, at full strength, because a 40% mark over 40%
artwork is the thing nobody could read. Unblocking
lifts everything holding that song, then plays it, because one confirmation has
to be enough.

Undoing in bulk lives in the library panel, under **Blocked**, hidden entirely
when nothing is. Without it a block made by accident is permanent and invisible,
and the listener is left wondering why a song they like never comes up.

The twin in the app is `services/blocklist_service.dart`, with the same rules
and the same tests.

**Blocks follow the account now, and the sign of a timestamp is why.** They
used to be device-only: "never play this" held in one browser and nowhere
else, and a new phone started hearing everything again. They ride in the SAME
account document as history and liked songs (`users/{uid}/data/songs`, field
`blocked`) — one read, one write — and merge by the same rule as a like: every
row carries a SIGNED timestamp, `+ms` blocked then, `−ms` unblocked then, and
the larger magnitude wins.

The sign is the whole design. A present/absent set merges as a union, so a
block made anywhere would stick forever and lifting it would be undone by the
next sync — the bug likes already had, fixed the same way. An unblock
therefore writes a TOMBSTONE (a negative row) rather than deleting: a deleted
row is one the next sync cannot tell from one this browser never heard of, and
the account would hand the block straight back. Tombstones are capped at the
newest 300; blocks never are.

`blockedSongs` / `blockedArtists` are unchanged and still what every matcher,
gate and list reads — what is blocked RIGHT NOW. `blockedLog`
(`lib/blockedSync.ts`) is the ledger behind them, including the unblocks, and
the two lists are DERIVED from it in `bumpBlocked` so they cannot drift apart.
A browser that blocked things before the ledger existed is migrated the first
time anything touches the blocklist, at a timestamp any real decision
out-votes.

## 6c3. The Spotlight feed — the one ad format with a page of its own

Every other format meets the visitor somewhere they went for something else,
so all of them are small, muted and easy to ignore. This one is the opposite:
`/spotlight` (`components/Reels.tsx`) is a full-screen vertical feed, scrolled
like Instagram, that the visitor chooses to open — so a creative gets the
whole viewport and may have sound once they ask for it.

Each entry is an ordinary `AdItem`: `kind` picks video or image, `url` is the
file (Cloudinary or anywhere https), the words and the link are the fields
every other format already uses. `creativesFor(cfg, 'reels')` drops built-in
house cards and anything without a usable file — they have no picture, and a
full screen of a text card is not a reel.

Three rules: only the reel in view plays (an IntersectionObserver pauses the
rest, and scrolling away rewinds); the sound starts off, and turning it on
PAUSES the music, with the music given back on mute or on leaving — but only
if this page is what stopped it; and the LINK only exists while the feed does,
so the footer pill appears and disappears with the document. The page is
`noindex` on purpose: promotional content that changes whenever an admin saves
is a page that ranks for nothing. The URL is fixed even though the feed's NAME
is configurable (`reels.label`, default "Spotlight"), so a printed link keeps
working when the merchant renames it. The app twin is the fourth bottom tab
(`lib/screens/reels_screen.dart`).

## 6d. What the recommendations are built on

Everything that recommends music — the auto-radio, "Because you listened to…",
the Daily Mix row, the artist circles — used to count PLAYS, so a song skipped
after three seconds weighed exactly as much as one played to the end.

- `lib/tasteProfile.ts` turns the play log into a signed score per artist: a
  real listen (30 s, or half the song) is positive, a song left at once is
  negative, a like is worth more and never fades, and everything else decays
  with a three-week half-life. Pure and dependency-free — `namesOf`/`keyOf`
  are passed in, the way `pickRadio` takes `keyOf` — so `node --test` runs it
  directly. `tasteProfile()` in `lib/actions.ts` wires in the real helpers,
  this browser's log and the account's combined one.
- `lib/playLog.ts` gained `noteHeard`, written by `PlayerHost` when the song
  stops being the current one, so a logged play carries how much of it was
  actually heard (`ms`/`d`) rather than just "it happened".
- `pickRadio` keeps the station listenable: a song they walked out of never
  comes back (never relaxed), the same artist never plays twice running, no
  artist takes more than an even share, and one slot in four goes to an artist
  they have never played. Each rule gives way in that order rather than
  handing back a short radio.

Note the asymmetry: the web only logs a play after thirty seconds, so it
contributes listens and never skips. The negative signal comes from the app,
and reaches here through the account's combined event log. The app mirrors all
of this in `lib/services/taste_profile.dart` and `PlayerController.pickRadio`.

There is no collaborative filtering and there cannot be — Mehfil has no
cross-user listening data — so this is content-based ranking over one
listener's own history.

## 7. Security

- **CSP** with an allowlist in `next.config.js`, `frame-ancestors 'none'`, HSTS,
  Permissions-Policy. New image or frame hosts must be added there or they are
  silently blocked.
- **Rate limiting** at the edge (`middleware.ts`, per-IP token buckets). Every new
  `/api/*` route needs an entry sized to its upstream cost.
- **Input validation** in `lib/yt.ts` — `MAX_INPUT`, strict id patterns, a single
  exit through `asListId()`. All pasted text is hostile until parsed.
- **Response encryption** — `withEncryptedResponse` (hybrid RSA-OAEP + AES-GCM).
  API routes answer only encrypted clients; `curl` gets `ENCRYPTION_REQUIRED`.
- `RSA_PRIVATE_KEY` must never be prefixed `NEXT_PUBLIC_`.

## 8. Environment

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Canonical URL for metadata, sitemap, robots. Falls back to `VERCEL_PROJECT_PRODUCTION_URL` (deliberately **not** `VERCEL_URL`, which is per-deployment). |
| `RSA_PUBLIC_KEY` / `RSA_PRIVATE_KEY` | Response encryption. |
| `RESPONSE_ENCRYPTION_STRICT` | Refuse unencrypted clients outright. |
| `NEXT_PUBLIC_FIREBASE_*` | Analytics, accounts — and the push worker. Everything works without them. |
| `FIREBASE_SERVICE_ACCOUNT` | Service-account JSON (raw or base64) for sending broadcast notifications and reading `admin/{uid}` server-side. **Server only** — never `NEXT_PUBLIC_`. Absent → notifications are off. |
| `NEXT_PUBLIC_FIREBASE_VAPID_KEY` | Web Push certificate key pair from Firebase → Cloud Messaging. Absent → browsers cannot subscribe. |
| `NEXT_PUBLIC_TASTE_WIZARD` | `off` suppresses the unprompted first-run taste wizard (launch days — see `lib/firstRun.ts`). Does not mark it seen, so flipping it back asks normally. Settings → "Personalize my home" is unaffected. |

Full setup instructions live in [README.md](README.md).

## 9. Testing and deployment

- `npm test` — node's built-in runner over `lib/**/*.test.mts`. Covers the
  parsers (`lib/import.test.mts` pins every imported service's shape), the rate
  limiter, the greeting and the playlist reader. **Anything
  that parses hostile or third-party input belongs here**, and must be importable
  without browser globals (that is why `lib/ytlistParse.ts` is split from
  `lib/ytlist.ts`).
- `npx tsc --noEmit` and `npm run build` must both be clean.
- Auto-deploy of `main` is **off** (`vercel.json` `git.deploymentEnabled.main:false`);
  deploys are triggered manually. There is nothing to migrate and no state to
  keep — a bad deploy is fixed by shipping a good one.
- Each build stamps a deploy tag — `NEXT_PUBLIC_DEPLOY_TAG`, shape
  `prod-YYYY-MM-DD-HHMM` in IST — computed in `next.config.js` at build time (so
  on Vercel it's the deploy moment). It shows at the foot of the About section
  and is logged once to the console, so "when did the live site last ship?" is a
  glance. No env var to set; it's derived.
- The build also bakes `NEXT_PUBLIC_DEPLOY_SHA` from Vercel's
  `VERCEL_GIT_COMMIT_SHA`, and the two go out together as
  `<meta name="mehfil-deploy" content="prod-… <sha>">`. Empty on a local build,
  which is correct — a local build is not a deploy.
- **A production deploy tags itself.** `.github/workflows/tag-deploy.yml` runs
  `npm run tag-deploy` on Vercel's `deployment_status`, and again on a
  three-hourly schedule as a safety net (the script is idempotent, which is what
  makes the timer harmless). Needs the repo's Actions **workflow permissions**
  set to read *and write*, or the tag push is refused.
- `npm run tag-deploy` is also the manual path, and puts a matching git tag on
  the commit that is live. It reads the stamp and SHA off the live page
  rather than tagging `HEAD`, because auto-deploy is off: the deployed commit is
  whichever one was picked in the dashboard, and by the time anyone tags it,
  `HEAD` may have moved. Tagging `HEAD` would land on the wrong commit and look
  correct, which is the worst way for this to fail. Safe to run twice.
- Bump `VERSION` in `public/sw.js` whenever its logic changes, or returning
  visitors keep the old worker.
- **The dialogs are not in the first load.** `components/panels.ts` is the one
  place that `next/dynamic`s the sixteen closed panels (Queue, Library, Recap,
  Insights, ShareSheet, JamSheet, …); `app/page.tsx` imports them from there and
  nowhere else. They were 108KB of eager JavaScript and 9 `role="dialog"`
  subtrees in the served HTML, all of it parsed before a note could play. Add a
  new panel to that file, not to `page.tsx`'s static imports.
  **Do not move `About`, `Faq`, `FaqSchema` or `Footer` there** — crawlers read
  them, and FAQPage markup is only valid where its answers are actually in the
  HTML. `Crossfade`, `Toasts` and `MiniPlayer` stay eager too: playback path.
- `warmPanels()` fetches those chunks during `requestIdleCallback`, so the first
  press of Queue does not start a download — except on a slow connection or
  Save-Data, where it deliberately does nothing and each panel is fetched when
  actually opened. Splitting without the warm-up would just move the wait.
- Lite mode (`lib/device.ts`) treats a reported `deviceMemory` of 2 or less as
  decisive on its own. `hardwareConcurrency` counts cores, not power — budget
  Android chips report 8 — so the old both-signals rule called a 2GB phone
  capable and handed it the full 3D backdrop. A reading of 4 still needs the
  core count to agree, because that is what a 6GB phone reports.
- The Devanagari face is `preload: false` in `app/layout.tsx`: 62KB, more than
  Inter and Instrument Serif together, for the six glyphs of महफ़िल. It still
  loads, just off the critical path, and `display: swap` means the wordmark
  paints immediately in the platform's own Devanagari font first.
- `/terms` is a content page like any other: registered in `lib/pages.ts`, which
  is what puts it in the sitemap, the footer and the cross-links — there is no
  second list to update. It is written the same way as `/privacy`: plain
  language, no borrowed boilerplate, and no promise a free one-person project
  cannot keep. Mehfil hosts no music and says so there; if that ever stops being
  true, or it starts charging, change the page in the same commit.
- **The desktop app is the manifest, and the manifest is not the website.** A
  browser tab never reads `app/manifest.ts`; every field there is what the OS
  shows once Mehfil is INSTALLED. `name` is one word because that is a label
  under an icon, not a headline — the tagline lives in `description`, which is
  what the install dialog reads. `id` is set so a future `start_url` change does
  not install a second copy beside the first; `launch_handler: focus-existing`
  keeps it to one window; `handle_links` opens Mehfil's links in Mehfil.
  `components/DesktopTitle.tsx` names that window after the playing song, gated
  on `isStandalone()` so the served page title — the one search reads — never
  changes. The interaction polish (no selecting controls, no dragging artwork
  out, no rubber-banding) is inside the existing
  `@media (display-mode: standalone) and (min-width: 1024px)` block in
  `app/globals.css`. Anything added for the desktop app belongs behind one of
  those three gates, or it is a change to the website.
- The Android CTA lives in `components/AppCta.tsx`, not in `GetAppPrompt`.
  GetAppPrompt's Android branch only appeared when Chrome fired
  `beforeinstallprompt` — which it does at its own discretion, and not at all
  once the PWA is installed — so the offer was invisible to most Android
  visitors. GetAppPrompt still swallows that event (killing Chrome's own
  mini-infobar, which would offer to install the *website*) and still owns the
  iOS Add-to-Home-Screen nudge. The bar is `sm:hidden`, hides once a queue
  exists (the MiniPlayer owns the bottom then), and sits at `z-30` so it stays
  UNDER the sheets rather than floating over an open dialog. Its "not now" is
  **sessionStorage**, so the offer comes back on the next visit — it used to be
  a permanent localStorage key shared with GetAppPrompt, which silenced it for
  good on phones that never did install anything. GetAppPrompt keeps that
  permanent key for its own iOS/desktop bars.
- **What the bar offers depends on what is installed** — `lib/appRelease.ts`.
  A page cannot see what is on a phone (`getInstalledRelatedApps` needs Digital
  Asset Links, which this domain's redirect breaks, and never reports a version
  anyway), so the app answers for itself: every signed-in device already writes
  `platform`/`version`/`build` to `users/{uid}/devices/{deviceId}` for combined
  Insights, and that is what gets read. No Android slot (or signed out) → offer
  the app; a slot behind the published build → offer the **update**; up to date
  → show nothing, instead of selling the app to people already running it.
  Judged against the FURTHEST-AHEAD Android slot, and slots idle for 60 days
  are ignored (uninstalled, or abandoned — either way, offer it again). The
  published build comes from `/api/app-version`, which proxies the same
  `latest.json` the app's own updater reads (GitHub sends release assets with
  no CORS header, so the browser cannot fetch it directly); cached an hour.
  The rules are unit-tested in `lib/appRelease.test.mts`; every failure path
  falls back to the plain "get the app" offer.

## Local shelves: what the area plays (region)
- `/api/region` (edge) returns country, state code and city from Vercel's IP headers, plus the `themes` for that place. No permission, no coordinates, nothing stored. The app reads the same answer, so both always agree.
- `lib/regionThemes.ts` decides the shelves, up to two: city flavour (pilgrimage towns → devotional, Amritsar → gurbani, ~90 cities worldwide), then the Indian state, else the country (~120 countries), else the world-region neighbourhood. Every country has something.
- WHY ARTISTS, NOT GENRE WORDS: the catalogue search answers "reggaeton", "k-pop", "fado" with songs whose TITLES contain the word, but answers an artist's name with their songs. `lib/regionData.ts` holds only artists that returned their own songs when checked (≥2 of the first 8 results credit them). Add a place by checking its artists the same way before adding them.
- Language chart shelves (state → Tamil/Punjabi/…) are `lib/region.ts` `localLanguages`.
- Admin: new creatives are added at the TOP of a format (latest first); each list has a "Reverse the order" button.

## Notifications: who gets a message
- Every browser and phone joins topics that describe it: `all`, `p_app`/`p_web`, `u_member`/`u_guest`, and the place topics (`c_IN`, `s_IN_PB`, `y_IN_amritsar`). `/api/push/register` subscribes a browser from the request's own headers and drops what is no longer true (a traveller, a sign-out); the app does the same itself, using the topic names `/api/region` returns. `lib/broadcast.ts` is the one place that turns an admin's audience into an FCM target (a topic, or up to three ANDed); anything it cannot validate is refused, never widened.
- Installs older than this feature are only on `all`: they get "everyone" messages and miss targeted ones.
- Publishing a reel: the admin's save compares the saved list to the loaded one (`lib/reelNotice.ts`) and, if the "tell everyone" box is ticked (default), sends one notification whose tap opens `/spotlight` (the Spotlight tab in the app).
- No limit on creatives or reels. The ceiling is Firestore's 1 MiB per document; `firestore.rules` no longer caps the list, and must be PUBLISHED to take effect.
- Admin pages start the session check themselves (`watchAuth`); without it they wait on "Checking…" forever.
