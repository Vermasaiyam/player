# महफ़िल · Mehfil

A listening room for **your** YouTube playlists. Paste a playlist link, and it plays
start to finish in a calm, single-screen player — no feed, no thumbnail grid, no
next-video roulette.

```
┌──────────────────────────────────────────────────────┐
│  10:28 pm                        [Library]  [Queue]  │
│  THURSDAY, 13 AUGUST · IST                           │
│                                                      │
│                    ┌──────────┐                      │
│                    │ artwork  │                      │
│                    └──────────┘                      │
│              Despacito ft. Daddy Yankee              │
│                     LUIS FONSI                       │
│                                                      │
│        0:41 ──────●──────────────────── 4:41         │
│              ⇄   ⏮   ( ▶ )   ⏭   ⟲                  │
│         🔊 ────────  ·  Most Viewed · 1/200          │
└──────────────────────────────────────────────────────┘
```

---

## How it plays without ripping streams

The reference players people ask about all do the same thing under the hood, and the
`videoplayback` request they make gives it away: `c=WEB_EMBEDDED_PLAYER`, with an
`origin` of `youtube-nocookie.com`. That is not stream extraction — it is **YouTube's
own embedded player**, hidden behind a custom UI.

Mehfil does exactly that, and nothing more:

- a single off-screen **privacy-enhanced (`youtube-nocookie`) embed** does all playback
- the **IFrame Player API** is also the data source — `getPlaylist()` returns every video
  id in a loaded playlist, `getVideoData()` the current title and channel
- so there is **no API key, no quota, no signature/`n`-param cracking, nothing
  downloaded, nothing re-hosted, nothing proxied**

Consequences worth knowing up front:

| | |
|---|---|
| Ads | Embedded playback of music content is usually uninterrupted, but YouTube may still serve an ad. Nothing here blocks or strips ads — that is YouTube's call, not ours. |
| Playlist size | The embed hands over at most **200 tracks** per list. The UI says so when a list is clipped. |
| What cannot play | Mixes/radio (`RD…`), Watch Later, Liked Videos, private lists, and any video whose owner disabled embedding. All are caught and explained instead of failing silently. |

---

## Stack

Next.js 14 (App Router) · TypeScript · Tailwind · Zustand · Firebase (optional) ·
deploys to Vercel as-is.

```
app/
  layout.tsx           fonts, metadata, PWA manifest link
  page.tsx             the single screen
  manifest.ts          installable PWA
  api/meta/route.ts    track + playlist titles via public oEmbed (no key), cached
components/
  PlayerHost.tsx       mount point + progress ticks, media session, keyboard
  Backdrop.tsx         ambient washes, grain, artwork bleed
  TopBar.tsx           clock + panel toggles
  Hero.tsx             empty state
  NowPlaying.tsx       artwork, titles, seek, transport, volume
  Queue.tsx            up-next list
  LibrarySheet.tsx     saved lists, stations, shortcuts
  Sheet.tsx            bottom sheet on phones, right rail on desktop
  PlaylistInput.tsx    the one input
  icons.tsx            hand-rolled icon set
lib/
  yt.ts                IFrame API loader + link parsers
  actions.ts           the engine: player lifecycle, playlist sync, commands
  meta.ts              batched, memoised title fetching
  firebase.ts          analytics, performance, Firestore stations (all optional)
  device.ts            capability probe → lite mode
  format.ts            time, title cleanup, artist split
  parse.test.mts       parser self-checks (`npm test`)
store/
  player.ts            all playback state, prefs persisted to localStorage
```

### Why the one server route

Titles come from YouTube's public **oEmbed** endpoint. Doing that server-side means the
browser makes one cacheable request instead of 200 cross-origin ones — a real
difference on a slow connection. Responses are cached in-process, in Next's fetch
cache, and at the CDN (`s-maxage=1d, stale-while-revalidate=7d`).

---

## Run it

