# Getting Mehfil found — the free checklist

Staying on `https://mehfilmusic.vercel.app`. Every step here is free of charge,
in the order it has to happen. Tick them off as you go.

**Phase 1 gates everything.** Until Google has the site in its index, nothing
else you do registers anywhere.

---

## The diagnosis

Every technical check passes. Verified against the live site:

| Check | State |
|---|---|
| `HTTP 200`, no `noindex` header | ✓ |
| `robots.txt` allows crawling | ✓ |
| `sitemap.xml` served and valid | ✓ |
| Canonical consolidating every `?list=` share URL onto `/` | ✓ |
| JSON-LD: WebApplication + WebSite + FAQPage | ✓ |
| Title carries "Mehfil Music" | ✓ |
| Exactly one `<h1>`, describing the product | ✓ |
| 8,861 characters of server-rendered text | ✓ |
| FAQ answers present in the HTML, not only in JSON-LD | ✓ |
| Search Console verification wired to an env var | ✓ |
| **Indexed by Google** | **✗** |

**There is no technical SEO work left**, which is worth saying plainly: no code
change will help from here. Three things are holding the site back and all three
are off-page.

1. **Not in the index.** `site:mehfilmusic.vercel.app` returns nothing. Google
   has never been told the site exists. Easiest of the three to fix.
2. ~~**One page.**~~ Fixed in step 19: four content pages now exist, each
   aimed at one phrase, so they no longer compete with the brand name on a
   single URL.
3. **Zero backlinks.** For a new site with no history, links are essentially the
   only evidence Google has that it is real.

One thing you cannot fix: **"mehfil music" is not a distinctive name.** *Mehfil*
is a common Urdu/Hindi word — you are up against restaurants, wedding bands,
YouTube channels and TV shows with years of history. Winnable eventually, not in
week one.

---

# Phase 1 — Get into the index

About an hour. Do this before anything else: a backlink pointing at a page
Google has never crawled is worth nothing.

### ☐ 1. Add the site to Google Search Console

*15 minutes. The highest-value action in this document.*

Go to <https://search.google.com/search-console> and sign in with the Google
account you want to own this permanently.

Click **Add property**. You get two choices — pick the right one:

- **URL prefix** ← use this. Paste `https://mehfilmusic.vercel.app` exactly,
  with `https://` and no trailing slash.
- **Domain** ← you cannot use this. It verifies by DNS TXT record on
  `vercel.app`, and Vercel controls that zone, not you.

On the verification screen, expand **HTML tag**. You will see:

```html
<meta name="google-site-verification" content="AbC123xyz..." />
```

Copy **only the value inside `content="..."`** — not the whole tag. Leave the
browser tab open; you come back to click Verify in step 3.

### ☐ 2. Put that value into Vercel and redeploy

*5 minutes.*

The meta tag is already wired into `app/layout.tsx`. It renders empty until this
variable exists.

```
Vercel → your project → Settings → Environment Variables
```

- **Key:** `GOOGLE_SITE_VERIFICATION`
- **Value:** the string you copied
- **Environments:** tick all three (Production, Preview, Development)

Save. **Now redeploy** — this is the step people miss, because environment
variables do not apply to deployments that already exist.

```
Deployments → newest one → ⋯ menu → Redeploy
```

In the dialog, **untick "Use existing Build Cache"**. The tag is baked in at
build time, so a cached build ships without it.

### ☐ 3. Confirm the tag is live, then click Verify

*2 minutes.* Check before clicking Verify — a failed attempt sends you round the
loop for no reason.

```bash
curl -s https://mehfilmusic.vercel.app | grep google-site-verification
```

You want a line back containing your value. Nothing means the redeploy did not
pick up the variable — go back and redeploy without cache.

No terminal? Open the site, `Ctrl/Cmd+U` to view source, `Ctrl/Cmd+F` for
`google-site-verification`.

Once it is there, hit **Verify** in the Search Console tab.

### ☐ 4. Submit the sitemap

*2 minutes.*

```
Search Console → left sidebar → Sitemaps
```

The field already shows your domain as a prefix. Type just:

```
sitemap.xml
```

Submit. Status should read **Success** with **5 discovered URLs** — the player
and the four content pages.

### ☐ 5. Request indexing by hand

*2 minutes. Do not skip this one.*

Submitting a sitemap only tells Google the page exists. This asks it to go and
fetch it now.

1. Paste `https://mehfilmusic.vercel.app` into the search bar at the very top of
   Search Console (the one reading "Inspect any URL")
2. Wait for the result, then click **Request Indexing**
3. It tests the live URL for about a minute, then confirms it is queued

**Why it matters:** a sitemap puts you in a queue read whenever Google feels
like it. Requesting indexing puts you in a priority queue. This is the
difference between being found in days and being found in months.

### ☐ 6. Add Bing Webmaster Tools

*10 minutes. Feeds DuckDuckGo and ChatGPT search.*

Go to <https://www.bing.com/webmasters> and choose **Import from Google Search
Console**. It carries the property and its verification across, so there is
nothing to verify by hand.

