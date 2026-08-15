# Turning on background playback for phones

By default Mehfil plays through YouTube's embedded player, which **stops music
when a phone is backgrounded or its screen is off** — that is a YouTube Premium
feature, enforced inside their player, and no website can switch it off.

To get true background playback you run a small **audio-extraction service**
(cobalt) on a server you control, and tell Mehfil to use it. Then imported
playlists and mixes play as real audio, which a phone keeps playing with the
screen closed — lock-screen controls and all.

## Read this before you start

Running cobalt against YouTube is **your decision and your risk**:

- It is **against YouTube's Terms of Service.**
- Your server's IP can get **rate-limited or blocked** by YouTube.
- It **breaks whenever YouTube changes things** — you will occasionally have to
  update cobalt.
- Mehfil itself extracts nothing. It only forwards to the service you run and
  falls back to the embed when the service is off or a track can't be fetched.

If any of that is not acceptable, don't do this — the app works fine without it.

## What you need

1. A small **Linux server (VPS)** — the cheapest tier at Hetzner, DigitalOcean,
   Contabo, etc. (~₹300–500/month) is plenty.
2. A **domain or subdomain** you can point at that server, e.g.
   `cobalt.yoursite.com`. HTTPS is required (Mehfil is HTTPS, and a browser will
   not play http audio on an https page), and the steps below get you a free
   certificate automatically.
3. Access to your **Vercel project settings** (where Mehfil is deployed).

Total time: about 30–40 minutes the first time.

---

## Step 1 — Get a server and log in

Create the cheapest Ubuntu (22.04 or 24.04) server your provider offers. They
email you an IP address and a root password (or you add an SSH key). From your
laptop terminal:

```bash
ssh root@YOUR_SERVER_IP
```

Everything below runs on the server, in that SSH session.

## Step 2 — Install Docker

Docker runs cobalt in a container so you don't install anything by hand:

```bash
curl -fsSL https://get.docker.com | sh
```

Check it worked:

```bash
docker --version
```

You should see a version number.

## Step 3 — Point your domain at the server

In your domain registrar's DNS settings, add an **A record**:

- **Name/Host:** `cobalt` (this makes `cobalt.yoursite.com`)
- **Value/Points to:** `YOUR_SERVER_IP`
- **TTL:** default is fine

DNS can take a few minutes to an hour to take effect. You can carry on with the
next step meanwhile.

## Step 4 — Create the cobalt configuration

On the server, make a folder and a compose file:

```bash
mkdir -p ~/cobalt && cd ~/cobalt
nano docker-compose.yml
```

Paste this in, changing **only** the two lines marked `# CHANGE`:

```yaml
services:
  cobalt-api:
    image: ghcr.io/imputnet/cobalt:10
    init: true
    read_only: true
    restart: unless-stopped
    container_name: cobalt-api
    environment:
      API_URL: "https://cobalt.yoursite.com/"   # CHANGE to your domain, keep the trailing slash
      # A YouTube session server helps avoid "confirm you're not a bot".
      # See the cobalt docs link at the bottom — some setups need it, some don't.
    labels:
      - com.centurylinklabs.watchtower.scope=cobalt
    depends_on:
      - cobalt-caddy

  # Caddy gives you automatic, free HTTPS — no certificates to manage.
  cobalt-caddy:
    image: caddy:2
    restart: unless-stopped
    container_name: cobalt-caddy
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile
      - caddy_data:/data
      - caddy_config:/config

volumes:
  caddy_data:
  caddy_config:
```

Save and exit (`Ctrl+O`, `Enter`, `Ctrl+X`).

Now the Caddy file that connects your domain to cobalt:

```bash
nano Caddyfile
```

Paste this, again changing the domain:

```
cobalt.yoursite.com {          # CHANGE to your domain
    reverse_proxy cobalt-api:9000
}
```

Save and exit.

## Step 5 — Start it

```bash
docker compose up -d
```

Give it a minute (Caddy is fetching your HTTPS certificate). Check both
containers are running:

```bash
docker compose ps
```

Both should say `running`. If Caddy keeps restarting, your DNS (Step 3) has not
taken effect yet — wait and run `docker compose up -d` again.

## Step 6 — Test the service directly

From anywhere (your laptop or the server):

```bash
curl -X POST https://cobalt.yoursite.com/ \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json' \
  -d '{"url":"https://www.youtube.com/watch?v=jNQXAC9IVRw","downloadMode":"audio"}'
```

A working service replies with something like:

```json
{ "status": "tunnel", "url": "https://cobalt.yoursite.com/tunnel?id=..." }
```

If you see that, extraction works. If you instead get an error mentioning
YouTube or "bot", cobalt needs its YouTube session helper — see the cobalt docs
linked at the bottom; this is a cobalt setting, not a Mehfil one.

## Step 7 — Tell Mehfil to use it

In **Vercel → your Mehfil project → Settings → Environment Variables**, add:

| Name | Value |
| --- | --- |
| `STREAM_ENDPOINT` | `https://cobalt.yoursite.com` |
| `NEXT_PUBLIC_STREAM_ENABLED` | `1` |
| `STREAM_API_KEY` | *(leave empty unless your cobalt requires a key)* |

Set them for **Production** (and Preview if you use it).

## Step 8 — Redeploy and test

In Vercel → Deployments → the latest one → **Redeploy** (env vars only apply to
a fresh build).

Then, on your phone:

1. Wait ~2 minutes, then **close the Mehfil tab completely** and open the site
   fresh.
2. Play an imported (Spotify/JioSaavn/etc.) playlist or a YouTube mix.
3. Lock the screen, or switch to another app.

The music should **keep playing**, with controls on your lock screen.

---

## If something's off

- **Music still stops in the background.** Confirm all three env vars are set
  and that you redeployed. Open the site with `?debug` on the end of the URL: if
  the playback log never shows an `<audio>` element, `NEXT_PUBLIC_STREAM_ENABLED`
  didn't take — check the spelling and the redeploy.
- **Songs skip immediately / nothing plays.** Test Step 6 again. If cobalt
  errors on YouTube, it needs its session helper (cobalt docs). If Step 6 works
  but Mehfil skips, send me the response of
  `https://your-mehfil-site/api/stream?v=jNQXAC9IVRw` and I'll read it.
- **Regular YouTube playlists** (not imports/mixes) still use the embed on
  purpose, so those keep YouTube's background behaviour. Imports and mixes are
  what switch to real audio.
- **It worked, then broke weeks later.** YouTube changed something; update
  cobalt: `cd ~/cobalt && docker compose pull && docker compose up -d`.

## Authoritative source

cobalt's own setup docs are the source of truth and change over time,
especially the YouTube session/token piece:
<https://github.com/imputnet/cobalt/blob/main/docs/run-an-instance.md>
