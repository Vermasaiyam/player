# Custom domain runbook

Everything needed to move Mehfil off `mehfilmusic.vercel.app`, and what breaks
when you do.

---

## ⛔ Read this before opening the is-a.dev PR

**is-a.dev will most likely reject Mehfil.** Not because of anything wrong with
the files — because of what the site *is*.

Their [Terms of Service](https://is-a.dev/terms) §3:

> Subdomains are intended solely for individuals, software developer groups and
> non-commercial projects **that are related to software development**.

And their PR template has a checkbox you must tick to be approved:

> - [ ] My website is **software development** related.
>   *We do not accept websites such as gaming, courses, AI agents/chatbots, etc.*

Mehfil is a consumer music player. It is not software-development related, and
it sits in the same category as the examples they name as refused. Ticking that
box would also conflict with ToS §2.4 ("provide accurate and truthful
information") and §4.6 ("impersonation and misrepresentation").

There is a second, independent risk: ToS §4.7 prohibits **infringing
third-party rights**. Mehfil resolves YouTube stream URLs and JioSaavn CDN
URLs directly. A reviewer may well read that as disqualifying on its own.

**This is the same wall as js.org**, which changed policy in March 2026 to
refuse anything without a direct JavaScript connection. The free
developer-subdomain services have all converged on "dev projects only", and a
music app is not one.

### What to do instead

| Option | Cost | Topic restriction | Verdict |
|---|---|---|---|
| **Stay on `mehfilmusic.vercel.app`** | free | none | **Best free option** |
| `mehfilmusic.in` / `.com` | ~₹500–900/yr | none | The real answer for a brand |
| `.eu.org` | free | none | Works, but weeks of review, and no nicer than the vercel.app |
| GitHub Student Pack → free `.me` | free for 1yr | none | Only if you are a student |
| `is-a.dev` | free | **dev projects only** | Likely denied |

Remember the thing that actually matters: **a free subdomain gives you no SEO
benefit.** `vercel.app`, `is-a.dev` and `eu.org` are all on the Public Suffix
List, so Google treats every subdomain as its own site with no inherited
authority. Changing to a free subdomain is a *branding* decision, not a ranking
one. The ranking levers are indexing and backlinks — see the SEO notes below.

If you want the domain to be a real asset you control and cannot have revoked
by a volunteer maintainer, buy one. It is the only option in that table that
gets you there.

---

## If you proceed with is-a.dev anyway

The files are already written and validated against merged precedent in the
registry (`domains/0xamit.json` and `domains/_vercel.0xamit.json`).

### Why there are two files

is-a.dev derives the DNS record name from the **filename** — see
[`dnsconfig.js`](https://github.com/is-a-dev/register/blob/main/dnsconfig.js),
which does `A(subdomainName, ...)` where `subdomainName` is the file's basename.
So:

| File | Publishes records at |
|---|---|
| `domains/mehfil.json` | `mehfil.is-a.dev` |
| `domains/_vercel.mehfil.json` | `_vercel.mehfil.is-a.dev` |

Vercel needs the TXT at `_vercel.mehfil.is-a.dev` specifically, which is why a
single file cannot do the job. 2,902 `_vercel.*.json` files already exist in the
registry — this is the normal, expected pattern, not a hack.

### The two files

`domains/mehfil.json` — serves the site:

```json
{
  "owner": {
    "username": "Vermasaiyam",
    "email": "vermasaiyam9@gmail.com"
  },
  "records": {
    "A": [
      "216.198.79.1"
    ]
  }
}
```

`domains/_vercel.mehfil.json` — proves ownership to Vercel:

```json
{
  "owner": {
    "username": "Vermasaiyam",
    "email": "vermasaiyam9@gmail.com"
  },
  "records": {
    "TXT": "vc-domain-verify=mehfil.is-a.dev,1f0fb78067a49f763e7c"
  }
}
```

Notes on the shape, all taken from merged files rather than invented:

- `TXT` is a **plain string**, not an array. (`A` *is* an array.)
- **Do not add `"proxied": true`.** Cloudflare proxying breaks Vercel's
  verification and its SSL issuance. Omit the key entirely.
- The A record `216.198.79.1` is what Vercel shows and what the registry
  overwhelmingly uses. A `CNAME` to `cname.vercel-dns.com` also works and
  survives a Vercel IP change without another PR — but it diverges from the
  common pattern, and on is-a.dev every correction costs another multi-day
  review, so matching precedent is the lower-risk choice.

### The verification token is not reusable

`1f0fb78067a49f763e7c` is tied to **this hostname in this Vercel project**. If
you remove and re-add the domain in Vercel, the token changes and the merged
file becomes wrong. So once the PR is open: **do not touch the domain in
Vercel.**

Delete the `musicmehfil.is-a.dev` entry from Vercel too — it has its own
different token (`24ec4450caa6064d2804`) and having both is just a way to
paste the wrong one.

### Raising the PR

```bash
# 1. Fork https://github.com/is-a-dev/register on GitHub, then:
cd register
git remote -v                      # confirm origin is YOUR fork
git checkout -b add-mehfil

# 2. The two files are already in domains/. Verify nothing else is staged:
git status --short
#   ?? domains/_vercel.mehfil.json
#   ?? domains/mehfil.json
#   ...and nothing else. Especially not this runbook.

git add domains/mehfil.json domains/_vercel.mehfil.json
git commit -m "Add mehfil.is-a.dev"
git push origin add-mehfil
```

Then open the PR against `is-a-dev/register:main`.

**Title:** `Add mehfil.is-a.dev`

**Description:** the template loads automatically. Rules from the template
itself, which are enforced by a bot:

- Tick every box as `[x]` — lowercase, no spaces inside the brackets
- **Do not delete or edit the HTML comments** — validation fails if you do
- Put your answers *between* the `_START` / `_END` markers

The website preview link must be your **existing** URL, not the is-a.dev one
you are applying for:

```
<!-- WEBSITE_PREVIEW_START -->
https://mehfilmusic.vercel.app
<!-- WEBSITE_PREVIEW_END -->
```

For purpose, describe it truthfully — and note that this is exactly where the
`SOFTWARE_RELATED` problem above becomes visible to the reviewer:

```
<!-- WEBSITE_PURPOSE_START -->
Mehfil is a free, open-source, non-commercial web app I built that plays a
playlist from start to finish on one quiet screen. Source:
https://github.com/Vermasaiyam/player
<!-- WEBSITE_PURPOSE_END -->
```

### Their rule about AI

> Do not use AI to generate your request, it **WILL** always get it wrong and
> will delay you getting a domain.

The files above were derived from merged registry files and validated to match
their structure exactly — but read them yourself before submitting, because you
are the one signing the checklist.

### After the PR merges

DNS publishes within a few minutes. Then:

```bash
dig +short mehfil.is-a.dev                      # expect 216.198.79.1
dig +short TXT _vercel.mehfil.is-a.dev          # expect the vc-domain-verify string
```

Vercel flips to **Valid Configuration** and issues SSL on its own.

---

## Switching the site over (any domain, not just is-a.dev)

### 1. Tell the app its new address

Vercel → Settings → Environment Variables:

```
NEXT_PUBLIC_SITE_URL = https://mehfil.is-a.dev
```

Then **redeploy**. This is not optional. `lib/site.ts` derives the canonical
tag, `sitemap.xml`, `og:url` and the whole JSON-LD graph from it. Left unset,
every one of them keeps naming `mehfilmusic.vercel.app` — which actively tells
Google "the real page is elsewhere", the single worst SEO state to be in.

### 2. Verify it took

```bash
curl -s https://mehfil.is-a.dev/sitemap.xml | grep loc
```

The `<loc>` must show the new host. If it still says vercel.app, the redeploy
did not pick up the variable.

### 3. Keep the old URL alive

Leave `mehfilmusic.vercel.app` attached in Vercel and set it to redirect to the
new domain. Every share link already in the wild keeps working. `mehfil-mu.vercel.app`
already redirects this way, so there is precedent in the project.

### 4. Fix the Android app — REQUIRED, or deep links break

`mehfilmusic.vercel.app` is hardcoded in two places that must agree:

| Where | What |
|---|---|
| `mehfil_app/android/app/src/main/AndroidManifest.xml` | the `autoVerify` App Links intent-filter host |
| `mehfil/public/.well-known/assetlinks.json` | must be served from the NEW host |

Android verifies App Links by fetching `https://<host>/.well-known/assetlinks.json`
and matching the app's signing fingerprints. Change the host without doing both
and shared links stop opening in the app — they fall back to the browser
silently, with no error to notice.

Add the new host as a second intent-filter rather than replacing the old one,
so links already shared keep opening in the app.

---

## SEO: what actually moves the needle

Current state, all verified against the live site:

| | |
|---|---|
| `HTTP 200`, no `noindex` | ✓ |
| `robots.txt` allows crawling | ✓ |
| `sitemap.xml` served | ✓ |
| canonical consolidating `?list=` share URLs | ✓ |
| JSON-LD: WebApplication, WebSite, FAQPage | ✓ |
| **Indexed by Google** | ✗ — this is the whole problem |

A `site:` search returns nothing. The markup is fine; nobody ever told Google
the site exists.

1. **Google Search Console** — verify, submit `sitemap.xml`, then **URL
   Inspection → Request Indexing**. Set `GOOGLE_SITE_VERIFICATION` in Vercel;
   the meta tag is already wired in `app/layout.tsx`. Indexing follows in 2–7
   days.
2. **Bing Webmaster Tools** — same, via `BING_SITE_VERIFICATION`. Also feeds
   DuckDuckGo and ChatGPT search.
3. **Backlinks** — the only lever Google has for judging a new site. Free:
   the GitHub repo's "Website" field and README, Show HN, r/SideProject,
   r/InternetIsBeautiful, Product Hunt, a dev.to post, Indie Hackers.

Do the domain change **before** requesting indexing. Nothing is indexed yet, so
moving now costs nothing; moving after means verifying and submitting twice and
discarding whatever authority had accumulated.

**Realistic targets.** "mehfil music" is contested — *mehfil* is a common word
used by restaurants, YouTube channels and other apps. The winnable queries are
the long tail, which the existing description already targets:

- `play spotify playlist on youtube free`
- `youtube playlist player without suggestions`
- `distraction free music player web`

One page can only rank for one cluster. More surface means real content pages
(`/spotify-to-youtube`, `/how-it-works`, a crawlable FAQ) — each a separate door
in.
