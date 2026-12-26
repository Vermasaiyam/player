/**
 * The NirmaanAI promo configuration — one Firestore document, `config/ads`,
 * read by the website and the Android app, written only from the admin screen.
 *
 * EVERYTHING a listener can see is in here: which formats are on, which screens
 * they appear on, every creative, every link. Nothing about an ad is hardcoded
 * except the built-in house card, which is what "default" means.
 *
 * This file is PURE and dependency-free: the parsing, the link rules and the
 * frequency cap are the parts worth testing, and `npm test` type-strips this
 * file under `node --test`. The Firestore listener lives in lib/ads.ts.
 *
 * Kept in step with the app's lib/models/ad_config.dart — the same document
 * feeds both, so a change here is a change there.
 */

/** What one creative renders as. */
export type AdKind = 'builtin' | 'image' | 'video';

export type AdItem = {
  kind: AdKind;
  /** Image/video URL. Empty for `builtin`. */
  url: string;
  /** Backup URLs for the SAME picture/clip, tried in order when `url` (then
   *  each one before it) fails to load — up to `MAX_FALLBACK_URLS`. A second
   *  host for a creative that must not go dark if one host is slow or down
   *  (e.g. a Cloudinary original with a Google Drive copy behind it). Empty
   *  when the admin added none. */
  fallbackUrls?: string[];
  title: string;
  subtitle: string;
  /** Call-to-action label. Empty falls back to the built-in wording. */
  cta: string;
  /** Tap target. Empty means "use the global default link". */
  link: string;
  /** A card that opens NOTHING. Without it, "no link" could only mean
   *  "inherit the default", so a merchant who wanted one plain message among
   *  several linked cards had nowhere to say so. On, the creative is drawn
   *  with no button and no tap target, whatever the default is. */
  noLink?: boolean;
  /** Draw the words (and the CTA) over an image or a video. On by default, so
   *  filling the text fields is all it takes; off leaves the picture bare for
   *  artwork that already has its message in it. */
  overlay: boolean;
  /** false = kept in the list but never shown. */
  active?: boolean;
  /** Whether the button is drawn at all. Off makes the whole creative the tap
   *  target and nothing else — some artwork wants no button on it. */
  showCta: boolean;
  /**
   * The SOUND, for a spot between songs: an https audio file. Empty on an
   * audio creative means the bundled NirmaanAI clip, which is why "use the
   * built-in" is a creative like any other and can sit in the rotation beside
   * the admin's own.
   */
  clipUrl?: string;
};

/** Whether a creative has anything to say over its picture. */
export function hasWords(item: AdItem): boolean {
  return !!(item.title || item.subtitle || item.cta);
}

export type BannerConfig = {
  /** Whether this format runs in the app / on the website. Both by
   *  default; either can be turned off so a format runs on one only. */
  app: boolean;
  web: boolean;
  enabled: boolean;
  /** App screen ids ticked by the admin (home, search, library, playlist, account). */
  appScreens: string[];
  /** Website paths ticked by the admin ('/', '/faq', …). */
  webPages: string[];
  position: 'top' | 'bottom';
  rotateSeconds: number;
  items: AdItem[];
};

export type PopupConfig = {
  /** Whether this format runs in the app / on the website. Both by
   *  default; either can be turned off so a format runs on one only. */
  app: boolean;
  web: boolean;
  enabled: boolean;
  /** Wait this long after launch before showing (0–30 s). */
  delaySeconds: number;
  /** The ✕ appears this long after the popup does (0–5 s). */
  closeAfterSeconds: number;
  frequency: 'session' | 'daily' | 'hours';
  /** Only read when frequency is 'hours'. */
  everyHours: number;
  items: AdItem[];
};

export type CornerConfig = {
  /** Whether this format runs in the app / on the website. Both by
   *  default; either can be turned off so a format runs on one only. */
  app: boolean;
  web: boolean;
  enabled: boolean;
  side: 'left' | 'right';
  items: AdItem[];
};

/** A sponsored row inside a list — Home shelves, search results, Library. */
export type ListCardConfig = {
  /** Whether this format runs in the app / on the website. Both by
   *  default; either can be turned off so a format runs on one only. */
  app: boolean;
  web: boolean;
  enabled: boolean;
  appScreens: string[];
  webPages: string[];
  /** Insert one card after every N rows (2–50). */
  everyRows: number;
  items: AdItem[];
};

