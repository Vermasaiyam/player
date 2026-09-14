/**
 * The Spotify-style share CARD, drawn on a canvas — the web twin of the app's
 * `_ShareCard`. A cover, the name, the owner, the first songs and the MEHFIL
 * wordmark, rendered to a PNG the OS share sheet can hand to WhatsApp, Stories,
 * anywhere.
 *
 * Canvas, not a DOM-to-image library: the whole app is `next`/`react`/`zustand`
 * and stays that way (CLAUDE.md). The one thing that makes this possible is that
 * YouTube thumbnails send `Access-Control-Allow-Origin: *`, so with
 * `crossOrigin='anonymous'` they draw onto the canvas without tainting it — and
 * `toBlob` then succeeds. A thumbnail that fails to load just leaves its tile
 * blank; the card still renders.
 */

export type ShareCardSong = { id?: string; title?: string; artist?: string };

export type ShareCardSpec = {
  kind: 'playlist' | 'song' | 'app' | 'jam' | 'playlists' | 'story';
  title: string;
  subtitle: string;
  /** Cover art url (already resolved), or null to draw the gradient tile. */
  cover: string | null;
  songs: ShareCardSong[];
  footer: string;
  /** A jam QR as a data-URL (from a QRCodeCanvas), baked into the card so the
   *  shared image is join-by-scan. Only set for jam shares. */
  qr?: string | null;
};

const W = 320; // logical width; the app card is 320 too
const PAD = 18;
const S = 3; // pixel ratio — crisp on retina and big enough for Stories

const thumb = (id?: string) => (id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : null);

// The Mehfil logo, drawn as a small tile before the MEHFIL wordmark on every
// card and story so the brand mark is always present.
const LOGO = '/icon-512.png';

function loadImage(url: string | null): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    // Load under a DISTINCT url from the plain <img> thumbnails. The service
    // worker caches those as OPAQUE (no-cors) responses; matched against this
    // crossOrigin (cors) request, an opaque response fails the CORS read and the
    // tile draws blank — every card came out all-gradient. A cors-mode request
    // to a key the opaque cache doesn't hold gets its own cors-cached copy the
    // canvas can actually read. YouTube ignores the extra param.
    img.src = url + (url.includes('?') ? '&' : '?') + 'cors=1';
  });
}

/** Load a same-origin image (a data: URL) without the CORS/param mangling
 *  loadImage does for cross-origin thumbnails — used for the baked-in jam QR. */
function loadPlain(url: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** A rounded rectangle path (ctx.roundRect isn't in every engine we support). */
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Draw an image cropped to a centred square inside a rounded box. */
function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  size: number,
) {
  ctx.save();
  roundRect(ctx, x, y, size, size, 8);
  ctx.clip();
  if (img) {
    const side = Math.min(img.width, img.height);
    ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, x, y, size, size);
  } else {
    const g = ctx.createLinearGradient(x, y, x + size, y + size);
    g.addColorStop(0, '#3a2f6a');
    g.addColorStop(1, '#1a1530');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, size, size);
  }
  ctx.restore();
}