If you would rather not connect the accounts, use `BING_SITE_VERIFICATION`
instead — same Vercel steps as above. The site already renders it as
`msvalidate.01`.

Then submit `sitemap.xml` under **Sitemaps**, and paste your homepage into
**URL Submission**.

**Worth the ten minutes:** Bing's index is what DuckDuckGo, Ecosia and ChatGPT
search read from, and it indexes brand-new sites noticeably faster than Google —
so this is often where you first appear.

### ☐ 7. Check back in five days

Search Google for exactly this:

```
site:mehfilmusic.vercel.app
```

Your homepage appearing means you are in — move to Phase 2. Nothing back?
Search Console → **Pages** tells you why:

| Status | Meaning |
|---|---|
| Discovered — currently not indexed | Google knows, has not crawled yet. Wait. |
| Crawled — currently not indexed | Crawled and judged not worth indexing. Phase 2 is the cure. |
| Excluded by 'noindex' | Should be impossible here — tell me if you see it. |

---

# Phase 2 — Permanent free links

Twenty minutes, once, and they stay forever.

### ☐ 8. Put the URL in your GitHub repo's Website field

*10 seconds. The best free link you will ever get.*

1. Open <https://github.com/Vermasaiyam/player>
2. Top right, next to **About**, click the **⚙ gear icon**
3. In **Website**, paste `https://mehfilmusic.vercel.app`
4. While you are there add **Topics**: `music-player`, `nextjs`, `spotify`,
   `youtube`, `pwa`
5. Save changes

**Why this first:** `github.com` is among the highest-authority domains on the
web. Ten seconds of work for the strongest free link available to you — and the
topics make the repo itself discoverable inside GitHub search.

### ☐ 9. Rewrite the top of your README

*15 minutes.* First screen, before anything technical:

- One sentence on what it does, in plain words
- A **screenshot or GIF** — this decides whether anyone reads on
- A prominent live link

Record the GIF on your phone: paste a Spotify link, it plays. That single image
does more work than any paragraph.

### ☐ 10. Link it from your own sites

*10 minutes.*

- **Portfolio** — <https://saiyam05.vercel.app/> is already named in Mehfil's
  structured data as the author. Link back to Mehfil from it so the
  relationship points both ways.
- **GitHub profile README** — pin the project with the live link.
- **LinkedIn** — add it to **Featured** on your profile, and to the website
  field in Contact info.
- **X / Instagram bio** — the URL, plain.

**Not self-dealing:** linking between properties you genuinely own is how Google
works out that a person and their projects are one entity. Expected, not gamed.

---

# Phase 3 — Launches

One shot per platform, so prepare properly. Screenshots and your first line
decide the outcome. Space them over two weeks.

### ☐ 11. Show HN

*Free. The biggest single traffic spike available to you.*

Submit at <https://news.ycombinator.com/submit>.

- **Title:** `Show HN: Mehfil – play any playlist start to finish, distraction-free`
  — en dash, no marketing words, under 80 characters
- **URL:** the site, not the repo
- **Timing:** 08:00–10:00 US Eastern, Tuesday to Thursday
- **First comment:** post it yourself immediately — why you built it, what is
  technically interesting. The background-audio problem and the multi-device
  sync are both genuinely good material for this crowd.

Then **stay in the thread all day**. Answering every comment properly is what
separates a post that lands from one that dies at three points.

### ☐ 12. Product Hunt

*Free. A permanent high-authority link.*

Prepare before creating anything at <https://www.producthunt.com/>:

- Logo, **240×240px**
- Gallery images, **1270×760px** — at least three
- Tagline, 60 characters maximum
- A first comment explaining why you built it

**Schedule for 00:01 Pacific Time.** Ranking is per-day, so launching later
throws away hours of the only day that counts.

### ☐ 13. Reddit — one subreddit at a time

*Free. Read each sub's rules first.* Post as a maker sharing something, never as
an advert, and write fresh text each time.

| Subreddit | Angle to lead with |
|---|---|
| r/SideProject | What you built and why |
| r/InternetIsBeautiful | The distraction-free idea itself |
| r/webdev | Background audio on the web, and how you solved it |
| r/reactjs | Next.js architecture, the sync engine |
| r/developersIndia | Built in India, JioSaavn and Gaana support |
| r/india | Hindi playlists, works on a weak connection |

**Two to three days apart.** The same text across six subs in one evening is the
definition of the spam pattern, and it ends in a shadowban with every link
removed.

### ☐ 14. Peerlist and Indie Hackers

*Free, 20 minutes each.*

- <https://peerlist.io/> Launchpad — strong reach among Indian developers, high
  acceptance rate, far less competitive than Product Hunt
- <https://www.indiehackers.com/> — a "what I built and why" post

---

# Phase 4 — Steady listings

A few each week, not all at once. A hundred new links overnight on a brand-new
site reads as bought.

### ☐ 15. AlternativeTo

*Free. Real traffic, not just a link.*

At <https://alternativeto.net/>, add Mehfil as an alternative to **Spotify**,
**YouTube Music** and **SoundCloud**. People search that site with real intent —
"free alternative to Spotify" is someone already looking for what you made.

