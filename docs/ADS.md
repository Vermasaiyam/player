# NirmaanAI ads — how to run them

Everything about the ads is set from a screen you log into. Nothing is baked
into the app or the website, so you never need a developer to change an ad,
a link, or where it shows.

**They are off right now.** Until someone turns the master switch on, the app
and the site look exactly as they do today — not a blank space, not a thinner
gap: nothing changes at all.

---

## 1. One-time setup (about ten minutes)

### a. Make yourself an admin

The ads screen only opens for an admin. An admin is a row in the database:

1. Open the Firebase console → **Firestore Database**.
2. Make a collection called `admin` if it is not there already.
3. Add a document whose **ID is your user ID** (the `uid` Firebase gives your
   login — it is on the Authentication page next to your email). Leave the
   document empty; only its existence matters.

Do this for each person who should be able to change ads.

### b. Paste the security rules

This is the one step that has to be done by hand in the console, because
rules are not deployed from the app.

1. Firebase console → **Firestore Database** → **Rules**.
2. Easiest: open `firestore.rules` in the website repo, select all, and paste
   the whole file over what is in the editor. It is the same rules you already
   run, plus the ads block.
3. If you would rather add only the new part, paste the block below inside
   `match /databases/{database}/documents { ... }`, next to the other
   `match` blocks. It uses the `isAdmin()` helper that is already there.
4. Press **Publish**.

