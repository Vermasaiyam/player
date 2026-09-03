# AlternativeTo — the listing, field by field

Screenshots are in [`launch/screens/`](launch/screens/) — plain product
captures, not the marketing slides the Product Hunt gallery uses. AlternativeTo
readers want to see the actual interface.

**Why this one is worth the half hour:** unlike a directory link, people arrive
on AlternativeTo already looking. Someone typing "free alternative to Spotify"
has intent no amount of SEO buys you. The listing also keeps sending traffic
for years, long after a launch-day spike is over.

**It is moderated.** A submission is reviewed before it appears, usually within
a few days. Low-effort entries get rejected, which is the entire reason to fill
every field properly the first time.

---

## Before you start

Sign up at <https://alternativeto.net/> — GitHub or Google sign-in is fastest,
and using the same handle (`saiyam05`) keeps you recognisable.

Then find **Add App** (in the account menu, or the "+" in the header). The
labels below are what the form asks for today; AlternativeTo moves things
around, so match by meaning rather than expecting an exact match.

---

## THE LICENCE, AND WHY THE FORM ASKS

`LICENSE` in both repos is **proprietary** — "All Rights Reserved", no
permission granted to use, copy, modify or distribute. GitHub confirms it:
`license: NOASSERTION`. Public source is not open source, and the README, both
site footers, `/privacy` and `/download` all still say MIT.

AlternativeTo's form has exactly the right option for this, so nothing is
blocked:

| Option | Meaning | Ours |
|---|---|---|
| Proprietary | Source not published | no — it is published |
| Open source | OSI-approved licence (MIT, GPL, Apache) | not while LICENSE says all rights reserved |
| **Source available** | **Published, licence not OSI-approved** | **yes — pick this** |

Until the licence changes, "Source available" is the honest answer here, and
**Open Source is the wrong tag on Product Hunt too.**

## The fields

### Name

```
Mehfil
```

### URL

```
https://mehfilmusic.vercel.app
```

### Short description / tagline

```
Paste a playlist link from YouTube, Spotify or Apple Music and it plays start to finish — no feed, no recommendations.
```

### Full description

Written for this audience specifically: what it does, how it works, and what it
does not do. No adjectives they have to take on trust.

```
Mehfil plays playlists you already have, from the first song to the last, on
one screen. Paste a link from YouTube, YouTube Music, Spotify, Apple Music,
JioSaavn, Gaana or Deezer and it starts. There are no recommendations, no home
feed, no thumbnail grid and no next-video autoplay — the list you pasted is the
list that plays.

How it works: playback is YouTube's own privacy-enhanced (youtube-nocookie)
embed, and the IFrame Player API doubles as the data source, so there is no API
key, no quota and nothing downloaded, re-hosted or proxied. Links from the
other services work by importing the song list — titles and artists, read from
the public embed page each service already serves — and matching each song to a
video. Nothing is ever played from Spotify: their audio is DRM-protected and
only their own SDK can decode it.

Features: synced lyrics that follow the song line by line, a jam mode where
several devices play the same song at the same second, shuffle and repeat, a
speed control, video mode, and a library that syncs across devices if you
choose to sign in. Playlists up to 1,000 songs, or 5,000 signed in. The Android
app adds downloads that play with no signal, and background playback that
survives a locked screen.

Privacy: no account is required, nothing is sold, and there are no third-party
trackers. Your library and playback position live in your own browser. Because
playback comes from YouTube, Google does see your IP and which video — no
player can honestly claim otherwise, and the privacy page says so plainly.

Honest limits: Mehfil does not block ads. Most songs play from a plain audio
file that carries none at all; the few that exist only as a video carry
whatever that video carries. The native app is Android-only, because iOS
requires an annual developer subscription. Free, no paid tier. The source is
public, though the licence is not OSI-approved.
```

### Supported Languages

`English` only. The interface is English — it shows Hindi couplets, but it is
not a translated UI, and claiming languages it does not have is the fastest way
to a bad first review.

### Pricing

**Free.** True either way, and true permanently — there is no paid tier waiting.

### Source code

**Source available.** See the licence section above.

### Platforms

**Online** and **Android**, nothing else. The form says it explicitly: web apps
use Online / SaaS, and only add a mobile OS if there is an app for it. There is
no iOS app.

### Company / Author

```
Saiyam Verma
```

An individual, not a company. Create it if the picker has no match.

### Application Icon

`launch/icon-512.png` — 512×512, well past their 128 minimum. It has a solid
dark ground rather than transparency, which their FAQ suggests but does not
require; the mark is designed for that ground.

### Videos (YouTube only)

Worth doing. Upload the demo recording — the one from the LinkedIn post — to
YouTube as **public** (unlisted will not embed here) and paste the URL. An
animated demo does more than five screenshots, and the form says animated
screenshots are not supported, so this is the only way to show motion.