### ☐ 16. Write one real technical post

*Free, about two hours. The best link you can author yourself.*

On <https://dev.to/> or <https://hashnode.com/> — both give followed links and
have their own readerships. Three angles you genuinely have, in order of how
interesting they are to other developers:

1. **"Keeping several phones playing the same song in sync"** — the jam feature.
   Shared clock, rate nudging instead of seeking. Genuinely uncommon, and the
   best story you have.
2. **"Why media keys ignored my web player"** — that an AudioContext is audible
   but has no transport, so the OS will not route keys to it. A real, surprising
   bug with a clean resolution.
3. **"Playing audio in the background on a phone browser"** — the whole reason
   the native app exists.

Write the post for its own sake and link Mehfil naturally. A genuinely good post
keeps sending people for years.

### ☐ 17. Directory listings

*Free, 10 minutes each, spread out.*

- <https://www.saashub.com/>
- <https://openalternative.co/> — for open-source projects specifically
- A Product Hunt profile, separate from the launch
- **Awesome-list pull requests** — search GitHub for `awesome-music`,
  `awesome-nextjs`, `awesome-selfhosted`. Read each one's contributing guide; a
  sloppy PR gets closed unmerged.

### ☐ 18. Answer questions people are actually asking

*Free, ongoing.* Search Reddit and Quora for what Mehfil solves:

- "how to play a Spotify playlist on YouTube"
- "music player without recommendations"
- "play YouTube in the background free"

**Answer the question properly first.** Mention Mehfil as one option and
disclose that you made it. A helpful answer earns upvotes and stays up for
years; a link drop gets removed within the hour.

---

# Phase 5 — The one thing that needs code

### ☑ 19. The four content pages — done

*Built. Live at:*

| Page | The query it goes after |
|---|---|
| `/spotify-to-youtube` | play spotify playlist on youtube free |
| `/how-it-works` | music player without suggestions |
| `/faq` | the long-tail questions |
| `/download` | mehfil apk, playlist player android |

Each one is a separate document with its own title, description and canonical
URL, all four are linked from the homepage footer, and the sitemap now carries
five URLs instead of one.

### ☐ 20. Request indexing for each of them, by hand

*10 minutes, and it is the whole point of the four pages.*

A page in the sitemap joins a queue Google reads whenever it feels like it.
Requesting indexing puts it in a priority queue — this is the difference between
days and months, and it is the same step 5 that got the homepage in.

For **each** of the four URLs:

1. Paste the full URL into the search bar at the top of Search Console
   ("Inspect any URL") — e.g. `https://mehfilmusic.vercel.app/how-it-works`
2. Wait for the result, then click **Request Indexing**
3. Repeat for the next one

There is a daily quota of about ten of these, so four is comfortable. Then
resubmit `sitemap.xml` under **Sitemaps** so the new count is picked up.

### ☐ 21. Read the query report once it fills

*5 minutes, four days after step 20.*

Search Console → **Performance** → **Queries** is the only honest list of what
people actually type to reach you. What to look for:

- **Impressions but no clicks** — you are appearing and being passed over. The
  title or description for that page is the thing to change.
- **A query you did not expect** — that is a page worth writing. It beats
  guessing at keywords.
- **"mehfil music" with a position in the 30s or worse** — normal for a new
  site against a common word. It moves with links, not with edits.

---

## The one thing here that costs money

**Google Play Store — $25, once, for life.** You asked for free only, so this
sits outside the checklist. But it is the highest-leverage move available and
the app is already built and ready, so you should know what you are choosing
between.

Play Store search is where people actually look for a music app — nobody googles
"music player web app". It also gives you a `play.google.com` backlink, a second
listing that ranks in Google for your brand name, and background audio and
lock-screen control that no web page is permitted to do.

## And the part SEO cannot do

Your first hundred users will not come from Google. They will come from a Show
HN thread, or a reel that lands, or one friend sending a playlist link — and
that share loop already works properly.

Phase 1 is worth an hour of your evening because being absent from the index is
absurd. But the fastest thing you own is a video of several phones in a room
playing the same song in sync. Nothing else you have built looks that good in
fifteen seconds.

## Never do these

- **Buy links.** "1000 backlinks for $5" is the one mistake that is genuinely
  hard to recover from.
- **Stuff keywords.** The current title and description are honest and well
  written; turning them into keyword soup would actively lose you ranking.
- **Use auto-submit directory tools.** Hundreds of junk links overnight is a
  textbook spam signal.
- **Post identical text to many subreddits.** Shadowban, every link removed.
- **Fake reviews or testimonials.**
- **Re-verify Search Console daily.** It changes nothing. Crawling takes the
  time it takes.

---

## This week, in order

1. Steps 1–5 — Search Console: verify, submit sitemap, **Request Indexing**
2. Step 6 — Bing, imported from Search Console
3. Step 8 — the GitHub Website field *(10 seconds, permanent)*
4. Step 10 — portfolio and LinkedIn
5. Step 19 — ask me to build the content pages

Everything else follows from those.