```
    function adsSection(section) {
      return section is map
        && section.size() <= 20
        && section.enabled is bool
        && (!('items' in section.keys())
            || (section.items is list && section.items.size() <= 20));
    }

    // Who is an admin is readable by admins only, and writable by nobody: the
    // console is the only way in, on purpose.
    match /admin/{uid} {
      allow read: if isAdmin();
      allow write: if false;
    }

    // A listener's own things. `users/{uid}` and everything under it belongs to
    // exactly one account, and is invisible to every other.
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }

    // Curated playlists, edited in the console.
    match /stations/{id} {
      allow read: if true;
      allow write: if false;
    }

    /**
     * Feedback: write-only for the world, readable by admins.
     *
     * DELIBERATELY OPEN TO GUESTS, unlike the sketch in DESIGN-ACCOUNTS.md §4.
     * Sign-in is an upgrade in this app and never a gate, and the people most
     * likely to have something worth saying about a player that needs no
     * account are the ones who never made one. A guest's message must carry no
     * identity at all, which is what the branch at the bottom enforces.
     *
     * Every field is checked, because a rule that accepts an unknown shape is a
     * rule that accepts anything — including a thousand-field document written
     * to burn through the free tier. The identity fields must match the account
     * that is writing, so nobody can sign someone else's name to a message.
     */
    match /feedback/{id} {
      allow read: if isAdmin();
      allow update, delete: if false;
      allow create: if
        request.resource.data.keys().hasOnly(['message', 'rating', 'uid', 'name', 'email', 'at'])
        && request.resource.data.message is string
        && request.resource.data.message.size() >= 3
        && request.resource.data.message.size() <= 1000
        // The severe part of the profanity filter (lib/profanity.ts SEVERE_SUBSTRINGS —
        // its test keeps this regex in step): a client that skips the filter is
        // still refused. (?s) so a word after a line break is not missed.
        && !request.resource.data.message.lower().matches('(?s).*(fuck|nigger|nigga|faggot|asshole|bitch|pussy|slut|whore|blowjob|handjob|dildo|masturbat|gangbang|cocksuck|chutiy|bhosdi|bhosad|madarchod|maderchod|behenchod|bhenchod|betichod|gandu|gaandu|haramkhor|bhadwa|chinal|kutiya|चूतिया|चुतिया|मादरचोद|भोसड़ी|गांडू|रंडी|बहनचोद|भेनचोद|लौड़ा).*')
        && (request.resource.data.rating == null
            || (request.resource.data.rating is int
                && request.resource.data.rating >= 1
                && request.resource.data.rating <= 5))
        && request.resource.data.at == request.time
        && (
             (request.auth == null
               && request.resource.data.uid == null
               && request.resource.data.name == null
               && request.resource.data.email == null)
             ||
             (request.auth != null
               && request.resource.data.uid == request.auth.uid
               && (request.resource.data.name == null || request.resource.data.name is string)
               && (request.resource.data.email == null || request.resource.data.email is string))
           );
    }

    /**
     * Client error reports: write-only for the world, readable by admins — the
     * same posture as feedback, for the same reason (a guest's browser breaking
     * is exactly the failure nobody would otherwise hear about). The browser
     * cuts every field down (lib/errorReport.ts) and the rule refuses anything
     * bigger, so this cannot become a way to burn the free tier. No identity
     * fields at all: a report is about the page, not the person.
     */
    match /errors/{id} {
      allow read: if isAdmin();
      allow update, delete: if false;
      /**
       * `update` and `delete` stay false above, and that is what makes a
       * listener-pressed report EXACTLY ONCE: its document id is derived from
       * the report itself (see reportId in lib/errorReport.ts), so a double tap
       * or a retry computes the same id and the second write arrives as an
       * update — which this refuses. The database cannot hold the duplicate
       * even if a client tries to write it.
       */
      allow create: if
        request.resource.data.keys().hasOnly(['kind', 'message', 'stack', 'url', 'ua', 'deploy', 'trace', 'issue', 'song', 'at'])
        && request.resource.data.kind in ['error', 'rejection', 'boundary', 'report']
        && request.resource.data.issue is string && request.resource.data.issue.size() <= 20
        && request.resource.data.song is string && request.resource.data.song.size() <= 300
        && request.resource.data.message is string && request.resource.data.message.size() <= 500
        && request.resource.data.stack is string && request.resource.data.stack.size() <= 4000
        && request.resource.data.url is string && request.resource.data.url.size() <= 200
        && request.resource.data.ua is string && request.resource.data.ua.size() <= 300
        && request.resource.data.deploy is string && request.resource.data.deploy.size() <= 60
        && request.resource.data.trace is string && request.resource.data.trace.size() <= 6000
        && request.resource.data.at == request.time;
    }

    /**
     * JAMS — a room several devices play from together.
     *
     * A jam document is a timeline, not anything about a person: what is
     * playing, how far in, and from when. Anyone signed in may READ one,
     * because reading it is how you find out whose room it is before asking to
     * join, and the code IS the secret — six characters from a 29-letter
     * alphabet, never listed anywhere.
     *
     * BEING IN THE ROOM IS THE HOST'S DECISION. There is no way to prove a
     * device is nearby — a browser cannot see the devices around it at all —
     * so a join is a request with a name on it, and the host says yes. That is
     * enforced here and not only in the app: a membership the client alone
     * checks is not a membership.
     *
     * WRITING IS THE POINT OF THE REST. `open` is the host's switch for whether
     * guests may change the music, and a switch the app alone enforces is not a
     * switch — anyone could write the document directly. So with `open` false
     * only the host may touch the timeline; `host`, `open` and `createdAt` are
     * the host's either way, or a guest could open the room and then drive it.
     */
    match /jams/{code} {
      function room() { return resource.data; }
      function me() { return request.auth.uid; }
      function isHost() { return request.auth != null && me() == room().host; }

      function inRoom() {
        return request.auth != null
          && exists(/databases/$(database)/documents/jams/$(code)/members/$(me()))
          && get(/databases/$(database)/documents/jams/$(code)/members/$(me())).data.approved == true;
      }

      /**
       * A room stops working after twelve hours. Not a security boundary — the
       * host approving every join is that — but a link pasted into a group chat
       * outlives the evening it was for, and a room nobody can rejoin tomorrow
       * is one fewer thing to remember to end.
       */
      function fresh() {
        return room().createdAt is timestamp
          && room().createdAt > request.time - duration.value(12, 'h');
      }

      /**
       * `get`, NOT `read`, for the same reason as /shares: `read` includes
       * list, so any signed-in account could page through every live jam and
       * read its timeline — and then, through /members below, the names of the
       * people in it. The code is only a secret while the rooms cannot be
       * enumerated. Nothing lists jams; both clients address one by its code.
       */
      allow get: if request.auth != null;

      // Starting one: only ever your own, never in someone else's name, and it
      // begins stopped with nothing playing.
      allow create: if request.auth != null
        && request.resource.data.host == me()
        && request.resource.data.open is bool
        && request.resource.data.createdAt == request.time;

      allow update: if request.auth != null
        && fresh()
        && request.resource.data.host == room().host
        && request.resource.data.createdAt == room().createdAt
        && request.resource.data.updatedBy == me()
        && (
             isHost()
             || (room().open == true && inRoom() && request.resource.data.open == room().open)
           );

      // Ending it is the host's, and its disappearance is how everyone else
      // finds out — every guest is watching this one document.
      allow delete: if isHost();

      /**
       * Who is in the room, and who is asking to be.
       *
       * A guest writes exactly one row, their own, and cannot write
       * `approved: true` into it — that word is the host's alone. Anyone may
       * delete their own row, which is what leaving is; the host may delete
       * anyone's, which is both declining and removing.
       */
      match /members/{uid} {
        function hostOf() {
          return request.auth != null
            && get(/databases/$(database)/documents/jams/$(code)).data.host == request.auth.uid;
        }

        // `read` here is deliberate and must stay: the members list is watched
        // with a collection snapshot, which is a LIST. Reaching it still needs
        // the room code, which is no longer enumerable (see `get` above).
        allow read: if request.auth != null;
        allow create: if request.auth != null
          && request.auth.uid == uid
          && request.resource.data.approved == false
          && request.resource.data.name is string
          && request.resource.data.name.size() <= 80;
        allow update: if hostOf();
        allow delete: if hostOf() || (request.auth != null && request.auth.uid == uid);
      }
    }

    /**
     * The clock ping each device writes to measure its offset from the server —
     * the shared clock a jam's timeline is written on. The document id is the
     * per-DEVICE id (two devices on one account each measure their own clock), so
     * it is NOT the account uid — matching it against request.auth.uid rejected
     * every write and left every device on its own (minute-out) clock, which is
     * exactly the "jam won't stay in sync" symptom. It holds nothing but a
     * server timestamp the writer reads straight back, so signed-in is the check.
     */
    match /jams/_clock/pings/{pingId} {
      allow read, write: if request.auth != null;
    }

    /**
     * SHARE BUNDLES — one short link that carries a whole library so someone can
     * copy every playlist at once (see lib/playlistBundle). The link IS the
     * secret: a random code nobody can guess, exactly like a jam code, so
     * anyone with it may GET one. Only a signed-in account may CREATE one (guests
     * fall back to the self-contained long link), it is written once and never
     * changed, and the payload is a single capped string so it cannot be abused
     * to store arbitrary data. Nothing here identifies who made it.
     */
    match /shares/{code} {
      /**
       * `get`, NOT `read` — and the difference is the whole security of this
       * collection. `read` is get AND list, so `allow read: if true` let anyone
       * with no account at all fetch /shares and page through every code ever
       * created, each one carrying somebody's whole library. The code stops
       * being a secret the moment the list is readable.
       *
       * Nothing needs list: both clients only ever address a share by its code
       * (`collection('shares').doc(code).get()`), so this costs nothing.
       */
      allow get: if true;
      allow create: if request.auth != null
        && request.resource.data.keys().hasOnly(['b', 'at'])
        && request.resource.data.b is string
        && request.resource.data.b.size() > 0
        && request.resource.data.b.size() <= 300000
        && request.resource.data.at == request.time;
      allow update, delete: if false;
    }


    /**
     * Site-wide configuration the clients read and only an admin writes.
     * Two documents: `config/ads`, the NirmaanAI promos (lib/adsConfig.ts and
     * the app's models/ad_config.dart), and `config/updates`, how hard the
     * app pushes its own updates (lib/updatePolicy.ts and the app's
     * models/update_policy.dart).
     *
     * READABLE BY EVERYONE, deliberately: a guest's app and a logged-out web
     * visitor both have to know whether an ad is on, and the document holds
     * nothing but the merchant's own creatives and links.
     *
     * The checks below are the ones rules CAN make: a rules file has no loops,
     * so the contents of each creative are validated by both clients when they
     * parse the document (and anything that fails is dropped, never shown).
     * What this stops is the shape of attack a rule can stop — a huge document
     * written to burn the free tier, an unknown top-level key, a default
     * link that is neither empty nor https, or a list of a thousand items.
     */
    match /config/{doc} {
      allow read: if true;

      /**
       * `config/updates` — how hard the Android app pushes its own updates.
       *
       * Four numbers and a switch, all bounded here: the app FORCES an update
       * on these, so a document that could say anything is a way to lock
       * every listener out of their music. -1 means "never force" and is the
       * only value below zero that means anything; the clients clamp the rest.
       */
      allow write: if isAdmin()
        && doc == 'updates'
        && request.resource.data.keys().hasOnly(
             ['enabled', 'majorWaits', 'minorWaits', 'patchWaits'])
        && request.resource.data.enabled is bool
        && request.resource.data.majorWaits is int
        && request.resource.data.minorWaits is int
        && request.resource.data.patchWaits is int
        && request.resource.data.majorWaits >= -1
        && request.resource.data.majorWaits <= 365
        && request.resource.data.minorWaits >= -1
        && request.resource.data.minorWaits <= 365
        && request.resource.data.patchWaits >= -1
        && request.resource.data.patchWaits <= 365;

      allow write: if isAdmin()
        && doc == 'ads'
        && request.resource.data.keys().hasOnly([
             'enabled', 'defaultLink', 'utmCampaign', 'house', 'banner',
             'popup', 'corner', 'listCard', 'playerStrip', 'searchEmpty',
             'announce', 'audio'
           ])
        && request.resource.data.enabled is bool
        && request.resource.data.defaultLink is string
        && request.resource.data.defaultLink.size() <= 300
        // Empty is allowed on purpose: an ad that opens nothing is a poster,
        // and the merchant has to be able to say so. Anything non-empty is
        // still https only.
        && (request.resource.data.defaultLink == ''
            || request.resource.data.defaultLink.matches('^https://.*'))
        && (!('utmCampaign' in request.resource.data.keys())
            || (request.resource.data.utmCampaign is string
                && request.resource.data.utmCampaign.size() <= 300))
        && (!('house' in request.resource.data.keys())
            || (request.resource.data.house is list
                && request.resource.data.house.size() <= 20))
        && adsSection(request.resource.data.banner)
        && adsSection(request.resource.data.popup)
        && adsSection(request.resource.data.corner)
        && adsSection(request.resource.data.listCard)
        && adsSection(request.resource.data.playerStrip)
        && adsSection(request.resource.data.searchEmpty)
        && adsSection(request.resource.data.announce)
        // The spot between songs is a section like the others now: it holds a
        // LIST of audio creatives, each with its own sound file, which the
        // clients rotate one per break. Same shape check as every other
        // section — a rules file cannot look inside the items, so both clients
        // validate each one as they parse and drop anything that fails.
        && adsSection(request.resource.data.audio);
    }
```