/** A thin "Sponsored" strip under the full player's artwork, and the search
 * screen's empty state. Both are one slot, so they carry no placement list. */
export type SlotConfig = {
  enabled: boolean;
  /** Whether this format runs in the app / on the website. Both by default;
   *  either can be turned off so a format runs on one platform only. */
  app: boolean;
  web: boolean;
  items: AdItem[];
};

/**
 * A FULL-SCREEN VERTICAL FEED — its own page here, its own tab in the app.
 * The format every other one is not: the visitor goes TO it rather than
 * meeting it between songs, so a creative gets the whole viewport and may have
 * sound once they ask for it.
 *
 * Each entry is an ordinary AdItem: `kind` picks video or image, `url` is the
 * file (Cloudinary, or anywhere https), `title`/`subtitle` are the words over
 * it, `link`/`cta` make it tappable. Twin of the app's ReelsConfig.
 */
export type ReelsConfig = {
  enabled: boolean;
  app: boolean;
  web: boolean;
  /** What the page and its link are called. */
  label: string;
  /** Start muted. Off by default, like Instagram (a browser may still force muted). */
  startMuted: boolean;
  items: AdItem[];
};

/**
 * A SCREEN-SIZED COPY OF A CLOUDINARY REEL. A reel uploaded as-is can be 20 MB+
 * of full-resolution video, which is slow on a phone's data and, in the app,
 * ran a device out of memory. Only a plain versioned URL (`/upload/v123/…`) is
 * rewritten; one that already carries a transformation, or any other host, is
 * left exactly as given. `lite` is the weak-or-metered-connection version:
 * smaller and lower quality, so it starts fast on a poor signal and spends a
 * fraction of the data. Twin of the app's `reelMediaUrl`.
 */
