<h1 align="center">महफ़िल · Mehfil</h1>

<p align="center">
  <b>Paste a playlist link and it plays.</b><br>
  YouTube, Spotify, Apple Music, JioSaavn, Gaana or Deezer — first song to last, on one
  quiet screen. No feed, no suggestions, nothing asking to be clicked.
</p>

<p align="center">
  <a href="https://mehfilmusic.vercel.app"><b>▶&nbsp; Open Mehfil</b></a>
  &nbsp;·&nbsp;
  <a href="https://mehfilmusic.vercel.app/download">Get the Android app</a>
  &nbsp;·&nbsp;
  <a href="https://mehfilmusic.vercel.app/how-it-works">How it works</a>
  &nbsp;·&nbsp;
  <a href="https://mehfilmusic.vercel.app/privacy">Privacy</a>
</p>

<p align="center">
  <i>No account. Nothing to pay. Nothing to install.</i>
</p>

<!--
  THIS IMAGE DECIDES WHETHER ANYONE READS ON, so it is worth replacing with a
  screen recording: paste a Spotify link on your phone, let the song start, ~8
  seconds, no narration. Save it as docs/demo.gif (keep it under about 10MB or
  GitHub will not autoplay it) and change the src below to docs/demo.gif. The
  still is a real capture of the live site, not a mockup — regenerate it by
  screenshotting https://mehfilmusic.vercel.app at 1280x800 after skipping the
  first-run wizard.
-->
<p align="center">
  <img src="docs/screenshot.png" width="820"
       alt="Mehfil's home screen: the महफ़िल mark, a greeting, and one box to paste a playlist link into.">
</p>

<p align="center">
  <img src="docs/screenshot-phone.png" width="260"
       alt="The same screen on a phone, with the artists row below the paste box.">
</p>

## What it does

- **Any playlist, start to finish.** Paste a link from YouTube or YouTube Music, or a
  playlist, album or single song from Spotify, Apple Music, JioSaavn, Gaana or Deezer.
- **One screen.** No recommendations, no home feed, no next-video roulette. The list you
  pasted is the list that plays.
- **Words as they are sung.** Synced lyrics where they exist, tap any line to jump there.
- **Play together.** Start a jam, read out the code, and every phone that joins hears the
  same song at the same second.
- **Made for a weak signal.** Effects switch off and artwork gets lighter when the
  connection drops, and a stopped song carries on from where it was.
- **On Android**, downloads a whole playlist for offline, and survives a locked screen —
  two things a browser is not allowed to do.

