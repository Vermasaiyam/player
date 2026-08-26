# Getting found, on the vercel.app URL

Staying on `https://mehfilmusic.vercel.app`. Everything here is free.

---

## The diagnosis

Every technical check passes. I verified each of these against the live site:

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
| FAQ answers present in the HTML, not just JSON-LD | ✓ |
| Search Console verification wired to an env var | ✓ |
| **Indexed by Google** | **✗** |

**There is no technical SEO work left to do.** That is worth saying plainly,
because it means no amount of code changes will help from here. Three things are
actually holding you back, and all three are off-page:

1. **You are not in the index.** A `site:mehfilmusic.vercel.app` search returns
   nothing. Google has never been told the site exists. Nothing else on this
   page matters until this is fixed, and it is the easiest to fix.
2. **You have one page.** `app/page.tsx` is the only route. One URL can
   realistically rank for one cluster of queries. Competitors have hundreds of
   doors in; you have one.
3. **You have zero backlinks.** For a brand-new site with no history, links are
   essentially the only evidence Google has that you are real. Zero links means
   zero trust, and a domain on a shared host inherits none.

And one thing you cannot fix: **"mehfil music" is not a distinctive brand
name.** *Mehfil* is a common Urdu/Hindi word. You are competing with
restaurants, wedding bands, YouTube channels, TV shows and other apps, many with
years of history. You can win it eventually. Not in week one.

---

## Week 1 — get indexed. Do these in this order.

Nothing below this section matters until this is done.

### 1. Google Search Console (30 min, the single highest-value action)