export function reelMediaUrl(url: string, video: boolean, lite = false): string {
  let host = '';
  try {
    host = new URL(url).host;
  } catch {
    return url;
  }
  if (host !== 'res.cloudinary.com') return url;
  const marker = video ? '/video/upload/' : '/image/upload/';
  const at = url.indexOf(marker);
  if (at < 0) return url;
  const head = url.slice(0, at + marker.length);
  const rest = url.slice(at + marker.length);
  if (!/^v\d+\//.test(rest)) return url;
  const t = video
    ? lite ? 'q_auto:low,w_480,c_limit' : 'q_auto,w_720,c_limit'
    : lite ? 'q_auto:low,w_720,c_limit' : 'q_auto,w_1080,c_limit';
  return `${head}${t}/${rest}`;
}

/** The feed's name when the document does not give one. */
export const DEFAULT_REELS_LABEL = 'Spotlight';

/** The website's dismissible top announcement bar. */
export type AnnounceConfig = {
  enabled: boolean;
  /** Website only, by nature: there is no announcement bar in the app. */
  app: boolean;
  web: boolean;
  items: AdItem[];
};

/**
 * Audio ads between songs. Every number here is a guard rail: the clip only
 * ever starts at a track boundary, and these decide whether this boundary is
 * one of them.
 */
export type AudioAdConfig = {
  /** Whether this format runs in the app / on the website. Both by
   *  default; either can be turned off so a format runs on one only. */
  app: boolean;
  web: boolean;
  enabled: boolean;
  /** Play after every N songs (0 = don't count songs). */
  everySongs: number;
  /** …or after M minutes of listening (0 = don't count minutes). Whichever
   * comes first when both are set. */
  everyMinutes: number;
  /** Never two ads closer together than this. */
  minGapMinutes: number;
  maxPerHour: number;
  maxPerDay: number;
  /** Leave the first K songs of a session alone. */
  notBeforeSongs: number;
  /** Skippable after this many seconds; 0 = not skippable (clip ≤ 15 s). */
  skipAfterSeconds: number;
  /**
   * A single clip — the ONLY way to set a sound before an admin could add
   * more than one. Still read, so a document written by the old screen keeps
   * playing; `audioCreatives` folds it into the rotation.
   */
  clipUrl: string;
  /**
   * Keep the bundled NirmaanAI spot in the rotation. On by default, so there
   * is always something to play, and it sits alongside the admin's own clips
   * rather than instead of them.
   */
  useBuiltin: boolean;
  /** The spots, rotated one per break: each its own sound and its own card. */
  items: AdItem[];
  /** Longest a clip may run; the player stops it at this regardless. */
  maxSeconds: number;
  /** The card shown while it plays (title/subtitle/cta/link). */
  item: AdItem;
};

export type AdsConfig = {
  /** The master switch. OFF means not one pixel changes anywhere. */
  enabled: boolean;
  defaultLink: string;
  utmCampaign: string;
  /** Which built-in creatives the admin kept, in display order. Empty means
   *  none: a format with no creatives of its own then shows nothing, which is
   *  a real choice and not a bug. */
  houseAds: string[];
  banner: BannerConfig;
  popup: PopupConfig;
  corner: CornerConfig;
  listCard: ListCardConfig;
  playerStrip: SlotConfig;
  searchEmpty: SlotConfig;
  /** The full-screen vertical feed — a page of its own, see ReelsConfig. */
  reels: ReelsConfig;
  announce: AnnounceConfig;
  audio: AudioAdConfig;
};

/** Hard caps, mirrored in firestore.rules so a bad write is refused server-side. */
export const MAX_ITEMS = 20;
export const MAX_STRING = 300;
/** Backup URLs per creative — beyond the primary `url`. Twin of the app's `kMaxFallbackUrls`. */
export const MAX_FALLBACK_URLS = 5;

/** The built-in creatives, by id. An admin picks which of these to run from
 * the Ads screen — all of them to begin with — so "default" is itself a choice
 * rather than something baked in. Key order is display order. Twin of the
 * app's kHouseAdsById. */
export const HOUSE_ADS_BY_ID: Record<string, AdItem> = {
  'own-app': {
    kind: 'builtin',
    url: '',
    title: 'Want your own app?',
    subtitle: 'Build it in 10 minutes with Nirmaan AI',
    cta: 'Get started',
    link: 'https://nirmaan.ai',
    overlay: true,
    showCta: true,
  },
  'no-code': {
    kind: 'builtin',
    url: '',
    title: 'No code. No agency.',
    subtitle: 'Launch your app with Nirmaan AI',
    cta: 'Get started',
    link: 'https://nirmaan.ai',
    overlay: true,
    showCta: true,
  },
  'coming-soon': {
    kind: 'builtin',
    url: '',
    title: 'Coming soon',
    subtitle: 'Something new from Nirmaan AI',
    cta: 'Tell me more',
    link: 'https://nirmaan.ai',
    overlay: true,
    showCta: true,
  },
};

/** Every built-in id, in order — also the default selection. */
export const HOUSE_AD_IDS = ['own-app', 'no-code', 'coming-soon'];

/** All of them, the last-resort fallback when a creative is missing. */
export const HOUSE_ADS: AdItem[] = [
  {
    kind: 'builtin',
    url: '',
    title: 'Want your own app?',
    subtitle: 'Build it in 10 minutes with Nirmaan AI',
    cta: 'Get started',
    link: 'https://nirmaan.ai',
    overlay: true,
    showCta: true,
  },
  {
    kind: 'builtin',
    url: '',
    title: 'No code. No agency.',
    subtitle: 'Launch your app with Nirmaan AI',
    cta: 'Get started',
    link: 'https://nirmaan.ai',
    overlay: true,
    showCta: true,
  },
  {
    kind: 'builtin',
    url: '',
    title: 'Coming soon',
    subtitle: 'Something new from Nirmaan AI',
    cta: 'Tell me more',
    link: 'https://nirmaan.ai',
    overlay: true,
    showCta: true,
  },
];

export const DEFAULT_LINK = 'https://nirmaan.ai';

/** Everything off — what the site renders with no document, a broken document,
 * or no network and nothing cached. */
export function emptyAdsConfig(): AdsConfig {
  return {
    enabled: false,
    defaultLink: DEFAULT_LINK,
    utmCampaign: '',
    houseAds: [...HOUSE_AD_IDS],
    banner: {
      enabled: false, app: true, web: true, appScreens: [], webPages: [],
      position: 'bottom', rotateSeconds: 8, items: [],
    },
    popup: {
      enabled: false, app: true, web: true, delaySeconds: 2, closeAfterSeconds: 1,
      frequency: 'session', everyHours: 6, items: [],
    },
    corner: { enabled: false, app: true, web: true, side: 'right', items: [] },
    listCard: { enabled: false, app: true, web: true, appScreens: [], webPages: [], everyRows: 6, items: [] },
    playerStrip: { enabled: false, app: true, web: true, items: [] },
    searchEmpty: { enabled: false, app: true, web: true, items: [] },
    reels: {
      enabled: false, app: true, web: true,
      label: DEFAULT_REELS_LABEL, startMuted: false, items: [],
    },
    announce: { enabled: false, app: false, web: true, items: [] },
    audio: {
      enabled: false, app: true, web: true, everySongs: 0, everyMinutes: 0, minGapMinutes: 15,
      maxPerHour: 2, maxPerDay: 8, notBeforeSongs: 2, skipAfterSeconds: 5,
      clipUrl: '', useBuiltin: true, maxSeconds: 30, items: [],
      item: { kind: 'builtin', url: '', title: '', subtitle: '', cta: '', link: '', overlay: true, showCta: true },
    },
  };
}

const str = (v: unknown): string =>
  typeof v === 'string' ? v.trim().slice(0, MAX_STRING) : '';

const num = (v: unknown, fallback: number, lo: number, hi: number): number => {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, Math.round(n)));
};