function ellipsize(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

/**
 * Render the card and return a PNG blob plus a data URL (for an on-screen
 * preview). Returns null if the canvas can't be exported (e.g. a tainted
 * canvas, which shouldn't happen given the CORS note above).
 */
export async function renderShareCard(spec: ShareCardSpec): Promise<{ blob: Blob; url: string } | null> {
  // Best-effort: the app's font, so the card matches the site.
  try {
    await (document as Document & { fonts?: FontFaceSet }).fonts?.ready;
  } catch {
    /* fonts API missing — the fallback stack is fine */
  }

  // A 9:16 story image draws on its own canvas (the square card's W is fixed).
  if (spec.kind === 'story') return renderStory(spec);

  const isSong = spec.kind === 'song';
  const isApp = spec.kind === 'app';
  const isJam = spec.kind === 'jam';
  const rows = isApp || isJam || isSong ? [] : spec.songs.slice(0, 4);
  const covers = await Promise.all([
    loadImage(spec.cover),
    loadImage(LOGO), // the wordmark's logo tile
    ...rows.map((s) => loadImage(thumb(s.id))),
  ]);
  const [heroImg, logoImg, ...rowImgs] = covers;

  // Height depends on the kind and how many songs there are.
  let H: number;
  if (isJam) H = 342; // wordmark + tagline + QR (170) + code + caption
  else if (isApp) H = 250; // room for the logo hero above the wordmark
  else if (isSong) H = PAD + 150 + 16 + 30 + 8 + 20 + 18 + 20 + PAD;
  else H = PAD + 96 + (rows.length ? 16 + rows.length * 44 : 0) + 18 + 20 + PAD;

  const canvas = document.createElement('canvas');
  canvas.width = W * S;
  canvas.height = Math.round(H) * S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(S, S);
  ctx.textBaseline = 'alphabetic';

  // Background — the app's deep indigo card.
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#2A2350');
  bg.addColorStop(1, '#120E20');
  roundRect(ctx, 0, 0, W, H, 18);
  ctx.fillStyle = bg;
  ctx.fill();

  const gold = '#C8A24A';
  const white = '#FFFFFF';
  const dim = 'rgba(255,255,255,0.72)';

  if (isApp || isJam) {
    // A brand card. The app card is the wordmark + a line about Mehfil; the jam
    // card is the wordmark + the big room code to join.
    ctx.textAlign = 'center';
    ctx.fillStyle = gold;
    if (isJam) {
      ctx.font = '700 20px Montserrat, system-ui, sans-serif';
      try {
        ctx.letterSpacing = '3px';
      } catch {
        /* noop */
      }
      // Logo tile + wordmark, centred as one lockup.
      const mark = 22;
      const gap = 8;
      const wordW = ctx.measureText('MEHFIL').width;
      const startX = (W - (mark + gap + wordW)) / 2;
      if (logoImg) drawCover(ctx, logoImg, startX, 44 - mark + 3, mark);
      ctx.textAlign = 'left';
      ctx.fillText('MEHFIL', startX + mark + gap, 44);
      ctx.textAlign = 'center';
      try {
        ctx.letterSpacing = '0px';
      } catch {
        /* noop */
      }
      ctx.fillStyle = white;
      ctx.font = '500 13px system-ui, sans-serif';
      ctx.fillText('Listen together — join my jam', W / 2, 70);
      // The QR in the middle, on a white tile so it scans; the code goes BELOW.
      const qrImg = await loadPlain(spec.qr);
      const box = 170;
      const qz = 9; // quiet zone inside the white tile
      const boxX = (W - box) / 2;
      const boxY = 86;
      roundRect(ctx, boxX, boxY, box, box, 12);
      ctx.fillStyle = white;
      ctx.fill();
      if (qrImg) ctx.drawImage(qrImg, boxX + qz, boxY + qz, box - qz * 2, box - qz * 2);
      ctx.fillStyle = gold;
      ctx.font = '800 42px Montserrat, system-ui, sans-serif';
      try {
        ctx.letterSpacing = '6px';
      } catch {
        /* noop */
      }
      ctx.fillText(spec.title, W / 2 + 3, boxY + box + 44);
      try {
        ctx.letterSpacing = '0px';
      } catch {
        /* noop */
      }
      ctx.fillStyle = dim;
      ctx.font = '400 12px system-ui, sans-serif';
      ctx.fillText(spec.subtitle, W / 2, boxY + box + 44 + 22);
      return exportCanvas(canvas);
    }
    // The Mehfil logo as the hero — a rounded tile whose dark ground blends into
    // the card gradient. drawCover clips it to a rounded square and falls back to
    // a gradient tile if the asset can't be read.
    const logo = 76;
    drawCover(ctx, heroImg, (W - logo) / 2, 22, logo);
    ctx.textAlign = 'center';
    ctx.fillStyle = gold;
    ctx.font = '700 34px Montserrat, system-ui, sans-serif';
    try {
      ctx.letterSpacing = '4px';
    } catch {
      /* older engine */
    }
    ctx.fillText('MEHFIL', W / 2, 138);
    try {
      ctx.letterSpacing = '0px';
    } catch {
      /* noop */
    }
    ctx.fillStyle = white;
    ctx.font = '600 15px Montserrat, system-ui, sans-serif';
    ctx.fillText('A quieter way to listen.', W / 2, 168);
    ctx.fillStyle = dim;
    ctx.font = '400 12px system-ui, sans-serif';
    ctx.fillText('Paste a playlist. Press play. No feed,', W / 2, 196);
    ctx.fillText('no account, no next-video roulette.', W / 2, 214);
    return exportCanvas(canvas);
  }

  if (isSong) {
    // One big cover, centred, the song and artist under it.
    const size = 150;
    drawCover(ctx, heroImg, (W - size) / 2, PAD, size);
    ctx.textAlign = 'center';
    ctx.fillStyle = white;
    ctx.font = '800 20px Montserrat, system-ui, sans-serif';
    ctx.fillText(ellipsize(ctx, spec.title, W - PAD * 2), W / 2, PAD + size + 30);
    ctx.fillStyle = dim;
    ctx.font = '500 13px system-ui, sans-serif';
    ctx.fillText(ellipsize(ctx, spec.subtitle, W - PAD * 2), W / 2, PAD + size + 30 + 22);
    drawFooter(ctx, gold, white, dim, H, spec.footer, logoImg);
    return exportCanvas(canvas);
  }

  // Playlist: cover top-left, name + owner beside it, then the first songs.
  drawCover(ctx, heroImg, PAD, PAD, 96);
  const tx = PAD + 96 + 14;
  const tw = W - tx - PAD;
  ctx.textAlign = 'left';
  ctx.fillStyle = white;
  ctx.font = '800 21px Montserrat, system-ui, sans-serif';
  ctx.fillText(ellipsize(ctx, spec.title, tw), tx, PAD + 26);
  ctx.fillStyle = dim;
  ctx.font = '500 12.5px system-ui, sans-serif';
  ctx.fillText(ellipsize(ctx, spec.subtitle, tw), tx, PAD + 50);

  let y = PAD + 96 + 16;
  for (let i = 0; i < rows.length; i++) {
    drawCover(ctx, rowImgs[i] ?? null, PAD, y, 36);
    const rx = PAD + 36 + 10;
    const rw = W - rx - PAD;
    ctx.fillStyle = white;
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(ellipsize(ctx, rows[i].title ?? 'Loading…', rw), rx, y + 15);
    const artist = rows[i].artist ?? '';
    if (artist) {
      ctx.fillStyle = dim;
      ctx.font = '400 11px system-ui, sans-serif';
      ctx.fillText(ellipsize(ctx, artist, rw), rx, y + 30);
    }
    y += 44;
  }

  drawFooter(ctx, gold, white, dim, H, spec.footer, logoImg);
  return exportCanvas(canvas);
}

/**
 * A 9:16 story card (Instagram / WhatsApp status) — full-bleed indigo, a big
 * centred cover, the song and artist, the wordmark near the bottom. Same MEHFIL
 * look as the square card, sized 360×640 → 1080×1920 at 3×.
 */
async function renderStory(spec: ShareCardSpec): Promise<{ blob: Blob; url: string } | null> {
  const SW = 360;
  const SH = 640;
  const [hero, logo] = await Promise.all([loadImage(spec.cover), loadImage(LOGO)]);

  const canvas = document.createElement('canvas');
  canvas.width = SW * S;
  canvas.height = SH * S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(S, S);
  ctx.textBaseline = 'alphabetic';

  const bg = ctx.createLinearGradient(0, 0, 0, SH);
  bg.addColorStop(0, '#2A2350');
  bg.addColorStop(1, '#120E20');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, SW, SH);

  const gold = '#C8A24A';
  const white = '#FFFFFF';
  const dim = 'rgba(255,255,255,0.72)';

  const size = 250;
  // A jam story leads with the QR (on a white tile) instead of a cover, so the
  // code below it is join-by-scan; every other story keeps its big cover.
  const qrImg = await loadPlain(spec.qr);
  if (qrImg) {
    const qz = 14;
    const bx = (SW - size) / 2;
    const by = 150;
    roundRect(ctx, bx, by, size, size, 20);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.drawImage(qrImg, bx + qz, by + qz, size - qz * 2, size - qz * 2);
  } else {
    drawCover(ctx, hero, (SW - size) / 2, 150, size);
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = white;
  ctx.font = '800 26px Montserrat, system-ui, sans-serif';
  ctx.fillText(ellipsize(ctx, spec.title, SW - 48), SW / 2, 150 + size + 44);
  if (spec.subtitle) {
    ctx.fillStyle = dim;
    ctx.font = '500 15px system-ui, sans-serif';
    ctx.fillText(ellipsize(ctx, spec.subtitle, SW - 48), SW / 2, 150 + size + 44 + 26);
  }

  ctx.fillStyle = gold;
  ctx.font = '800 18px Montserrat, system-ui, sans-serif';
  try {
    ctx.letterSpacing = '3px';
  } catch {
    /* older engine */
  }
  // Logo tile, then the wordmark beside it — centred as one lockup.
  const mark = 20;
  const gap = 8;
  const wordW = ctx.measureText('MEHFIL').width;
  const startX = (SW - (mark + gap + wordW)) / 2;
  if (logo) drawCover(ctx, logo, startX, SH - 60 - mark + 3, mark);
  ctx.textAlign = 'left';
  ctx.fillText('MEHFIL', startX + mark + gap, SH - 60);
  try {
    ctx.letterSpacing = '0px';
  } catch {
    /* noop */
  }
  ctx.textAlign = 'center';
  // Footer line only when the spec has one — a brand/jam card (empty footer)
  // shows just the wordmark, not a stray "Now playing".
  if (spec.footer) {
    ctx.fillStyle = dim;
    ctx.font = '400 12px system-ui, sans-serif';
    ctx.fillText(spec.footer, SW / 2, SH - 38);
  }

  return exportCanvas(canvas);
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  gold: string,
  white: string,
  dim: string,
  H: number,
  right: string,
  logo: HTMLImageElement | null,
) {
  const y = H - PAD - 4;
  // The logo tile, then the wordmark beside it.
  const mark = 16;
  if (logo) drawCover(ctx, logo, PAD, y - mark + 2, mark);
  const textX = PAD + (logo ? mark + 6 : 0);
  ctx.textAlign = 'left';
  ctx.fillStyle = gold;
  ctx.font = '800 14px Montserrat, system-ui, sans-serif';
  try {
    ctx.letterSpacing = '2px';
  } catch {
    /* noop */
  }
  ctx.fillText('MEHFIL', textX, y);
  try {
    ctx.letterSpacing = '0px';
  } catch {
    /* noop */
  }
  if (right) {
    ctx.textAlign = 'right';
    ctx.fillStyle = dim;
    ctx.font = '400 11.5px system-ui, sans-serif';
    ctx.fillText(right, W - PAD, y);
  }
}

function exportCanvas(canvas: HTMLCanvasElement): Promise<{ blob: Blob; url: string } | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => {
        if (!blob) return resolve(null);
        resolve({ blob, url: URL.createObjectURL(blob) });
      }, 'image/png');
    } catch {
      resolve(null);
    }
  });
}

