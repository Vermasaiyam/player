# App updates — how hard Mehfil asks

*Written for whoever runs Mehfil, not for a developer.*

The Android app is installed from a file, not from the Play Store, so nothing
updates it for you — the app has to ask. This page is where you decide how
insistent it is. You change it at **[/admin/updates](/admin/updates)** on the
website, or in the app under **Account → Updates**. Both write the same
setting, and every phone picks it up the next time Mehfil is opened.

You need to be an admin to see either (the same account that edits the ads).

---

## The switch at the top

**Tell people about new versions.** Off means the app never brings an update
up on its own — no banner, no blocking screen — however far behind someone is.
Anyone who wants one can still check by hand in the app's settings, and it will
still install.

Use it when you are publishing often and would rather nobody was interrupted,
then turn it back on for the release that matters.

---

## When "later" runs out

Three numbers, one for each size of release:

| Release | Example | What it usually means |
|---|---|---|
| A big release | 1.4 → **2.0** | The app changed in a way everyone should have |
| A feature release | 1.4 → **1.5** | New things, worth having soon |
| A fix | 1.5.0 → **1.5.1** | Something was broken, now it is not |

Each number is **launches, not days**. It counts the times somebody opened
Mehfil, saw the update banner and carried on without taking it. When they go
past the number, the next launch stops asking politely: the app shows the
update screen and stays there until it is installed.

So **6** means: offered six times, forced on the seventh launch. Someone who
opens Mehfil once a week has six weeks. Someone who opens it five times a day
has a little over a day.

- **0** — forced the very first time they open Mehfil after you publish it.
  Right for a release that fixes something badly broken.
- **Never force** — the banner can always be dismissed. Right when the update
  is nice to have and you do not want to take anyone's music away.

The sentence under each box always says in plain words what the number you
typed will do. Read that rather than trusting the table.

---

## What it does not do

- **It cannot reach someone who never opens the app.** Everything here happens
  on launch.
- **It does not apply to the website**, which updates itself every time it is
  loaded.
- **It cannot make an update smaller or faster.** The app downloads the file
  and hands it to Android, which asks its own permission question. That one is
  not ours to remove.
- **It never reaches backwards.** A phone on a newer build than the one you
  published is left alone.

---

## If you are not sure

Leave it as it is. The defaults are 0 / 6 / 12 — forced at once for a big
release, on the seventh launch for a feature release, on the thirteenth for a
fix — which is what Mehfil has always done.

## Telling closed apps a new build is out (one-time setup)
The app notices an update when it is opened, and through a background check that
some phones kill. A push reaches a closed app. The release workflow calls
`POST /api/push/release` after a build goes live; it sends "Update available" to
the app audience only.

Turn it on once, with the same random value in both places (any long random
string, never committed):
1. Vercel → Project → Settings → Environment Variables: `RELEASE_PUSH_KEY`, redeploy.
2. GitHub → `mehfil-app` repo → Settings → Secrets → Actions: `RELEASE_PUSH_KEY`.

Until both are set nothing is sent (the route answers 404 and the workflow step
says so and carries on). The push goes out about a minute after the upload, so
the download is ready by the time anyone taps it.
