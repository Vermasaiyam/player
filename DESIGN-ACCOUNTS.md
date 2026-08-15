# Accounts, sync and scale — the design

Mehfil today has **no accounts and no database**. This document is the plan for
adding them without breaking what already works, and without pretending the
trade-offs do not exist.

Read [CONTEXT.md](CONTEXT.md) first — the two queue modes and §3 still apply.

---

## 0. The thing to decide before any code

**This reverses a promise the app currently makes.** In six places — the README,
the FAQ, the About cards, `CONTEXT.md`, the stats panel, and the tour — Mehfil
states that there is no database and that nothing is stored about anyone. The
stats panel says, in as many words, *"Counted on this device only. Nothing here
has been sent anywhere."*

Once listening history is uploaded, all of that copy is false. It has to change
in the same release that ships accounts, not afterwards. That is not optional
polish; a privacy claim that is no longer true is the one bug users cannot
detect for themselves.

The honest version of the new promise, and what the copy should say:

> Sign in and your playlists, history and stats follow you to any device. They
> are stored against your account, they are never sold or shared, and you can
> export or delete all of it from Settings.

**Guest mode must survive.** Everything works today without an account, and it
should keep working — sign-in is an upgrade, not a gate. Signing in for the
first time migrates whatever is already in `localStorage` up to the account.

---

## 1. Why Firebase, and not a server

Firebase is already a dependency (analytics, plus Firestore for the curated
stations), so this adds no new infrastructure, no servers to keep alive, and no
connection pool to exhaust. Auth and Firestore both scale past lakhs of users
without any capacity work from us, which is the whole reason to prefer them over
a database we would have to run.

The alternative — Postgres behind our own API — means connection pooling, a
migration story, backups, and an ops burden for an app that one person
maintains. Not worth it here.

| Need | Chosen | Why |
| --- | --- | --- |
| Google sign-in, email + password | Firebase Auth | Both providers, no server, handles verification and resets |
| Per-user data | Firestore | Offline cache built in, realtime where wanted, scales flat |
| Aggregates (most played, feedback counts) | Firestore + client aggregation | Counting is per-user and small; no fan-out needed |
| Admin notifications | Firestore collection + a rules-gated admin view | Nothing to deploy |

## 2. Data model

Everything a user owns lives **under their own document**, which is what makes
the security rules trivial and the reads cheap.

```
users/{uid}
  profile      { name, email, photo, createdAt, lastSeenAt }
  settings     { volume, rate, repeat, shuffle, videoSize, theme }
  totals       { songs, seconds, days, lastDay, lastSong }   ← one doc, not a log

users/{uid}/playlists/{listKey}
  { list, source, seed, title, name, count,
    savedAt, playedAt, plays, pinned }

users/{uid}/history/{autoId}
  { videoId, title, artist, list, at, seconds }   ← append-only, capped

users/{uid}/favourites/{videoId}
  { videoId, title, artist, list, at }

feedback/{autoId}
  { uid, email, rating, text, page, at, handled }  ← admin reads, users write

admin/{uid}    ← membership document; presence means "is an admin"
```

**`listKey`** is the same key the local library already uses: a YouTube playlist
id, a mix id, or a Spotify URL. Reusing it means the existing local data
migrates with no translation, and a Spotify URL must be encoded (`/` and `?` are
illegal in a Firestore document id) — use `encodeURIComponent`.

**History is capped and never read in full.** It is written append-only for the
"played at what times" requirement, and trimmed by a scheduled job (or on write,
oldest-first, keeping the last 1000 per user). "Most played" is derived from
`playlists.plays` and a small `counts/{videoId}` map, not by scanning history —
scanning is what makes this expensive at a lakh users.

## 3. Caching, and what actually keeps this up

The load pattern is overwhelmingly **read-your-own-writes**, which is the
cheapest thing a database can do. The rules that keep it that way:

