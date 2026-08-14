# महफ़िल · Mehfil

A listening room for **your** playlists. Paste a link from YouTube, YouTube Music or
Spotify and it plays start to finish in a calm, single screen — no feed, no thumbnail
grid, no next-video roulette.

```
┌──────────────────────────────────────────────────────┐
│  10:28 pm                    [Lyrics][Library][Queue]│
│  THURSDAY, 14 AUGUST · IST                           │
│                                                      │
│                    ┌──────────┐                      │
│                    │ artwork  │  ← Watch video       │
│                    └──────────┘                      │
│              Despacito ft. Daddy Yankee              │
│                     LUIS FONSI                       │
│                                                      │
│        0:41 ──────●──────────────────── 4:41         │
│              ⇄   ⏮   ( ▶ )   ⏭   ⟲                  │
│      🔊 ──────  [1x Speed]  [Lyrics]                 │
│      Most Viewed · 1/200   ⇄  ♡  ↗  Spotify          │
└──────────────────────────────────────────────────────┘
```

---

## How it plays without ripping streams

The players people ask about all do the same thing, and the `videoplayback` request
they make gives it away: `c=WEB_EMBEDDED_PLAYER`, with an `origin` of
`youtube-nocookie.com`. That is not stream extraction — it is **YouTube's own embedded
player**, hidden behind a custom UI.

Mehfil does exactly that, and nothing more:

- one off-screen **privacy-enhanced (`youtube-nocookie`) embed** does all playback
- the **IFrame Player API** is also the data source — `getPlaylist()` returns every
  video id in a loaded playlist, `getVideoData()` the current title and channel
- so there is **no API key, no quota, no signature/`n`-param cracking, nothing
  downloaded, re-hosted or proxied**

Worth knowing up front:

| | |
|---|---|
| Ads | Embedded playback of music is usually uninterrupted, but YouTube may still serve an ad. Nothing here blocks or strips ads — that is YouTube's call, not ours. |
| Playlist size | The embed hands over at most **200 tracks** per list; a Spotify import reads up to 100. The UI says so when a list is clipped. |
| Speed | The embedded player only honours the rates in `getAvailablePlaybackRates()` — **0.25x to 2x**. A higher rate cannot be forced from outside the iframe, because the media element is cross-origin. The custom speed field accepts any value, then snaps to the nearest rate the player will really honour and tells you it did. |
| What cannot play | Mixes/radio (`RD…`, `RDAMPL…`), Watch Later, Liked Videos, private lists, and any video whose owner disabled embedding. All are caught and explained instead of failing silently. |

## What you can paste

| Source | Examples |
|---|---|
| YouTube | `youtube.com/playlist?list=…`, `watch?v=…&list=…`, `youtu.be/…`, a bare id |
| YouTube Music | `music.youtube.com/playlist?list=VL…` (the `VL` prefix is stripped), `OLAK5uy_…` album playlists |
| Spotify | `open.spotify.com/playlist|album|track/…`, `spotify:playlist:…` |

**Spotify works by importing, not streaming.** Spotify audio is DRM-protected and only
their own SDK can decode it, so nothing is ever played from Spotify. What is imported is
the song *list* — titles, artists, durations, read from the `__NEXT_DATA__` payload
their public embed page already serves (no account, no key). Each song is then matched
to its YouTube video and played through the same embed as everything else. Search is
restricted to videos and candidates are scored, so a lyric video, live cut, cover,
remix or reaction loses to the real thing. Anything unmatched is marked and skipped.

---

## Features

- **Listen or watch.** Theater mode (`V`) shows the same embed full-size on a 16:9
  stage with our own chrome. The iframe is never re-parented, so switching does not
  reload the track.
- **Speed and quality.** Every rate the player reports plus a validated custom field;
  quality read from `getAvailableQualityLevels()` per video, plus Auto. Audio and video
  are one element, so they stay in sync at any rate.