const list = (v: unknown): string[] =>
  Array.isArray(v) ? v.map(str).filter(Boolean).slice(0, MAX_ITEMS) : [];

/**
 * An https link, or '' — the only two things that ever reach a tap handler.
 *
 * `javascript:`, `data:`, `intent:` and friends are refused outright rather
 * than escaped: an ad link is always an ordinary web page, so anything else is
 * either a mistake or an attack, and both deserve the same answer.
 */
export function safeLink(raw: unknown): string {
  const s = str(raw);
  if (!s) return '';
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return '';
  }
  return u.protocol === 'https:' ? u.toString() : '';
}

/**
 * A media field (`url`, `clipUrl`): safeLink, plus the share link of a public
 * cloud file turned into the address of the file itself. Twin of the app's
 * `safeMediaLink` (same cases, same tests).
 *
 *   Google Drive  /file/d/ID/view, /open?id=ID, /uc?id=ID
 *                 → drive.usercontent.google.com/download (confirm=t skips the
 *                   "can't scan this file for viruses" page on big files)
 *   Dropbox       www.dropbox.com/s/…?dl=0 → the same link with raw=1
 *   OneDrive      1drv.ms/… and onedrive.live.com/… → the shares API's
 *                 /root/content, which redirects to the file
 *   GitHub        github.com/o/r/blob/ref/path → raw.githubusercontent.com
 *
 * Anything else (Cloudinary, Firebase Storage, any https file URL) passes
 * through untouched. Only PUBLIC files work; a folder, or a file that asks the
 * visitor to sign in, stays unplayable. Big videos from a consumer drive can
 * still hit the host's bandwidth quota, so Cloudinary remains the better home.
 */
export function safeMediaLink(raw: unknown): string {
  const s = safeLink(raw);
  if (!s) return '';
  const u = new URL(s);
  const host = u.hostname.toLowerCase();

  if (host === 'drive.google.com' || host === 'docs.google.com') {
    const id = /^\/file\/d\/([\w-]+)/.exec(u.pathname)?.[1] ?? u.searchParams.get('id');
    return id && /^[\w-]+$/.test(id)
      ? `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`
      : s;
  }
  if (host === 'dropbox.com' || host === 'www.dropbox.com') {
    u.searchParams.delete('dl');
    u.searchParams.set('raw', '1');
    return u.toString();
  }
  if (host === '1drv.ms' || host === 'onedrive.live.com') {
    // base64url of the share link, "u!" in front: the documented way to open
    // any public OneDrive share link as a file.
    const token = btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `https://api.onedrive.com/v1.0/shares/u!${token}/root/content`;
  }
  if (host === 'github.com') {
    const m = /^\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/.exec(u.pathname);
    return m ? `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}/${m[4]}` : s;
  }
  return s;
}

/**
 * THE SPOTS BETWEEN SONGS, in the order they rotate.
 *
 * The bundled NirmaanAI clip comes first whenever it is kept, so there is
 * always something to play and an admin who has uploaded nothing still gets a
 * working spot. Their own clips follow, and the player walks the list one per
 * break — the way an ad server rotates creatives, rather than playing the same
 * thirty seconds every time.
 *
 * A creative with no sound of its own plays the bundled clip, so a card
 * without a file is still a usable spot rather than silence. The old
 * single-clip document (`clipUrl` + `item`) folds in here as one creative.
 * The twin of the app's AdsConfig.audioCreatives.
 */