1. [search.google.com/search-console](https://search.google.com/search-console) → **Add property** → **URL prefix** → `https://mehfilmusic.vercel.app`
2. Choose **HTML tag** verification. Copy the `content` value only — not the whole tag.
3. Vercel → Project → Settings → Environment Variables:
   ```
   GOOGLE_SITE_VERIFICATION = <that value>
   ```
4. **Redeploy.** The tag is already wired in `app/layout.tsx`; it only appears once the variable exists.
5. Confirm it is live before clicking verify:
   ```bash
   curl -s https://mehfilmusic.vercel.app | grep google-site-verification
   ```
6. Click **Verify** in Search Console.
7. **Sitemaps** → submit `sitemap.xml`
8. **URL Inspection** → paste the homepage URL → **Request Indexing**

Step 8 is the one people skip. It puts you in a priority crawl queue instead of
waiting to be discovered. Indexing typically follows in 2–7 days.

### 2. Bing Webmaster Tools (10 min)

Worth doing for a reason most people miss: Bing's index feeds **DuckDuckGo,
Ecosia, and ChatGPT search**. That is a real slice of traffic, and Bing indexes
new sites noticeably faster than Google.

[bing.com/webmasters](https://www.bing.com/webmasters) → you can **import
directly from Search Console**, which skips verification entirely. Otherwise set
`BING_SITE_VERIFICATION` the same way as above (it renders as `msvalidate.01`,
already wired).

Then submit the sitemap and use **Submit URLs** for the homepage.

### 3. Confirm it worked

After ~5 days, in Google:

```
site:mehfilmusic.vercel.app
```

- **Result appears** → you are indexed. Move to the backlinks section.
- **Nothing** → Search Console → **Pages** will say exactly why (Discovered but
  not crawled / Crawled but not indexed / Excluded). Send me the reason.

Then check where you actually stand:

```
mehfil music playlist player
"mehfilmusic.vercel.app"
```

---

## Week 2 onwards — backlinks

This is the whole game for a new site, and every one of these is free. Ordered
by value-per-effort.

### Do these today (20 minutes, permanent)

- **Your GitHub repo's "Website" field.** Open [github.com/Vermasaiyam/player](https://github.com/Vermasaiyam/player)
  → gear icon next to About → paste the URL. `github.com` is one of the
  highest-authority domains on the web. This is the best free link you will ever
  get and it takes ten seconds.
- **Repo README** — put the live link at the top, above the fold, with a
  screenshot. Also add repo **topics**: `music-player`, `nextjs`, `youtube-api`,
  `spotify`, `pwa`.
- **Your portfolio** — [saiyam05.vercel.app](https://saiyam05.vercel.app/)
  already exists and is already linked from your JSON-LD `author.sameAs`. Link
  *back* to Mehfil from it. Mutual links between your own properties are
  legitimate and they help Google build the entity graph around you.
- **LinkedIn** — the Featured section on your profile, plus the website field.
- **GitHub profile README** — pin the project.

### High-value launches (one shot each — prepare properly)

You get one good launch per platform. Screenshots and the first line matter more
than anything else.

- **Product Hunt** — schedule for 00:01 PST. Needs a 240×240 logo, a gallery,
  and a one-line pitch. A decent launch is a permanent high-authority link plus
  a traffic spike.
- **Show HN** on [news.ycombinator.com](https://news.ycombinator.com) — title
  format `Show HN: Mehfil – play any playlist start to finish, distraction-free`.
  Post 08:00–10:00 ET on a weekday. Be in the comments all day; that is what
  decides whether it moves.
- **Reddit** — read each sub's rules first, and post as a maker, not an ad:
  `r/SideProject`, `r/InternetIsBeautiful`, `r/webdev`, `r/reactjs`,
  `r/developersIndia`, `r/india`. Space them out over days.
- **Peerlist Launchpad** — strong for Indian developers, high acceptance.
- **Indie Hackers** — a "what I built and why" post.

### Steady, low-effort listings

Each is a real link. Do a few a week rather than all at once — a burst of new
links on a brand-new site looks unnatural.

- **AlternativeTo** — list Mehfil as an alternative to Spotify/YouTube Music.
  Genuinely good discovery traffic, not just a link.
- **SaaSHub**, **OpenAlternative**, **Toolify**, **There's An AI For That** (if applicable)
- **dev.to / Hashnode / Medium** — write the build story. Real technical
  content, and every one carries a followed link. Good angles you actually have:
  *"Why I stopped using the YouTube iframe on phones"*, *"Getting media keys to
  work on a web page"*, *"Syncing playback across devices with Firestore"*. That
  last one is a genuinely interesting post — the jam feature is not common.
- **Awesome-list PRs** — find `awesome-music`, `awesome-selfhosted`,
  `awesome-nextjs` and open a PR. Read contribution guidelines; a sloppy PR gets
  closed.
- **Answer real questions** on Reddit and Quora where someone is genuinely
  asking for what Mehfil does ("how do I play a Spotify playlist on YouTube",
  "music player without distractions"). Answer the question properly and mention
  the tool. Drive-by link drops get removed and can get you banned.

---

## The structural ceiling: you have one page

This is the biggest limit on how much traffic you can ever get, and the only one
that needs code.

One URL competes for one cluster of intent. Right now everything — the brand
name, "spotify to youtube", "distraction free player", "background playback" —
is crowded onto `/`, and they dilute each other.

The fix is real content pages, each targeting one thing someone actually types:

| Page | Query it targets | Why you can win it |
|---|---|---|
| `/spotify-to-youtube` | *play spotify playlist on youtube free* | High intent, low competition, and it is literally a feature you have |
| `/how-it-works` | *how to play a playlist without suggestions* | Explains the core idea |
| `/faq` | long-tail questions | Content already exists in `lib/faq.ts` — just needs its own crawlable route |
| `/download` | *mehfil apk*, *playlist player android* | Sends people to the Android app |

These are winnable because they are specific. "Mehfil music" is not, and
"music player" never will be.

**Say the word and I will build them.** They are static pages sharing the
existing layout, they add nothing to the client bundle, and they multiply your
sitemap by four. This is the highest-value code work left on the whole project.

---

## The honest part: SEO is not how this gets famous

Everything above is worth doing. But if the goal is *famous* rather than
*findable*, Google is not the lever for a consumer music app. Two channels will
outperform all of the above combined:

### 1. Ship the Android app to the Play Store — do this first

You have already built it. Publishing it gets you:

- **A discovery channel of its own.** Play Store search is where people look for
  a music app. Nobody Googles "music player web app".
- **A high-authority backlink** from `play.google.com`.
- **A second thing that ranks in Google.** Play listings rank for app-name
  queries, often above the developer's own site.
- **Retention nothing on the web can match** — background audio, lock screen,
  Android Auto, the voice-assistant integration we just built.

It costs $25 once, which is the only non-free thing in this document, and it is
the single highest-leverage move available to you. Everything is ready:
`assetlinks.json` is hosted, App Links are configured, Siri/Assistant/Bixby
work, and the release build is clean.

### 2. Short-form video

For a music app in India, one good reel will beat six months of SEO. What
demonstrates well in fifteen seconds:

- Paste a Spotify link → it plays instantly. That is the whole pitch, and it is
  visual.
- **The jam feature.** Several phones playing the same song in sync, in a room,
  is genuinely arresting on camera. Nothing else you have looks as good.
- Lock the phone, music keeps playing — the thing a web page cannot do.
- Voice: "Hey Google, play Tum Se Hi on Mehfil."

Post to Instagram Reels, YouTube Shorts, and X. Put the URL in the bio, not in
the caption. Every video is also a backlink.

### 3. Word of mouth is already built in

The share feature is your real growth loop, and it already works: a shared
playlist link opens the exact playlist, and opens directly in the app for anyone
who has it installed. Every listener who shares a playlist is doing distribution
for you. Get the first hundred users and that compounds; SEO will not get you
those hundred.

---

## What not to do

Each of these is worse than doing nothing.

- **Never buy links** or use "1000 backlinks for $5" services. This is the one
  mistake that is genuinely hard to recover from.
- **Never stuff keywords.** The current title and description are honest and
  well-written; making them keyword soup would actively hurt.
- **Do not blast auto-directory submitters.** Hundreds of junk links overnight
  on a brand-new site is a textbook spam signal.
- **Do not post the same text to twenty subreddits.** You will be shadowbanned
  and the links removed.
- **Do not fake reviews or testimonials.**
- **Do not re-verify or re-submit Search Console daily.** It changes nothing.
  Crawling takes the time it takes.

---

## Realistic timeline

| When | What to expect |
|---|---|
| Days 2–7 | Indexed. `site:` query returns the homepage. |
| Week 2 | Ranking for `mehfilmusic`, and for long-tail phrases nobody else targets. |
| Month 1–2 | Page 1 for specific queries like *play spotify playlist on youtube free* — **if** the content pages exist. |
| Month 3–6 | Competitive for "mehfil music", depending entirely on backlinks. |
| Never, from SEO alone | Top for "music player". Do not aim here. |

**The first real users will not come from Google.** They come from a Show HN
comment thread, a reel that lands, or one friend sharing a playlist. SEO
compounds slowly in the background while those bring the actual people.

---

## This week, in order

1. Search Console: verify → submit sitemap → **Request Indexing**
2. Bing Webmaster Tools: import from Search Console
3. GitHub repo Website field + README link + topics *(10 minutes, permanent)*
4. Link Mehfil from your portfolio and LinkedIn
5. Ask me to build the four content pages
6. Start the Play Store listing

Everything else follows from those.