/**
 * A lyrics card — the cover and the song up top, the chosen lines big and
 * bold on the artwork's colour, the Mehfil mark below. What "Share lyrics"
 * sends as an image. Mirrors the app's card (340 wide there, 320 here, like
 * every other card on this page).
 */
export async function renderLyricsCard(spec: {
  title: string;
  artist?: string;
  cover: string | null;
  lines: string[];
  color: string;
}): Promise<{ blob: Blob; url: string } | null> {
  const [cover, logo] = await Promise.all([loadImage(spec.cover), loadPlain(LOGO)]);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Measure first: the card is as tall as its lines need.
  ctx.font = `800 ${19 * S}px ui-sans-serif, system-ui, sans-serif`;
  const maxW = (W - PAD * 2) * S;
  const wrapped: string[] = [];
  for (const raw of spec.lines) {
    let line = '';
    for (const word of raw.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width > maxW && line) {
        wrapped.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    if (line) wrapped.push(line);
  }
  const lineH = 25 * S;
  const top = (PAD + 52 + 18) * S;
  const height = top + wrapped.length * lineH + (14 + 16 + PAD) * S;
  canvas.width = W * S;
  canvas.height = height;

  ctx.fillStyle = spec.color;
  roundRect(ctx, 0, 0, canvas.width, canvas.height, 16 * S);
  ctx.fill();

  drawCover(ctx, cover, PAD * S, PAD * S, 52 * S);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${14 * S}px ui-sans-serif, system-ui, sans-serif`;
  ctx.textBaseline = 'top';
  ctx.fillText(ellipsize(ctx, spec.title, (W - PAD * 2 - 64) * S), (PAD + 64) * S, (PAD + 8) * S);
  if (spec.artist) {
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = `500 ${12 * S}px ui-sans-serif, system-ui, sans-serif`;
    ctx.fillText(ellipsize(ctx, spec.artist, (W - PAD * 2 - 64) * S), (PAD + 64) * S, (PAD + 30) * S);
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${19 * S}px ui-sans-serif, system-ui, sans-serif`;
  wrapped.forEach((l, i) => ctx.fillText(l, PAD * S, top + i * lineH));

  const fy = top + wrapped.length * lineH + 14 * S;
  if (logo) {
    ctx.save();
    roundRect(ctx, PAD * S, fy, 14 * S, 14 * S, 3 * S);
    ctx.clip();
    ctx.drawImage(logo, PAD * S, fy, 14 * S, 14 * S);
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = `700 ${12 * S}px ui-sans-serif, system-ui, sans-serif`;
  ctx.fillText('Mehfil', (PAD + 20) * S, fy);

  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
  if (!blob) return null;
  return { blob, url: canvas.toDataURL('image/png') };
}