No ads of its own, no trackers following you around, nothing sold — and a
[privacy page](https://mehfilmusic.vercel.app/privacy) that says what leaves your device,
including the parts that are not flattering.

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
| Playlist size | **1,000 songs**, or **5,000** signed in (`lib/limits.ts`). The embed itself stops at 200 whatever the playlist holds, so the playlist page is read directly and its continuations followed — real work for our server, hence a ceiling rather than none at all. An import is however long the service publishes in one go. The UI says so when a list is clipped, rather than quietly dropping the rest. |
| Speed | The embedded player only honours the rates in `getAvailablePlaybackRates()` — **0.25x to 2x**. A higher rate cannot be forced from outside the iframe, because the media element is cross-origin. The custom speed field accepts any value, then snaps to the nearest rate the player will really honour and tells you it did. |
| What cannot play | Watch Later, Liked Videos, private lists, and any video whose owner disabled embedding. All are caught and explained instead of failing silently. Mixes (`RD…`) DO play — the embed refuses them, so their contents are read and played as a queue of our own. |

## What you can paste

| Source | Examples |
|---|---|
| YouTube | `youtube.com/playlist?list=…`, `watch?v=…&list=…`, `youtu.be/…`, a bare id, `RD…` mixes |
| YouTube Music | `music.youtube.com/playlist?list=VL…` (the `VL` prefix is stripped), `OLAK5uy_…` album playlists |
| Spotify | `open.spotify.com/playlist|album|track/…`, `spotify:playlist:…` |
| Apple Music | `music.apple.com/…/playlist/…`, `/album/…`, a single song |
| JioSaavn | `jiosaavn.com/featured/…`, `/album/…`, `/song/…` |
| Gaana | `gaana.com/playlist/…`, `/album/…`, `/song/…` |
| Deezer | `deezer.com/…/playlist/…`, `/album/…`, `/track/…` |

**Everything except YouTube works by importing, not streaming.** Each of those services
only lets its own app play its audio — Spotify's is DRM-protected and only their SDK can
decode it — so nothing is ever played from any of them. What is imported is the song
*list*: titles, artists and durations, read from what their own public embed pages
already serve (no account, no key; for Spotify that is the `__NEXT_DATA__` payload). Each song is then matched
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
middleware.ts               per-IP rate limit, at the edge, in front of /api/*
next.config.js              CSP + security headers
public/sw.js                offline app shell (no Workbox, no build step)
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
  Footer.tsx                contact + social links
lib/
  yt.ts                     IFrame API loader, link parsers, bad-link diagnosis
  singleflight.ts           collapses concurrent upstream calls into one
  ratelimit.ts              token buckets for the middleware
  actions.ts                the engine: player lifecycle, sync, load, commands
  spotify.ts  resolve.ts    Spotify import + YouTube matching (server)
  resolveClient.ts          client half of matching, deduped and memoised
  meta.ts  lyrics.ts        batched title + lyric fetching
  responseEncryption.ts     server: withEncryptedResponse
  responseCipher.ts         client: X-Enc-Key + transparent decrypt (apiFetch)
  serverCrypto.ts           RSA key pair (env, or a dev fallback)
  firebase.ts  device.ts  format.ts
  parse.test.mts            parser + hostile-input checks (`npm test`)
  concurrency.test.mts      singleflight + rate-limit checks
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
npm test               # parsers, hostile input, singleflight, rate limits
npm run build          # production build
```

## Deploy

**Vercel** (recommended — the API routes need a Node runtime): push, then Import
Project. Framework preset **Next.js**, build `npm run build`. Render / Railway / Fly
work too (`npm run build`, `npm start`).

> A static export will not work — `/api/*` are server routes. Without them there are no
> queue titles, lyrics or Spotify import.

---

## Environment variables

**Every one of them is optional.** With no `.env` at all the app builds, deploys and
plays every playlist perfectly. Nothing here unlocks a feature you can hear — they
switch on analytics and arm the API-response encryption.

There is **no YouTube API key and no Spotify client id/secret anywhere in this
project**, and none is needed: playback uses YouTube's embedded player (no key, no
quota) and the Spotify importer reads the public embed page.

Locally, put them in `.env.local`. On Vercel: **Settings → Environment Variables**,
tick Production + Preview + Development, then **redeploy** — they are read at build
time, so an existing deployment will not pick them up on its own.

### Firebase — analytics and performance monitoring

| Variable | Value comes from |
|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY` | `firebaseConfig.apiKey` |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | `firebaseConfig.authDomain` — `<project>.firebaseapp.com` |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | `firebaseConfig.projectId` |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | `firebaseConfig.storageBucket` |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | `firebaseConfig.messagingSenderId` |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | `firebaseConfig.appId` |
| `NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID` | `firebaseConfig.measurementId` (`G-XXXXXXX`) — **Analytics only** |

**How to get that `firebaseConfig` object**, start to finish:

1. <https://console.firebase.google.com> → **Add project** (or open an existing one).
2. Inside the project, click the **`</>` (Web)** icon to register a web app.
3. Firebase prints a `const firebaseConfig = { … }` snippet. Each field above is one
   line of it, copied across verbatim.
4. To find it again later: **⚙ Project settings → General → Your apps → SDK setup and
   configuration → Config**.
5. `measurementId` only appears once Analytics is switched on:
   **⚙ Project settings → Integrations → Google Analytics → Enable**. Without it,
   Performance Monitoring still works and Analytics simply stays off.

> These are **not secrets.** Firebase web config ships in the browser bundle of every
> Firebase app on the internet — that is how the SDK is designed. Access is controlled
> by Security Rules, not by hiding these strings. That is also why they are
> `NEXT_PUBLIC_`.

### API response encryption

| Variable | Value comes from |
|---|---|
| `RSA_PRIVATE_KEY` | you generate it (below) — **a real secret** |
| `RSA_PUBLIC_KEY` | you generate it (below) — public by definition |
| `RESPONSE_ENCRYPTION_STRICT` | optional; the string `false` disables the gate |

You generate these yourself; they do not come from any service:

```bash
openssl genrsa -out private.pem 2048
openssl rsa -in private.pem -pubout -out public.pem
cat private.pem   # → RSA_PRIVATE_KEY
cat public.pem    # → RSA_PUBLIC_KEY
```

Paste the whole PEM, `-----BEGIN`/`-----END` lines included. Vercel accepts real
newlines in the value box; literal `\n` escapes are understood too.

**Without them** the app mints a throwaway pair per serverless instance. Encryption
still happens, but strict enforcement stays *disarmed* and the routes fail open to
plaintext — a key wrapped on instance A cannot be unwrapped on instance B, and locking
the app out of its own playlist titles would be worse than the exposure. Set a stable
pair to actually arm the gate.

Never prefix `RSA_PRIVATE_KEY` with `NEXT_PUBLIC_` — that would ship your private key
to every browser.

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

## Security

No accounts, no database, no user data — so the threat model is not "steal a session".
It is: don't let the page be framed as clickjacking bait, don't leak the playlist links
people paste (they say what someone listens to), and constrain where a script could
send data if a dependency were ever compromised.

**Headers** (`next.config.js`): a CSP allowlisting exactly what playback needs,
`frame-ancestors 'none'` + `X-Frame-Options: DENY`, `nosniff`,
`strict-origin-when-cross-origin` (so other sites get the origin, never the path),
a `Permissions-Policy` denying camera/mic/geolocation/payment/USB, and two-year HSTS.

> `script-src` keeps `'unsafe-inline'`, which is a real weakening rather than an
> oversight: the App Router inlines its hydration payload, so a strict policy needs a
> per-request nonce from middleware on *every* HTML request. With no auth behind it,
> that latency is not worth buying. Worth revisiting the day this app grows a login.

**The paste field is the only untrusted input**, and what leaves the parsers goes into
an iframe parameter, the address bar and `localStorage`. So:

- every id exits through **one validator** — a lesson from a real bug, where `?list=`
  was charset-checked only on the bare-id path. `new URL()` follows the spec and
  silently *strips* tabs and newlines, so a CRLF payload arrived looking like one
  innocent token and was returned verbatim as a "playlist id"
- the URL branch **requires a YouTube host**. The path-tail fallback used to read the
  last segment of *any* URL, so a Spotify artist link was accepted as a YouTube
  playlist and the app sat loading a list that could not exist
- host checks are anchored, not substring — `hostname.includes('youtu.be')` also
  matched `youtu.be.evil.com`
- input is capped at 2048 chars at the field *and* in the parsers; `/api/resolve` caps
  each query at 200 before it reaches an upstream URL; maps keyed by raw user text use
  a null prototype
- there is no `dangerouslySetInnerHTML`, `innerHTML` or `eval` anywhere in the app

**A rejected link says which mistake was made** — plain text, a Spotify link that isn't
a playlist, a YouTube channel rather than a playlist, an unsupported service, a host
with nothing playable on it. "That doesn't look like a link" for a Spotify URL is what
makes people think an app is broken.

All of the above is covered by regression tests in `lib/parse.test.mts` (script tags,
`javascript:`/`data:`/`file:` URLs, SSRF targets including `169.254.169.254`, CRLF
injection, a 200k-char paste).

## Background playback on phones (optional, off by default)

The YouTube embed will not play music with a phone's screen off — that is Premium,
enforced in their player. To get true background playback, run a self-hosted
[cobalt](https://github.com/imputnet/cobalt) instance and point Mehfil at it; imports
and mixes then play as real audio the phone keeps running in the background. This is a
deliberate Terms-of-Service trade-off you take on your own infrastructure — the app
extracts nothing itself and stays on the embed when unconfigured. Step-by-step guide:
**[docs/background-audio-setup.md](docs/background-audio-setup.md)**.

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

**Feedback, and making yourself the admin** — the section above the footer writes to a
`feedback` collection. Anyone can send one; only an admin can read them back, and the
inbox appears in the same place the form is.

1. Deploy the rules: paste `firestore.rules` into the Firebase console (Firestore →
   Rules), or `firebase deploy --only firestore:rules`. **The app assumes these exist** —
   a client assuming rules that do not exist is the shape of a data leak.
2. Sign in to Mehfil once, so the account exists.
3. In the console, create a document at `admin/{your uid}` — the contents do not matter,
   its existence is the permission. Reload, and the inbox is there.

**Errors (the website's crash log)** — every uncaught page error, unhandled promise
rejection and error-boundary catch is written to an `errors` collection (same rules
posture as feedback: anyone may write one bounded report, only an admin reads them),
with the build stamp, browser and the playback flight recorder's tail. It shows as an
"Errors" panel under the inbox for the admin, and fires an Analytics `exception` event.
Needs the same rules deploy as step 1. Free: Firestore's own quota.

Nothing about who is an admin lives in this repository, so adding or removing one takes
effect immediately and without a deploy.

---

## Opening links in the Android app

`public/.well-known/assetlinks.json` is what makes a shared `mehfilmusic.vercel.app`
link open in the app instead of the browser for anyone who has it installed.

Android fetches that file over HTTPS the first time the app is installed and
verifies it against the app's own signing certificate. The app side is already
done — an `autoVerify` intent filter for this host, and `DeepLinkService` hands
whatever arrives to the same parser the paste box uses.

It lists **two** SHA-256 fingerprints, because a different signing key is a
different app to Android: the debug key (`flutter run` on a dev machine) and the
upload key CI signs releases with. Get one with:

```bash
keytool -list -v -keystore <keystore> -alias <alias> | grep SHA256
```

**Rotate a signing key and app links stop working silently** — no error, links
just open in the browser again. Add the new fingerprint here at the same time.
Check what Google sees with:

```
https://digitalassetlinks.googleapis.com/v1/statements:list\
  ?source.web.site=https://mehfilmusic.vercel.app\
  &relation=delegate_permission/common.handle_all_urls
```

## Under load

The thing that makes this scale is that **the expensive part is not ours**. Playback,
bandwidth and CDN are YouTube's; the browser talks to them directly. The server does
four small read-only lookups and holds no session, no database and no user data — so
scaling out is just running more stateless instances.

What that leaves is the risk of being a bad neighbour, because every upstream belongs
to someone else — YouTube's oEmbed and search, LRCLIB's volunteer hosting, Spotify's
embed page. Three defences, all in front of them:

- **Request coalescing** (`lib/singleflight.ts`). A cold entry that many people want at
  once — a song trending somewhere, a playlist doing the rounds in a group chat —
  arrives as N simultaneous cache misses. The first caller does the work and everyone
  who asks while it is in flight awaits the same promise, so 50,000 concurrent
  listeners on one song is *one* oEmbed call. The map holds promises, never results,
  and releases a key on rejection too, so a blip is retried rather than memoised.
- **Per-IP rate limits** (`middleware.ts`). Token buckets that refill continuously, so
  a burst is absorbed but a sustained flood is not, and there is no cliff at the top of
  each minute where every client retries at once. Enforced in middleware, so a flood is
  refused at the edge before a Node lambda is invoked. Limits are per route family
  because an oEmbed lookup is a few KB and a YouTube search page is ~1MB.
- **Caching at every layer**: an in-process `Map`, Next's `fetch` cache, and long
  `s-maxage` / `stale-while-revalidate` on the CDN.

Two honest ceilings:

| | |
|---|---|
| Both the singleflight map and the rate-limit buckets are **per instance**. Coalescing per instance is most of the win, and the limiter's job is protecting upstreams — but with N instances the effective limit is N × capacity, so it is not a control against a determined attacker. Redis (`@upstash/ratelimit` is a drop-in) is the upgrade. |
| An **encrypted response cannot be CDN-cached** — it is keyed to one tab's session key, so a shared copy is undecryptable for the next reader. Those routes are `private, no-store` and every call reaches an instance. The expensive half, the upstream fetch, is still coalesced and cached. |

## Slow networks, cheap phones, background playback

- **Nothing loads until you press play.** The embed is built on first load, not at boot.
- **Audio-only is pinned to the lowest rendition** — and pinned *once per video*, only
  on a slow connection. Re-asserting it on every play event makes the player re-request
  the stream, which stalls the track a few seconds in.
- **Lite mode** (`saveData`, `2g`/`3g`, ≤4 cores, ≤4GB RAM, or reduce-motion): backdrop
  blur off, 3D scene off, smaller thumbnails. Re-probed when the connection actually
  changes, not just once at boot — a listener walking off Wi-Fi onto 3G used to keep the
  fast-network behaviour, which is exactly when playback starts stalling. The visual
  degradations are deliberately one-way: reinstating blur and the 3D scene mid-song is a
  jarring reward for walking back into Wi-Fi.
- **Quality steps down by itself when the stream keeps stalling** — one rung at a time,
  at most twice per video, at least 20s apart, only on buffering (a pause is not a
  bandwidth problem), and never over a quality you picked by hand. Those limits are the
  whole design: `setPlaybackQuality` makes the player re-request the stream, so a
  degrade *costs* a rebuffer to prevent future ones. An earlier version called it on
  every play event and produced the exact bug this fixes — playback dying two seconds
  in, over and over. It never steps back up on its own, because that is how the loop
  gets rebuilt by hand.
- **What is cached, and what cannot be.** Metadata, Spotify→YouTube matches and lyrics
  persist across visits, so reopening a playlist on a bad connection renders instantly
  with no requests: a 183-track list went from 4 metadata calls to 1 (the one track
  whose lookup genuinely fails), with every title painting from cache. Resolve results
  matter most — each miss is a ~1MB YouTube search, so a re-imported Spotify playlist
  used to cost one search *per track*. Only successful lookups are stored: a null is
  usually "the request failed just now", and persisting it would make one bad afternoon
  permanent.
  > **The audio itself cannot be cached.** Playback happens inside YouTube's
  > cross-origin iframe, so the media stream is not reachable from this origin — it
  > cannot be intercepted, stored or pre-buffered. Spotify and YouTube cache audio
  > because they own the stream; this app does not, and a cache that never fills would
  > be worse than none.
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
- **Offline.** A service worker keeps the app shell, so opening Mehfil on a dead
  connection gives the real interface and your saved library (which lives in
  `localStorage` and needs no network) instead of the browser's dinosaur. Playback
  itself cannot work offline — audio streams from YouTube and nothing here downloads
  or re-hosts it — and the UI says so rather than pretending. `/api/*` is never cached:
  those bodies are encrypted to one tab, so a shared copy is garbage to anyone else.
- **Smooth scrolling on a cheap phone.** The parallax is driven by one custom property,
  written once per animation frame — and set on the *scene*, not on `:root`. A custom
  property on the root invalidates style for every node in the document, on every
  frame of every scroll; scoping it cut long tasks from 18 to 2 and the worst frame
  from 450ms to 34ms on a 4×-throttled CPU.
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