Anyone can *read* the ad settings — they have to, or the app could not show an
ad. Only an admin can change them.

---

## 2. Where you change the ads

Two doors into the same settings — whatever you save in one shows in the other,
on every phone and browser, within a second or two.

| Where | How to get there |
| --- | --- |
| **Website** | `/admin/ads` — type it after the site address. It is hidden from Google. |
| **App** | Your profile picture → **Ads** (the row only appears for admins). |

The first switch at the top is the master switch. Everything else is ignored
while it is off.

---

## 3. The ad formats

Each one has its own switch, its own list of screens, and its own pictures.
Turn on only what you want.

| Format | What the viewer sees |
| --- | --- |
| **Banner** | A strip at the top or bottom of a screen — 320×50 on a phone, 728×90 on a tablet or desktop. |
| **Popup** | A card in the middle of the screen with a large ✕. Appears after a delay you set, at most once every N hours, and never on top of the first-run tour. Back or Esc closes it. |
| **Corner reel** | A small 9:16 video in a corner, above the mini player. Tap to enlarge, ✕ to close for the session. |
| **Sponsored row** | A row inside a song list, every Nth row, marked *Sponsored*. |
| **Player strip** | A thin strip under the artwork on the full player. |
| **Search promo** | A card where the search screen is otherwise empty. |
| **Announcement bar** | A line of text across the top of the website only. |
| **Audio ad** | A short spoken ad between songs (see below). |

