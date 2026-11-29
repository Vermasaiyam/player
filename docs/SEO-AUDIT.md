# The 20-point SEO list, checked against Mehfil (29 Nov 2026)

Checked on the live site with `curl`, not from memory.

| # | Fix | Status |
|---|-----|--------|
| 1 | Server-side rendering | Done — the home page and every content page arrive as full HTML (84 KB, one `<h1>`). |
| 2 | Sitemap | Done — `/sitemap.xml` lists 7 pages. |
| 3 | Search Console | Done by you. |
| 4 | Unblock Googlebot | Done — `robots.txt` allows `/`, blocks only `/api/`; AI crawlers allowed by name. |
| 5 | Delete noindex | Done — only `/spotlight` and the screen links (`/recap` …) are noindex, on purpose (ads, redirects). |
| 6 | Redirect chains | None — every page answers 200 directly, 0 redirects. |
| 7 | Fix 404s | Done — unknown paths return a real 404. |
| 8 | Canonical tags | Done on every page. |
| 9 | Meta descriptions | Done. |
| 10 | One H1 per page | Done. |
| 11 | FAQ schema | Done on `/faq`. |
| 12 | Breadcrumbs | Done on the 4 content pages. |
| 13 | Link orphan pages | Done — the footer links every page. |
| 14 | Alt text | Done — the one home image has alt. |
| 15 | WebP | Done — covers are `.webp`. |
| 16–17 | Layout shift, speed | Fast: home answers in ~0.5 s. Run PageSpeed Insights once on the live URL to confirm the mobile score. |
| 18 | Remove AI content | Text is specific to the product, not filler. |
| 19 | Author bio | Author and links are in the page data (Person → Saiyam Verma). |
| 20 | Backlinks | **Not done — this is what is missing.** |
| new | Brand + Android app data | Added today: `Organization` (logo, links) and `MobileApplication` (the Android app) in the page data. |

## Why it still does not come first for "Mehfil"
1. **The word is generic.** "Mehfil" is a restaurant, an event, a film and a
   hundred small businesses. Nobody can promise first place for one common
   word. The product is called **Mehfil Music**, so that is the name the page
   title, the site name and the page data now carry; the winnable searches are
   "Mehfil Music", "Mehfil Music app" and "Mehfil Music player".
2. **`vercel.app` is a shared address.** Google trusts a name you own far more
   than a subdomain of someone else's. A custom domain (see `DOMAIN.md`) is the
   single biggest free-to-cheap lever, around ₹700–900 a year.
3. **No other site links to it yet.** Search engines rank by who vouches for
   you. Every unticked item in `GROWTH.md` (GitHub website field, README, Bing,
   Product Hunt, Reddit, directories) is a link that counts.
4. **New sites take weeks.** Indexing happens in days; ranking takes weeks to
   months and moves with links.

## Do these, in this order
1. Buy a custom domain, connect it in Vercel, set `NEXT_PUBLIC_SITE_URL`.
2. Tick the open items in `GROWTH.md`, starting with the ones that take minutes
   (Bing Webmaster, GitHub website field, README top, AlternativeTo).
3. In Search Console, request indexing for each content page, then read the
   query report after two weeks to see which phrases it already appears for.