1. **Local first, always.** The app already runs entirely from `localStorage`
   and must continue to. Firestore is a *replica*, not the source of truth for
   the running session. A slow or failed sync must never block playback — that
   is the single most important constraint here.
2. **Firestore offline persistence on.** Reads are served from the device cache;
   the network is only touched to reconcile.
3. **Write coalescing.** Totals are written at most once every 30s and on
   `visibilitychange`, never per tick. `lib/stats.ts` already banks every 15s
   locally; the cloud write rides on that, batched.
4. **No listeners on lists that do not change.** Playlists and totals are read
   once per session with `getDocs`, not `onSnapshot`. Realtime is reserved for
   the admin feedback view, where it is genuinely wanted.
5. **Batched writes.** Migration and multi-document updates use `writeBatch`
   (500-op limit), so signing in for the first time is a handful of round trips
   rather than one per playlist.
6. **The existing CDN caching stays exactly as it is.** `/api/*` responses are
   still cached at the edge and coalesced by `singleflight` — accounts change
   nothing there, and those routes remain the only ones that touch YouTube,
   Spotify and LRCLIB.
7. **Recommendations are computed on the device** from the user's own totals,
   plus the festival table already in `lib/greeting.ts`. No recommendation
   service, no cron, no per-user precomputation to store.

Cost sanity, per active user per day: roughly 2–4 document reads on open, and
20–40 writes. At a lakh daily actives that is well inside a normal Firestore
bill and nowhere near a rate limit — because nothing fans out, and no user ever
reads another user's data.

## 4. Security rules (the shape)

```
match /users/{uid}/{document=**} {
  allow read, write: if request.auth.uid == uid;
}
match /feedback/{id} {
  allow create: if request.auth != null;
  allow read, update: if exists(/databases/$(database)/documents/admin/$(request.auth.uid));
}
match /admin/{uid} { allow read: if false; }   // console-managed only
```

Admin is a document that only the console can create. Never a claim in the
client, never a hardcoded email in the bundle.

## 5. What has to be enabled first (yours, not mine)

1. Firebase console → **Authentication** → enable **Google** and
   **Email/Password**.
2. Add `mehfil-mu.vercel.app` and `localhost` to the authorised domains.
3. Firestore → create the database if it does not exist, and deploy the rules
   above.
4. Create `admin/{your-uid}` by hand, once, after your first sign-in.

Until these exist, sign-in cannot be tested — which is why the code for it is
not written yet rather than written blind.

## 6. Order of work

Each phase ships on its own and leaves the app working.

| # | Phase | What lands |
| --- | --- | --- |
| 1 | **Auth** | Google + email/password, session in the store, sign-in sheet, toasts, guest mode untouched |
| 2 | **Migration + sync** | Local library, totals and index pushed up on first sign-in; read back on other devices; local stays authoritative for the session |
| 3 | **Honest copy** | README, FAQ, About, tour and the stats panel updated to say what is now true; export and delete-my-data in Settings |
| 4 | **History + stats** | Per-play history, most-played, listening by day, the fuller stats screen |
| 5 | **Favourites + sort** | Favourite a song, sort a queue by title/artist/added/most-played |
| 6 | **Merge + custom lists** | Build a playlist from other playlists and links; a local list that owns its own tracks |
| 7 | **Feedback + admin** | "How is this working for you?" prompt, feedback collection, admin view with realtime notifications |
| 8 | **Suggestions** | From the user's own totals, and from the festival table already in `lib/greeting.ts` |

Phases 5 and 6 do not need accounts and could come earlier if wanted — they were
already on the list before this.

## 7. Rules this must not break

- **Playback comes first.** No sync, auth check or Firestore read may sit in the
  path between pressing play and hearing sound.
- **Guest mode keeps working**, with every feature that does not inherently need
  an account.
- **Nothing in [CONTEXT.md](CONTEXT.md) §3 gets reintroduced.**
- **No new dependency** beyond the Firebase SDK already installed.
- **Signing out clears the local mirror**, or the next person on that device
  inherits someone else's history.