export function audioCreatives(cfg: AdsConfig): AdItem[] {
  const out: AdItem[] = [];
  if (cfg.audio.useBuiltin) {
    // The built-in spot wears whichever built-in card the admin kept, so the
    // words on screen are the ones they chose.
    const card = cfg.houseAds.map((id) => HOUSE_ADS_BY_ID[id]).filter(Boolean)[0] ?? HOUSE_ADS[0];
    out.push({ ...card, clipUrl: '' });
  }
  out.push(...cfg.audio.items.filter((i) => i.active !== false));
  if (!cfg.audio.items.length && cfg.audio.clipUrl) {
    out.push({ ...cfg.audio.item, clipUrl: cfg.audio.clipUrl });
  }
  return out;
}

/** One creative, or null when it could not be trusted — a bad entry is dropped,
 * never rendered half-built. */
export function parseAdItem(raw: unknown): AdItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const kindRaw = str(o.kind).toLowerCase();
  const kind: AdKind =
    kindRaw === 'image' || kindRaw === 'video' || kindRaw === 'builtin'
      ? (kindRaw as AdKind)
      : 'builtin';
  const url = kind === 'builtin' ? '' : safeMediaLink(o.url);
  // An image or video with no usable URL has nothing to show.
  if (kind !== 'builtin' && !url) return null;
  const fallbackUrls = Array.isArray(o.fallbackUrls)
    ? o.fallbackUrls.map(safeMediaLink).filter(Boolean).slice(0, MAX_FALLBACK_URLS)
    : [];
  return {
    kind,
    url,
    ...(fallbackUrls.length ? { fallbackUrls } : {}),
    title: str(o.title),
    subtitle: str(o.subtitle),
    cta: str(o.cta),
    link: safeLink(o.link),
    ...(o.noLink === true ? { noLink: true } : {}),
    overlay: o.overlay !== false,
    ...(o.active === false ? { active: false } : {}),
    showCta: o.showCta !== false,
    ...(safeMediaLink(o.clipUrl) ? { clipUrl: safeMediaLink(o.clipUrl) } : {}),
  };
}

/** `url`, then each fallback, in the order to try them — the twin of the app's
 *  `AdItem.mediaCandidates`. Empty entries never make it this far (parsed). */
export function mediaCandidates(item: AdItem): string[] {
  return [item.url, ...(item.fallbackUrls ?? [])].filter(Boolean);
}

function parseItems(raw: unknown): AdItem[] {
  if (!Array.isArray(raw)) return [];
  const out: AdItem[] = [];
  // NO COUNT LIMIT: as many creatives and reels as the admin adds. (The one hard
  // ceiling is Firestore's own 1 MiB per document — roughly two thousand reels.)
  for (const entry of raw) {
    const item = parseAdItem(entry);
    if (item) out.push(item);
  }
  return out;
}

/**
 * The stored document → a config this code can render, with every field
 * clamped. Anything unrecognised falls back to the "off" value, so a document
 * written by a newer admin screen can never turn something on here by accident.
 */