### Note about your changes (the Meta box)

Optional, and it genuinely speeds up approval — the admin reading it can see
you are not spamming:

```
Personal project, built and maintained by me. Mehfil plays playlists you paste
from YouTube, Spotify, Apple Music, JioSaavn, Gaana or Deezer, start to finish,
with no feed or recommendations. Web app plus an Android app.

Playback is YouTube's own youtube-nocookie embed — nothing is extracted,
re-hosted or proxied, and it does not block ads. Source is public
(github.com/Vermasaiyam/player) but the licence is not OSI-approved yet, so I
have marked it Source available rather than Open source.

Closest existing entries are Musi, ViMusic and InnerTune. Happy to correct
anything that is wrong or add whatever else you need.
```

### Repository

```
https://github.com/Vermasaiyam/player
```

The Android app, if it asks for a second: `https://github.com/Vermasaiyam/mehfil-app`

### Categories / tags

```
music, music-player, playlist, youtube, spotify, lyrics, audio-player,
distraction-free
```

The field autocompletes against tags that already exist — take the closest
match it offers rather than inventing one. **Not `open-source`**: see the
licence section.

### Screenshots — upload in this order

| File | What it shows |
|---|---|
| `launch/screens/playing.png` | The player: artwork, title, transport, speed and lyrics buttons |
| `launch/screens/lyrics.png` | Synced lyrics following the song |
| `launch/screens/queue.png` | The whole playlist in order |
| `launch/screens/home.png` | The paste box, which is the entire interaction |
| `launch/screens/phone.png` | The same thing on a phone |

The player goes first. On AlternativeTo the first screenshot is the thumbnail
in every list your app appears in, so it has to look like a music player at a
glance.

---

## Feature tags — where the real traffic comes from

AlternativeTo lets people filter alternatives by feature, and those filtered
pages are what rank in Google. Tag honestly; a wrong tag brings visitors who
leave annoyed and say so in the comments.

**Tag these — all true:**

- No registration required
- Ad-free *(Mehfil shows no advertising of its own — see the caveat below)*
- Lyrics support
- Playlist import
- Cross-platform sync
- Offline playback *(Android app)*
- Dark mode
- Background playback *(Android app)*

**Do not tag these:**

- *Ad blocker* — it blocks nothing
- *Music downloader* — the web app downloads nothing; only the Android app
  saves for offline, into its own private storage
- *iOS / iPhone* — there is no iOS app
- *Self-hosted* — it is not, even though the source is public

**The "Ad-free" caveat matters.** It is true of Mehfil itself and not of every
song it plays. Put the honest sentence in the description — "does not block
ads; most songs play as plain audio that carries none, the few that only exist
as video carry whatever the video carries" — and nobody can accuse you of
overselling it. That sentence is already in the full description above.

---

## Listing it as an alternative to other apps

This is the step that actually brings people, and it is separate from creating
the listing. Once Mehfil is approved, open each app's page and use **Suggest as
alternative** (or add it from your own app's "Alternatives" section).

**Do these first — closest intent, least competition:**

| App | Why it is the right match |
|---|---|
| **Musi** | Does almost exactly this — plays YouTube as music. iOS-only, so Android users on that page are looking for precisely what you built. |
| **ViMusic** | Open-source Android YouTube music player. Same audience, same values. |
| **InnerTune** | As above. Both pages get people who have already rejected the mainstream apps. |
| **NewPipe** | Wider scope than yours, but its audience wants exactly a no-feed player. |

**Then the big ones — huge traffic, much more competition:**

| App | Angle |
|---|---|
| **Spotify** | "free alternative to Spotify" is the highest-intent search on the whole site |
| **YouTube Music** | Closest functional overlap |
| **SoundCloud** | Weaker match; do it last |

A note on honesty that will save you a fight: Mehfil is **not** a full Spotify
replacement — no catalogue of its own, no offline on the web, no personalised
recommendations by design. Say that in a comment on your own listing before
someone else says it as a complaint. On AlternativeTo, the maker who states the
limits is trusted; the one who oversells gets picked apart in the comments.

---

## After it goes live

**Do not review your own app**, and do not ask anyone to. AlternativeTo's
community notices, and a listing with three glowing five-star reviews from
new accounts reads exactly as what it is.

**Comment as the maker.** Say who you are and that you built it, invite
questions, and answer anything that arrives. That is allowed, expected, and
worth more than a review.

**Keep the listing current.** When the iOS version exists, or downloads land on
the web, come back and update the platforms and features. A stale listing
slowly stops ranking.

**Check back in a month.** AlternativeTo shows view counts on your app page —
that number tells you whether the "alternative to" links are doing anything,
and which app page is sending the most people. Put your effort into whichever
one that turns out to be.