```bash
npm install
npm run dev            # http://localhost:3000
npm test               # parser self-checks
npm run build          # production build
```

No environment variables are required. `.env` only turns on Firebase.

## Deploy

**Vercel** (recommended — the API route needs a Node runtime):

```bash
git push                        # then "Import Project" on vercel.com
```

Framework preset **Next.js**, build `npm run build`, no env vars needed. Add the
`NEXT_PUBLIC_FIREBASE_*` values later if you want analytics.

Render / Railway / Fly work too: build `npm run build`, start `npm start`.

> A static export (`next export`) will **not** work — `/api/meta` is a server route.
> Without it, the queue falls back to whatever title the embed reports for the track
> that is currently playing.

---

## Firebase (optional, off by default)

Copy `.env.example` → `.env.local` and fill in the web app config. Everything degrades
to a no-op when the values are missing, and the SDK is **dynamically imported after
first paint**, so it never sits in the initial bundle.

**Analytics events** — `app_open` (with `lite` / `slow_network` / `cores`),
`playlist_load`, `playlist_save`, `play`, `pause`, `skip_next`, `skip_prev`,
`select_track`, `toggle_shuffle`, `toggle_repeat`, `player_error` (with the YouTube
error code).

**Performance Monitoring** — automatic page and network traces, plus a custom
`meta_fetch` trace around title resolution.

**Curated stations (Firestore)** — create a `stations` collection; every client picks up
changes on next load, no deploy:

```js
// stations/{anyId}
{ list: "PLxxxxxxxxxxxxxxxx", title: "Late night Hindi", subtitle: "40 songs", order: 1 }
```

Read-only from the client, so the rule is simply:

```
match /databases/{db}/documents {
  match /stations/{id} { allow read: if true; allow write: if false; }
}
```

---

## Slow networks, cheap phones, background playback

Not an afterthought — these drive real branches in the code.

- **Nothing loads until you press play.** The embed is created on first load, not at
  boot, so the hero screen costs one HTML document.
- **Lowest video quality, always.** We only want the audio, so every track is pinned to
  `small` (240p), or `tiny` (144p) when the connection is slow. YouTube resets this per
  track, so it is re-applied on every state change.
- **Lite mode** (`data-lite` on `<html>`) kicks in on `saveData`, `2g`/`3g`,
  `hardwareConcurrency ≤ 4`, `deviceMemory ≤ 4GB`, or `prefers-reduced-motion`: backdrop
  blur off, ambient animation off, smaller thumbnails. The "is it alive" equaliser stays.
- **Progressive titles.** The queue fills in per batch of 60 rather than waiting on the
  slowest request; a failed batch leaves placeholders instead of an empty list.
- **Offline** is announced, and playback resumes when the connection returns.
- **Background / lockscreen** — full **Media Session** integration: metadata, artwork,
  and play / pause / next / previous / seek from the lockscreen, notification shade and
  headset buttons. Install it as a PWA (`display: standalone`) for the most reliable
  screen-off playback on Android. *iOS Safari suspends non-native audio when the screen
  locks; no web player can work around that.*
- The embed is positioned off-screen rather than `display: none`, because a hidden
  iframe gets its playback suspended.

---

## Keyboard

| | |
|---|---|
| `Space` / `K` | play / pause |
| `→` `←` | seek ±5s |
| `L` `J` | seek ±10s |
| `⌘/Ctrl + →` `←` | next / previous track |
| `N` `P` | next / previous track |
| `↑` `↓` | volume ±5 |
| `0`–`9` | jump to 0%–90% |
| `Home` `End` | start / end of track |
| `S` `R` | shuffle / repeat |
| `M` | mute |
| `Q` `B` | queue / library |
| `/` | focus the paste field |
| `Esc` | close panels |

## Share a room

The address bar is the share link: `/?list=PL…` (or `/?v=…`) reopens the exact same
room, cued and ready. Playback still waits for a click — browsers require it.

---

## License

MIT © Saiyam Verma