For each format you tick:

- **In the app** and **On the website** — where it runs. Both are on to begin
  with; turn one off and that format never appears there. The announcement bar
  is website-only by nature, so it has no choice to make.
- The **screens** (app) and **pages** (website) it may appear on, for the
  banner and the sponsored row. A screen you do not tick never shows it.

### The button

Every creative can have a button. **Show a button on the ad** turns it on or
off, and the label is yours — leave it blank and it reads *Get started*. With
the button off, the whole ad is still tappable and goes to the same link; it
just has nothing drawn on it, which suits artwork that already has its own.

### The built-in creatives

Three cards come with the app — *Want your own app?*, *No code. No agency.*
and *Coming soon*. They are what a format shows when you have not given it a
picture of your own, so you can switch any format on and see exactly where it
will sit before you have artwork.

In **Built-in creatives**, at the top of the Ads screen, you tick the ones you
want. Untick *Coming soon* and it is never shown; untick all three and a
format with no pictures of its own shows nothing at all. Your own creatives
always win: a format that has its own pictures never shows a built-in one.

### Pictures and videos

You paste a **link** to the picture or video. There is no upload button,
because uploading files needs Firebase Storage, which is a paid add-on and is
not switched on for this project. Any public image or video address works —
put the file on the NirmaanAI site, or any host, and paste the address.