export function parseAdsConfig(raw: unknown): AdsConfig {
  const base = emptyAdsConfig();
  if (!raw || typeof raw !== 'object') return base;
  const o = raw as Record<string, unknown>;
  const banner = (o.banner ?? {}) as Record<string, unknown>;
  const popup = (o.popup ?? {}) as Record<string, unknown>;
  const corner = (o.corner ?? {}) as Record<string, unknown>;
  const listCard = (o.listCard ?? {}) as Record<string, unknown>;
  const playerStrip = (o.playerStrip ?? {}) as Record<string, unknown>;
  const searchEmpty = (o.searchEmpty ?? {}) as Record<string, unknown>;
  const reels = (o.reels ?? {}) as Record<string, unknown>;
  const announce = (o.announce ?? {}) as Record<string, unknown>;
  const audio = (o.audio ?? {}) as Record<string, unknown>;
  const freq = str(popup.frequency).toLowerCase();
  return {
    enabled: o.enabled === true,
    // A document that CARRIES the key is obeyed, including when it is empty:
    // that is the merchant saying "these ads go nowhere" — a poster, not a
    // button. Only a document that never mentions a default (an old one, or
    // none at all) falls back to the built-in link.
    defaultLink: 'defaultLink' in o ? safeLink(o.defaultLink) : DEFAULT_LINK,
    utmCampaign: str(o.utmCampaign),
    // Only ids we know, always in the canonical order, so a stored list from
    // an older or newer build cannot reorder or inject anything.
    houseAds: Array.isArray(o.house)
      ? HOUSE_AD_IDS.filter((id) => (o.house as unknown[]).includes(id))
      : [...HOUSE_AD_IDS],
    banner: {
      enabled: banner.enabled === true,
      app: banner.app !== false,
      web: banner.web !== false,
      appScreens: list(banner.appScreens),
      webPages: list(banner.webPages),
      position: str(banner.position) === 'top' ? 'top' : 'bottom',
      rotateSeconds: num(banner.rotateSeconds, 8, 3, 60),
      items: parseItems(banner.items),
    },
    popup: {
      enabled: popup.enabled === true,
      app: popup.app !== false,
      web: popup.web !== false,
      delaySeconds: num(popup.delaySeconds, 2, 0, 30),
      closeAfterSeconds: num(popup.closeAfterSeconds, 1, 0, 5),
      frequency: freq === 'daily' || freq === 'hours' ? freq : 'session',
      everyHours: num(popup.everyHours, 6, 1, 168),
      items: parseItems(popup.items),
    },
    corner: {
      enabled: corner.enabled === true,
      app: corner.app !== false,
      web: corner.web !== false,
      side: str(corner.side) === 'left' ? 'left' : 'right',
      items: parseItems(corner.items),
    },
    listCard: {
      enabled: listCard.enabled === true,
      app: listCard.app !== false,
      web: listCard.web !== false,
      appScreens: list(listCard.appScreens),
      webPages: list(listCard.webPages),
      everyRows: num(listCard.everyRows, 6, 2, 50),
      items: parseItems(listCard.items),
    },
    playerStrip: {
      enabled: playerStrip.enabled === true,
      app: playerStrip.app !== false,
      web: playerStrip.web !== false,
      items: parseItems(playerStrip.items),
    },
    searchEmpty: {
      enabled: searchEmpty.enabled === true,
      app: searchEmpty.app !== false,
      web: searchEmpty.web !== false,
      items: parseItems(searchEmpty.items),
    },
    reels: {
      enabled: reels.enabled === true,
      app: reels.app !== false,
      web: reels.web !== false,
      // Clamped like every other string: a label is a link, not an essay.
      label: str(reels.label).trim() || DEFAULT_REELS_LABEL,
      startMuted: reels.startMuted === true,
      items: parseItems(reels.items),
    },
    announce: {
      enabled: announce.enabled === true,
      app: false, // website only, by nature
      web: announce.web !== false,
      items: parseItems(announce.items),
    },
    audio: {
      enabled: audio.enabled === true,
      app: audio.app !== false,
      web: audio.web !== false,
      everySongs: num(audio.everySongs, 0, 0, 50),
      everyMinutes: num(audio.everyMinutes, 0, 0, 240),
      minGapMinutes: num(audio.minGapMinutes, 15, 0, 240),
      maxPerHour: num(audio.maxPerHour, 2, 0, 20),
      maxPerDay: num(audio.maxPerDay, 8, 0, 100),
      notBeforeSongs: num(audio.notBeforeSongs, 2, 0, 20),
      skipAfterSeconds: num(audio.skipAfterSeconds, 5, 0, 30),
      clipUrl: safeMediaLink(audio.clipUrl),
      useBuiltin: audio.useBuiltin !== false,
      items: parseItems(audio.items),
      maxSeconds: num(audio.maxSeconds, 30, 5, 30),
      item: parseAdItem(audio.item) ?? base.audio.item,
    },
  };
}

/** The creatives a format should rotate: what the admin configured, else the
 * house cards (that is what "default" means). Empty when the format is off. */
export function creativesFor(
  cfg: AdsConfig,
  format: 'banner' | 'popup' | 'corner' | 'listCard' | 'playerStrip' | 'searchEmpty' | 'announce' | 'reels',
): AdItem[] {
  if (!cfg.enabled) return [];
  const section = cfg[format];
  // `web` is the platform switch: a format an admin turned on for the app
  // only renders nothing here.
  if (!section.enabled || !section.web) return [];
  // The feed never falls back to the house cards: they have no picture, and a
  // full screen of a text card is not a reel. Only entries with a real file.
  if (format === 'reels') {
    return section.items.filter((i) => i.active !== false && i.kind !== 'builtin' && !!i.url);
  }
  if (section.items.length) return section.items.filter((i) => i.active !== false);
  return cfg.houseAds.map((id) => HOUSE_ADS_BY_ID[id]).filter(Boolean);
}

