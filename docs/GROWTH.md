# Getting Mehfil found — the free checklist

Staying on `https://mehfilmusic.vercel.app`. Every step here is free of charge,
in the order it has to happen. Tick them off as you go.

## Where you are right now

**Last updated: 27 August 2026.** Phase 1 is done — the site is verified in
Search Console and the homepage is in Google's index. Phase 5 is done — the four
content pages are built and live. What is left is off-page, and none of it needs
code.

| | |
|---|---|
| In Google's index | ✓ homepage, confirmed by `site:mehfilmusic.vercel.app` |
| Pages live | 5 — the player and four content pages |
| Sitemap | 5 URLs, served and valid |
| Search Console | verified, reporting |
| Bing | not done — step 6 |
| Backlinks | still essentially zero — Phase 2 |

**Do these four things next, in this order:** step 20 (request indexing for the
four new pages), step 4 again (resubmit the sitemap so it reads 5 URLs), step 6
(Bing), step 8 (the GitHub Website field). The full ordered list is at the
bottom under [Next, in order](#next-in-order).

---

## The diagnosis

The original diagnosis, kept because the reasoning still holds — with the two
items that have since been fixed struck through. Verified against the live site:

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
| A separate document per query, not one URL for all of them | ✓ *(step 19)* |
| Each content page canonicalising to itself, not to `/` | ✓ *(step 19)* |
| **Indexed by Google** | **✓ homepage** — the four new pages are pending step 20 |

**There is no technical SEO work left**, which is worth saying plainly: no code
change will help from here. Of the three things that were holding the site back,
two are now fixed and the third is the only one that matters.

1. ~~**Not in the index.**~~ Fixed. `site:mehfilmusic.vercel.app` returns the
   homepage, with the correct title and description.
2. ~~**One page.**~~ Fixed in step 19. Four content pages now exist, each aimed
   at one phrase, so they no longer compete with the brand name on a single URL.
3. **Zero backlinks.** Still true, and now the whole game. For a new site with no
   history, links are essentially the only evidence Google has that it is real —
   which makes Phase 2 and Phase 3, not more code, the thing that moves ranking
   from here.

One thing you cannot fix: **"mehfil music" is not a distinctive name.** *Mehfil*
is a common Urdu/Hindi word — you are up against restaurants, wedding bands,
YouTube channels and TV shows with years of history. Winnable eventually, not in
week one.

---

# Phase 1 — Get into the index

**Done, except Bing (step 6), and step 4 needs one more submission.** Kept in
full: the reasoning is on record, and it is what you would follow again for a
custom domain, which counts as a separate property.

The original note still holds — a backlink pointing at a page Google has never
crawled is worth nothing, which is why this came first.

### ☑ 1. Add the site to Google Search Console — done

*15 minutes. The highest-value action in this document.*

**Already done** — the property exists and is verified. Kept here so the
reasoning is on record, and in case the property ever has to be recreated.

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

### ☑ 2. Put that value into Vercel and redeploy — done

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

### ☑ 3. Confirm the tag is live, then click Verify — done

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

**Confirmed live:** the tag renders on production, and the property is verified.
Nothing to redo here unless the Vercel environment variable is ever removed.

### ◐ 4. Submit the sitemap — done once, **do it again now**

*2 minutes.* It was submitted when the site had one URL. The sitemap now has
five, and Google will not notice until it is resubmitted.

```
Search Console → left sidebar → Sitemaps
```

The field already shows your domain as a prefix. Type just:

```
sitemap.xml
```

Submit. Status should read **Success** with **5 discovered URLs** — the player
and the four content pages.

### ☑ 5. Request indexing by hand — done for the homepage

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

**Done for the homepage, which worked** — it is in the index. The four content
pages built in step 19 each need the same treatment: that is step 20.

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

### ☑ 7. Check back in five days — done, you are in

`site:mehfilmusic.vercel.app` returns the homepage, with the real title and
description rather than a Vercel default. That is the gate cleared: everything
in Phase 2 onwards now counts for something.

**One page indexed is not the same as ranking**, and the two are worth keeping
apart in your head. Being in the index means you are *eligible* to appear.
Where you appear for a given phrase is decided by everything in Phase 2 and 3.

Re-run the same search whenever you want a count. Once step 20 has gone through
it should return five results rather than one. If a page you submitted is still
missing after a week, Search Console → **Pages** tells you why:

| Status | Meaning |
|---|---|
| Discovered — currently not indexed | Google knows, has not crawled yet. Wait. |
| Crawled — currently not indexed | Crawled and judged not worth indexing. Backlinks (Phase 2) are the cure, not edits to the page. |
| Excluded by 'noindex' | Should be impossible here — tell me if you see it. |

---

# Phase 2 — Permanent free links

**Nothing here is done yet, and this is now the most valuable phase in the
document.** Backlinks are the only one of the three original problems still
standing. Twenty minutes, once, and they stay forever.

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

# Phase 5 — The one thing that needed code

**Built and live.** Steps 20 and 21 are yours, and step 20 is the most useful
thing you can do today.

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

**Checked on production after deploying:**

| Check | State |
|---|---|
| All four return `HTTP 200` | ✓ |
| Each canonical points at itself, not at `/` | ✓ |
| `sitemap.xml` lists 5 URLs | ✓ |
| All four linked from the homepage footer | ✓ |
| One `<h1>` per page, plus BreadcrumbList | ✓ |
| FAQPage markup only where the answers are visible | ✓ |
| Fits a 390px phone with no sideways scroll | ✓ |

The canonical row is the one that mattered: the player deliberately
canonicalises every `?list=` share URL onto `/`, and a content page that
inherited that would have been indexed *as the homepage* and ranked for
nothing, while looking completely finished. A test now fails if that breaks.

Two things worth knowing about these pages, for later:

- **They are why the app's offline shell was fixed.** The service worker had
  been caching every page you visited as the offline homepage. Harmless with one
  route; with five it meant an offline launch could open the FAQ instead of the
  player.
- **Adding a fifth page is one file.** Everything — sitemap, footer links,
  canonical, breadcrumbs — follows from a single entry in `lib/pages.ts`.

### ☐ 20. Request indexing for each of them, by hand

*10 minutes, and it is the whole point of the four pages.*

A page in the sitemap joins a queue Google reads whenever it feels like it.
Requesting indexing puts it in a priority queue — this is the difference between
days and months, and it is the same step 5 that got the homepage in.

For **each** of these five URLs — the four new pages, and the homepage again
because its footer changed and that is how Google reaches the other four:

```
https://mehfilmusic.vercel.app/spotify-to-youtube
https://mehfilmusic.vercel.app/how-it-works
https://mehfilmusic.vercel.app/faq
https://mehfilmusic.vercel.app/download
https://mehfilmusic.vercel.app/
```

1. Paste one full URL into the bar at the very top of Search Console
   ("Inspect any URL")
2. Wait for the live test — about a minute — then click **Request Indexing**
3. Repeat with the next URL

There is a daily quota of roughly ten, so five is comfortable. It is normal for
the result to say "URL is not on Google" before you submit; that is what you are
fixing.

Then resubmit `sitemap.xml` under **Sitemaps** (step 4) so the discovered count
goes from 1 to 5.

**Expect 2–7 days** for these to appear. Re-running
`site:mehfilmusic.vercel.app` is the check.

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

## Next, in order

Phase 1 and Phase 5 are done. This is what is actually left, shortest first.

### Today — about 25 minutes

| | Step | Why now |
|---|---|---|
| 1 | **Step 20** — request indexing for the four new pages + the homepage | The pages are live but unknown to Google. This is the priority queue rather than the "whenever we feel like it" queue. |
| 2 | **Step 4 again** — resubmit `sitemap.xml` | It still reads 1 discovered URL. It should read 5. |
| 3 | **Step 8** — the GitHub repo Website field and Topics | 10 seconds, and `github.com` is the highest-authority free link you will ever get. |
| 4 | **Step 6** — Bing, imported from Search Console | Feeds DuckDuckGo, Ecosia and ChatGPT search, and indexes new sites faster than Google. Often where you appear first. |

### This week

| | Step | Why |
|---|---|---|
| 5 | **Step 10** — link it from your portfolio, GitHub profile, LinkedIn | Backlinks are now the only thing holding ranking back. Start with the ones you own outright. |
| 6 | **Step 9** — a screenshot or GIF at the top of the README | Decides whether anyone who lands on the repo reads on. |

### Four days after step 20

| | Step | Why |
|---|---|---|
| 7 | **Step 21** — read Performance → Queries | The only honest list of what people type to reach you. Worth more than any keyword guess, including mine. |

### Then, one at a time

Phase 3 (Show HN, Product Hunt, Reddit, Peerlist) and Phase 4 (AlternativeTo, a
technical post, directories, answering real questions). One per platform, spaced
out — these are the ones that actually move "mehfil music", and they are worth
preparing properly rather than rushing.

**What not to bother with:** more code. Every technical check passes, and
nothing in the site's markup is what is holding it back now.
