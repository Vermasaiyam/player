# Product Hunt launch — everything to paste

Every field Product Hunt asks for, filled in. The images are in
`[docs/launch/](launch/)` at the sizes PH wants.

**Launch at 00:01 Pacific = 12:31 PM IST.** Ranking is per-day and starts from
that minute, so launching later throws away hours of the only day that counts.

---

## Assets


| File                              | Size     | Where it goes  |
| --------------------------------- | -------- | -------------- |
| `launch/logo-240.png`             | 240×240  | Thumbnail      |
| `launch/gallery-1-paste.png`      | 1270×760 | Gallery, first |
| `launch/gallery-2-one-screen.png` | 1270×760 | Gallery        |
| `launch/gallery-3-lyrics.png`     | 1270×760 | Gallery        |
| `launch/gallery-4-playlist.png`   | 1270×760 | Gallery        |
| `launch/gallery-5-phone.png`      | 1270×760 | Gallery, last  |


All five are real captures of the live site, not mockups. **The first gallery
image is the one that shows in the feed** — that is why it is the plain "paste a
link, it plays" one rather than a feature.

If you record a demo video, put it first instead and move the paste image to
second. A video in slot one roughly doubles engagement on PH, and you already
have the recording from the LinkedIn post.

---

## Name

```
Mehfil
```

Not "Mehfil Music" — PH shows the name and tagline together, and the tagline
already says it is music.

## Tagline (60 characters maximum)

**Use this one — 52 characters:**

```
Paste any playlist link and it plays, start to finish
```

Alternatives, if you want a different angle:


| Chars | Tagline                                                      |
| ----- | ------------------------------------------------------------ |
| 52    | `Paste any playlist link and it plays, start to finish`      |
| 47    | `A music player with no feed and no suggestions`             |
| 58    | `Play any Spotify or YouTube playlist without the algorithm` |
| 44    | `Your playlists, start to finish, no feed`                   |


The first one wins because it describes a mechanic rather than a mood. Someone
reading it knows exactly what will happen when they click.

## Description (~260 characters)

```
Paste a playlist link from YouTube, Spotify, Apple Music, JioSaavn, Gaana or
Deezer and Mehfil plays it from the first song to the last on one quiet screen.
No recommendations, no thumbnail grid, nothing asking to be clicked. Synced
lyrics, and an Android app that plays offline. Free, no account.
```

## Links


| Field   | Value                                     |
| ------- | ----------------------------------------- |
| Website | `https://mehfilmusic.vercel.app`          |
| Android | `https://mehfilmusic.vercel.app/download` |


## Launch tags (maximum three)

```
Music, Open Source, Android
```

**Music** is the core. **Open Source** is the strongest differentiator and a
browse category with an engaged audience — valid now that both repos are public.
**Android** because there is a real native app, in a big category with far less
competition than the web ones.

Two to avoid:

- **Music Discovery** — someone browsing it wants recommendations, and not
  recommending anything is the entire pitch. The mismatch arrives as clicks that
  bounce.
- **Web App** — enormous, undifferentiated, and competing with every SaaS
  launching that day.

---

## First comment — post it the moment the launch goes live

```
Hi Product Hunt 👋 I'm Saiyam, and I built Mehfil because I kept opening a
music app to play one playlist and losing an hour to whatever the feed put in
front of me.

Mehfil (महफ़िल — an Urdu/Hindi word for a gathering where people come together
to listen to music) does exactly one thing. You paste a playlist link, and it
plays. First song to last, on one screen. No recommendations, no thumbnail
grid, no next-video roulette.

What it does:

🎧 Paste a link from YouTube, Spotify, Apple Music, JioSaavn, Gaana or Deezer
🎤 Lyrics that light up line by line as they're sung
👥 Jam — start a room, friends join with a code, and every phone plays the
   same song at the same second
📵 The Android app downloads a whole playlist and plays it with no signal
🔒 No account needed, nothing to pay, no trackers, nothing sold

The bit I'm most pleased with is the jam sync. I started by seeking to correct
drift between phones, which was the wrong instrument — a seek is a stutter, so
the threshold had to be loose, and 1.2s of loose is an audible flange in a room
with two phones in it. Small errors are now corrected by *speed* instead: 3% is
inaudible, and a phone 300ms out closes that in ten seconds with no break in
the sound.

Two honest things, because I would rather you hear them from me: it does not
block ads (most songs play as plain audio that carries none; the few that only
exist as video carry whatever the video carries), and the native app is
Android-only for now because Apple wants a yearly fee.

It's free and there's no paid tier waiting. I'd love to know what breaks for
you — reply here and I'll be around all day.
```

**Why it is shaped like that:** PH readers skim, so the emoji list is doing the
work the HN version does in prose. The one technical paragraph is there because
it is the thing makers actually reply to. The honest paragraph pre-empts the
"does this pirate music?" comment, which will otherwise be the first one.

---

## The day itself


| When (IST) | What                                                                                                       |
| ---------- | ---------------------------------------------------------------------------------------------------------- |
| 12:31 PM   | Launch goes live. Post the first comment immediately.                                                      |
| 12:35 PM   | Share the PH link on LinkedIn, X, and to friends — "I'm live on Product Hunt"                              |
| All day    | Reply to every single comment. This is the whole game.                                                     |
| Evening    | Reply again to anything that came in while you slept — PH days end at 00:00 PT (12:30 PM IST the next day) |


**Ask people to comment, never to upvote.** PH detects solicited upvotes and
will de-rank the launch; comments are both allowed and worth more, because
comment count feeds the ranking too.

**Do not launch on a Monday or a Friday.** Tuesday–Thursday has the traffic
without competing with the week's biggest launches.

---

## Setting up for the Nirmaan AI launch in ~2 months

This launch is also groundwork for the next one, and two of these only work if
you do them *now* rather than then.

1. **Fill in your maker profile properly today** — photo, one-line bio, links.
  Every visitor to this launch who taps your name sees it, and "maker of
   Mehfil" is what makes a second launch look like a track record instead of a
   first attempt.
2. **Ask for followers in the thread, not just feedback.** One line at the end
  of a reply — *"I'm building a couple of other things, follow along if you
   like"* — converts far better than anything you can do on launch day two.
   People who follow you get notified when you launch again. This is the single
   highest-value thing you get out of today for Nirmaan AI.
3. **Do not mention Nirmaan AI in the launch copy.** A launch that pitches two
  products ranks as neither. One line in your *bio* is fine; a paragraph in the
   description is not.
4. **Comment on other launches between now and then** — a few a week, in the
  dev-tool and AI categories Nirmaan AI will launch into. PH surfaces active
   accounts, and hunters notice makers who show up for other people.
5. **Keep the same handle everywhere** — PH, GitHub, LinkedIn, X. In two months
  you want someone who liked Mehfil to recognise the name instantly.
6. **Reuse this document.** The gallery slides are generated from real
  screenshots by a repeatable process: capture the product states, drop them
   into the slide templates, render at 1270×760. Nirmaan AI's launch needs the
   same six files and the same three fields.

**One honest word about Nirmaan AI specifically:** it is a builder that ships
per-tenant apps, so its PH launch lives or dies on showing a real app being
built and shipped in one gallery video, not on screenshots of a form. Start
collecting that footage now, while you are building it — recreating it later
takes a day you will not want to spend.