- **Synced lyrics.** From [LRCLIB](https://lrclib.net) — free, open, no key. Lines
  follow playback and each one seeks when tapped. Falls back to unsynced text.
- **Queue, library, shareable rooms.** `/?list=PL…`, `/?v=…` or `/?sp=playlist/…`
  reopens the exact room. Saved playlists live in `localStorage`.
- **A 3D room.** The backdrop is a real perspective scene — a receding grid floor, two
  colour washes at different depths, and the current artwork nearest the camera — with
  parallax driven by one CSS variable on scroll.

---

## Stack

Next.js 14 (App Router) · TypeScript · Tailwind · Zustand · Firebase (optional) ·
deploys to Vercel as-is.

```
app/
  layout.tsx                fonts, metadata, PWA manifest
  page.tsx                  the single screen
  manifest.ts               installable PWA
  api/meta/route.ts         track + playlist titles via public oEmbed (no key)
  api/lyrics/route.ts       LRCLIB proxy, cached
  api/spotify/route.ts      Spotify playlist/album/track → song list (no key)
  api/resolve/route.ts      "artist — title" → best YouTube video id
  api/enc/public-key/route  RSA public key for response encryption
components/
  PlayerHost.tsx            mount point, ticks, recovery, media session, keyboard
  Theater.tsx               theater header + controls (grid rows, never overlapping)
  Transport.tsx             controls shared by both surfaces
  Settings.tsx              speed + quality
  Lyrics.tsx  Queue.tsx  LibrarySheet.tsx  Sheet.tsx
  Backdrop.tsx  Hero.tsx  NowPlaying.tsx  About.tsx  TopBar.tsx  icons.tsx
lib/
  yt.ts                     IFrame API loader + link parsers
  actions.ts                the engine: player lifecycle, sync, load, commands
  spotify.ts  resolve.ts    Spotify import + YouTube matching (server)
  resolveClient.ts          client half of matching, deduped and memoised
  meta.ts  lyrics.ts        batched title + lyric fetching
  responseEncryption.ts     server: withEncryptedResponse
  responseCipher.ts         client: X-Enc-Key + transparent decrypt (apiFetch)
  serverCrypto.ts           RSA key pair (env, or a dev fallback)
  firebase.ts  device.ts  format.ts
  parse.test.mts            parser self-checks (`npm test`)
store/player.ts             all playback state; prefs persisted to localStorage
```

### Two queue modes

`'yt'` — a real YouTube playlist, where the embed advances itself.
`'virtual'` — a Spotify import, where advancing, shuffling, repeating and
end-of-track are ours to handle, one `loadVideoById` at a time. Matching happens on
demand: the current track resolves now, the next three warm in the background.

---

## Run it

```bash
npm install
npm run dev            # http://localhost:3000
npm test               # parser self-checks
npm run build          # production build
```

No environment variables are required.

## Deploy

**Vercel** (recommended — the API routes need a Node runtime): push, then Import
Project. Framework preset **Next.js**, build `npm run build`. Render / Railway / Fly
work too (`npm run build`, `npm start`).

> A static export will not work — `/api/*` are server routes. Without them there are no
> queue titles, lyrics or Spotify import.

---

## API response encryption

Confidential routes never answer in plaintext. Same hybrid scheme as the backend and
nirmaanai (`withEncryptedResponse`):

```
browser: random 32-byte AES-256 session key per tab
      → RSA-OAEP(SHA-256) wrapped with the server public key
      → sent as X-Enc-Key
server : unwraps it, returns { encrypted: true, payload }
         payload = base64( iv(12) ‖ AES-256-GCM ciphertext ‖ tag(16) )
```

Wrapped: `meta`, `lyrics`, `spotify`, `resolve`. To protect a new route, wrap its
handler — the client is transparent (`apiFetch` attaches the header and unwraps the
envelope).

**Strict enforcement is on by default** and only *arms* when a stable pair is
configured, because a key wrapped on one serverless instance cannot be unwrapped on
another:

```bash
openssl genrsa -out private.pem 2048
openssl rsa -in private.pem -pubout -out public.pem
# → RSA_PRIVATE_KEY / RSA_PUBLIC_KEY   (RESPONSE_ENCRYPTION_STRICT=false to disable)
```

Armed, a raw `curl` gets `400 ENCRYPTION_REQUIRED`. Like the other repos, this is wire
confidentiality against curl/Network-tab scraping and passive interception — the
browser still renders the plaintext, so it is not a secret *from* the end user.

---

## Firebase (optional, off by default)

Copy `.env.example` → `.env.local`. Everything degrades to a no-op without it, and the
SDK is dynamically imported after first paint so it never sits in the initial bundle.

**Analytics** — `app_open` (with `lite`/`slow_network`/`cores`), `playlist_load`,
`spotify_import`, `playlist_save`, `play`, `pause`, `skip_next`, `skip_prev`,
`select_track`, `toggle_shuffle`, `toggle_repeat`, `toggle_video_mode`, `set_rate`,
`set_quality`, `player_error`, `playback_recovered`, `playback_skipped_after_stall`.

**Performance Monitoring** — automatic page/network traces plus a custom `meta_fetch`.

**Curated stations (Firestore)** — a `stations` collection every client picks up on next
load, no deploy:

```js
// stations/{anyId}
{ list: "PLxxxxxxxxxxxxxxxx", title: "Late night Hindi", subtitle: "40 songs", order: 1 }
```

```
match /stations/{id} { allow read: if true; allow write: if false; }
```

---

## Slow networks, cheap phones, background playback

- **Nothing loads until you press play.** The embed is built on first load, not at boot.
- **Audio-only is pinned to the lowest rendition** — and pinned *once per video*, only
  on a slow connection. Re-asserting it on every play event makes the player re-request
  the stream, which stalls the track a few seconds in.
- **Lite mode** (`saveData`, `2g`/`3g`, ≤4 cores, ≤4GB RAM, or reduce-motion): backdrop
  blur off, 3D scene off, smaller thumbnails.
- **Stall recovery.** Play *intent* is tracked separately from what the player is doing;
  if the stream drops, it resumes — and if it came back rewound, it seeks to where you
  actually were instead of restarting. Buffering is shown, and after 2.5s it says the
  connection is slow rather than sitting silent.
- **Idle correctness.** The clock schedules onto the next minute boundary and re-reads
  on return; player state is re-derived from the player each tick, so a tab left open
  for hours is correct without a refresh.
- **Background / lockscreen** — full Media Session: metadata, artwork, play/pause/next/
  previous/seek from the lockscreen, notification shade and headset buttons. Install as
  a PWA for the steadiest background playback. *iOS Safari suspends non-native audio
  when the screen locks; no web player can work around that.*
- Touch targets are ≥44px on coarse pointers, and the layout never scrolls sideways.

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
| `V` | watch the video |
| `Q` `B` | queue / library |
| `/` | focus the paste field |
| `Esc` | close panels, then theater |

Previous restarts the current track when you are more than 4s in, like every real
player — press it twice to actually go back.

---

## License

MIT © Saiyam Verma