If you leave the pictures empty but turn a format on, it shows the built-in
cards you kept, above.

**A picture and words together.** Fill in Title, Subtitle and Button on an
image or a video and those words are drawn over the picture, under a shade so
they stay readable on any artwork. If your artwork already has the message in
it, turn off **Show the words over the picture** on that creative and the
picture is shown on its own.

### Links

Every ad link must start with `https://`. Anything else is refused when you
save. You can set one default link for all of them and a campaign name, which
is added to the link as UTM tags so you can see the clicks in your analytics.

**A link is not required.** An ad can be a plain message — an announcement, a
picture, a thank-you — that opens nothing when it is tapped:

* **One card only:** tick *This one opens nothing (a plain message)* on that
  creative. It is drawn with no button, and tapping it does nothing, whatever
  the default link is.
* **All of them:** clear the *Default link* box and leave each creative's link
  empty. Nothing in the ads opens anything until you fill one in again.

The button is hidden by itself when there is nowhere to go, so a card with no
link never shows a *Get started* that does nothing.

---

## 4. Audio ads between songs

This is the only format that interrupts. It is off by default and has four
separate brakes, all of which you set:

- **Not before** — how many songs the listener hears before the first ad.
- **Every N songs** or **every N minutes** — whichever comes first.
- **Minimum gap** — never two ads closer together than this.
- **Per hour / per day** — hard caps.

While an ad plays, the player becomes the ad, the way Spotify's does: your
picture where the artwork goes, your words where the song's name goes, the
word *Advertisement* underneath, and a progress bar running the ad's own
length. There is one play/pause and nothing else — no next, no previous — and
a **Skip** button appears after the number of seconds you set. The mini bar at
the bottom shows the same thing in one line. When the ad finishes the song
that was coming next starts on its own.

It never plays during a jam, during the first-run tour, or offline, and it is
never recorded in the queue, in history, in On Repeat, or in listening stats —
an ad can never pretend to be a song someone played.

### Your spots, and the built-in one

You can have as many spots as you like, and they play **in turn** — one per
break, then the next one at the next break, round and round. That is how
Spotify and YouTube rotate their ads: nobody hears the same thirty seconds
every time.

- **Include the built-in NirmaanAI spot** — on by default. It is a six-second
  clip that ships inside the app, so there is always something to play even
  before you have uploaded anything. Leave it on and it simply takes its turn
  alongside yours; turn it off and only your own spots play.
- **Add a spot** — each one has its own **sound file** (an https link to an
  mp3, m4a or ogg) and its own **card**: the picture, the words and the button
  shown on screen while it plays. Leave the sound file blank and that spot
  plays the built-in clip with your words over it — useful when you have the
  wording before you have the recording.
- Turn the built-in one off and add no spots of your own, and no ad plays at
  all. That is a real setting, not a mistake: the music just carries on.

The order in the list is the order they play in, with the built-in one first.
The rotation carries on where it left off after the app is closed and
reopened, so the later spots get heard as often as the first.

Everything else on this page still applies to every spot: the brakes above,
the https-only rule for links, and the word *Advertisement* on screen.

---

## 5. Putting it live

**The app** — nothing to do. The settings are read live from the database, so
the moment you save, every phone that already has the app picks it up. No new
version, no Play Store, no update prompt.

**The website** — the ad code has to go out with a deploy, once:

1. The changes are already on `main`.
2. Vercel builds `main` automatically. Open the Vercel dashboard and check the
   newest deployment says **Ready**.
3. If it does not build on its own, press **Redeploy** on the newest commit.

That is the whole deploy. After it, the website reads the same settings as the
app, and from then on you only ever touch `/admin/ads`.

---

## 6. What you should know before you promise it

- **No lock-screen ad.** The lock screen and the notification shade are drawn
  by Android from the media session — the thing that says what is playing. The
  only way to put an ad there is to tell Android the ad *is* the song, which
  would put ad text in the notification, on a car screen, and on a watch, and
  would confuse the next/previous buttons. It was left out on purpose. The
  audio ad does show on the lock screen while it is the thing actually
  playing — that part is honest, and it works.
- **No file upload**, for the reason above. Paste links.
- **Numbers.** Every ad shown and every ad tapped is counted in analytics as
  `promo_impression` and `promo_click`, with the format and the item, so you
  can see which creative works. (Not `ad_impression`/`ad_click` — Firebase
  keeps those two names for its own ad SDKs and refuses them from ours.)