/**
 * Where a tap goes: the item's own link, else the global default, with the UTM
 * fields appended when a campaign is set. Returns '' when nothing is tappable,
 * and the caller then renders the ad without a tap target.
 */
export function adLink(
  cfg: AdsConfig,
  item: AdItem,
  medium: 'banner' | 'popup' | 'corner' | 'list' | 'player' | 'search' | 'announce' | 'audio' | 'reels',
): string {
  if (item.noLink) return ''; // a card that is only a message
  const base = item.link || cfg.defaultLink;
  const safe = safeLink(base);
  if (!safe) return '';
  const u = new URL(safe);
  u.searchParams.set('utm_source', 'mehfil');
  u.searchParams.set('utm_medium', medium);
  if (cfg.utmCampaign) u.searchParams.set('utm_campaign', cfg.utmCampaign);
  return u.toString();
}

/**
 * Does this page/screen carry the banner? An empty tick list means NOWHERE —
 * the admin has to choose, because a banner that appears by default is exactly
 * the surprise this whole feature is built to avoid.
 *
 * Paths match exactly, or by prefix for the one-level-deep pages the site
 * generates (a ticked `/playlist` covers `/playlist/abc`).
 */
export function placementMatches(ticked: string[], path: string): boolean {
  const p = (path || '/').replace(/\/+$/, '') || '/';
  return ticked.some((t) => {
    const q = (t || '').trim().replace(/\/+$/, '') || '/';
    return q === p || (q !== '/' && p.startsWith(q + '/'));
  });
}

/**
 * Is the popup allowed to show now?
 *
 * `shownThisSession` is held in memory, `lastShownAt` on the device — so a
 * daily cap survives a reload and a session cap does not, which is what those
 * two words mean to the admin ticking them.
 */
export function popupAllowed(args: {
  frequency: PopupConfig['frequency'];
  everyHours: number;
  shownThisSession: boolean;
  lastShownAt: number | null;
  now: number;
}): boolean {
  if (args.shownThisSession) return false;
  const last = args.lastShownAt ?? 0;
  if (!last) return true;
  if (args.frequency === 'session') return true;
  const gapMs = args.frequency === 'daily'
    ? 24 * 60 * 60 * 1000
    : Math.max(1, args.everyHours) * 60 * 60 * 1000;
  return args.now - last >= gapMs;
}

/**
 * Is this track boundary one where an audio ad may play?
 *
 * Pure on purpose: every rule the admin can set is a number, and the whole
 * point of the format is that it is predictable. The caller supplies what it
 * knows — songs played this session, minutes listened, when the last ad ran,
 * how many ran this hour and today — and gets one yes or no.
 *
 * A "no" for any reason means the song after the boundary starts normally, so
 * the worst failure mode of this function is silence, never a cut-off song.
 */
export function audioAdDue(args: {
  cfg: AudioAdConfig;
  songsThisSession: number;
  songsSinceAd: number;
  minutesSinceAd: number;
  minutesSinceStart: number;
  adsThisHour: number;
  adsToday: number;
  /** A jam, an offline queue with no cached clip, the first-run tour… */
  blocked?: boolean;
}): boolean {
  const c = args.cfg;
  if (!c.enabled || args.blocked) return false;
  if (args.songsThisSession < c.notBeforeSongs) return false;
  if (c.maxPerHour > 0 && args.adsThisHour >= c.maxPerHour) return false;
  if (c.maxPerDay > 0 && args.adsToday >= c.maxPerDay) return false;
  if (args.minutesSinceAd < c.minGapMinutes) return false;
  // Neither counter set means the admin turned the format on without saying
  // when — treat that as "not yet", never as "every single boundary".
  if (c.everySongs <= 0 && c.everyMinutes <= 0) return false;
  const bySongs = c.everySongs > 0 && args.songsSinceAd >= c.everySongs;
  const byMinutes = c.everyMinutes > 0 && args.minutesSinceStart >= c.everyMinutes;
  return bySongs || byMinutes;
}
