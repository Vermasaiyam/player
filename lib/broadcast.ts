/**
 * ONE MESSAGE TO EVERYONE WHO HAS MEHFIL — what it may contain, and what it
 * turns into on the wire.
 *
 * A broadcast goes to every phone with the app installed and every browser
 * that has allowed notifications, signed in or not. That reach is the whole
 * point and also the whole danger, so everything a merchant types is bounded
 * and checked HERE, in one pure place, rather than in the two admin screens
 * and the API route separately:
 *
 *  * a title and a line of text, both short — a notification is a glance,
 *  * an optional picture, shown in the notification itself,
 *  * an optional picture or video for the message screen the app opens when
 *    it is tapped (a notification cannot play a video; the screen can),
 *  * an optional link, which is where the tap goes instead.
 *
 * Every URL must be `https://`. Not because of the transport — because an ad
 * or a notification is the one piece of this app a stranger's content reaches,
 * and `javascript:`, `data:` and `intent:` have no honest use here.
 *
 * NO IMPORTS: `npm test` runs this file type-stripped under `node --test`.
 * The twin on the app is lib/models/broadcast.dart.
 */

/**
 * The one topic everybody is on — the app subscribes itself to it, the
 * register route subscribes browsers to it, and a send goes to it. Named here
 * rather than in a route because a Next.js route file may only export route
 * fields.
 */
export const BROADCAST_TOPIC = 'all';

/**
 * WHO A MESSAGE GOES TO — decided with FCM topics, so one request still reaches
 * everybody it should and nobody else.
 *
 * Every phone and browser is subscribed to a handful of topics that describe it:
 *   all                      everyone
 *   p_app | p_web            which kind of install
 *   u_member | u_guest       signed in, or not
 *   c_IN, s_IN_PB, y_IN_amritsar   its country, state and city (rough, from the IP)
 * A message names the audience; FCM ANDs the topics together. Installs that
 * pre-date these topics are only on `all`, so they get "everyone" messages and
 * miss targeted ones — nothing breaks, they just are not reachable by audience.
 */
export type Audience = {
  platform: 'all' | 'app' | 'web';
  account: 'all' | 'member' | 'guest';
  country: string;
  state: string;
  city: string;
};

export const EVERYONE: Audience = { platform: 'all', account: 'all', country: '', state: '', city: '' };

/** A city as it appears in a topic name: lower case, letters and digits only. */
export function citySlug(city: string): string {
  return city
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

type Where = { country?: string; region?: string; state?: string; city?: string } | null;

/** The place topics for somewhere: country, state, city — whichever are known. */
export function placeTopics(w: Where): string[] {
  const country = (w?.country ?? '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) return [];
  const state = (w?.state ?? w?.region ?? '').toUpperCase();
  const city = citySlug(w?.city ?? '');
  return [
    `c_${country}`,
    ...(/^[A-Z0-9]{1,3}$/.test(state) ? [`s_${country}_${state}`] : []),
    ...(city ? [`y_${country}_${city}`] : []),
  ];
}

/** Where a request came from, read off the edge's headers: country, state, city. */
export function whereFromHeaders(get: (name: string) => string | null): { country: string; region: string; city: string } {
  const country = (get('x-vercel-ip-country') ?? '').toUpperCase().slice(0, 2);
  const region = (get('x-vercel-ip-country-region') ?? '').toUpperCase().slice(0, 3);
  let city = '';
  try {
    city = decodeURIComponent(get('x-vercel-ip-city') ?? '').slice(0, 40);
  } catch {
    /* an undecodable city is no city */
  }
  return {
    country: /^[A-Z]{2}$/.test(country) ? country : '',
    region: /^[A-Z0-9]{1,3}$/.test(region) ? region : '',
    city: /^[\p{L} .'-]+$/u.test(city) ? city : '',
  };
}

/** Every topic one install belongs to. */
export function subscriberTopics(platform: 'app' | 'web', member: boolean, w: Where): string[] {
  return [BROADCAST_TOPIC, `p_${platform}`, member ? 'u_member' : 'u_guest', ...placeTopics(w)];
}

/** Whether a topic is one of ours — so a client can only ever unsubscribe those. */
export function isOurTopic(t: unknown): t is string {
  return typeof t === 'string' && /^(all|p_app|p_web|u_member|u_guest|c_[A-Z]{2}|s_[A-Z]{2}_[A-Z0-9]{1,3}|y_[A-Z]{2}_[a-z0-9_]{1,40})$/.test(t);
}

/** Read an audience from what the admin screen sent; anything odd means "everyone"-level strictness is NOT assumed — it is refused. */
export function shapeAudience(raw: unknown): { ok: true; value: Audience } | { ok: false; error: string } {
  const o = (raw ?? {}) as Record<string, unknown>;
  const platform = o.platform === 'app' || o.platform === 'web' ? o.platform : 'all';
  const account = o.account === 'member' || o.account === 'guest' ? o.account : 'all';
  const country = typeof o.country === 'string' ? o.country.trim().toUpperCase() : '';
  const state = typeof o.state === 'string' ? o.state.trim().toUpperCase() : '';
  const city = typeof o.city === 'string' ? citySlug(o.city) : '';
  if (country && !/^[A-Z]{2}$/.test(country)) return { ok: false, error: 'The country must be a two-letter code, like IN or US.' };
  if (state && !country) return { ok: false, error: 'Choose a country before a state.' };
  if (state && !/^[A-Z0-9]{1,3}$/.test(state)) return { ok: false, error: 'The state must be its short code, like PB or TN.' };
  if (city && !country) return { ok: false, error: 'Choose a country before a city.' };
  if (o.city && !city) return { ok: false, error: 'That city name cannot be used.' };
  return { ok: true, value: { platform, account, country, state, city } };
}

/**
 * The FCM target for an audience: a single topic, or a condition ANDing up to
 * three. Only the MOST SPECIFIC place is used (a city already implies its state).
 */
export function audienceTarget(a: Audience): string | { condition: string } {
  const topics: string[] = [];
  if (a.platform !== 'all') topics.push(`p_${a.platform}`);
  if (a.account !== 'all') topics.push(a.account === 'member' ? 'u_member' : 'u_guest');
  if (a.country) {
    topics.push(a.city ? `y_${a.country}_${a.city}` : a.state ? `s_${a.country}_${a.state}` : `c_${a.country}`);
  }
  if (!topics.length) return BROADCAST_TOPIC;
  if (topics.length === 1) return topics[0];
  return { condition: topics.map((t) => `'${t}' in topics`).join(' && ') };
}

/** The sentence under the Send button: who exactly will get it. */
export function audienceSummary(a: Audience, countryName: string): string {
  const who = a.account === 'member' ? 'signed-in people' : a.account === 'guest' ? 'people who are not signed in' : 'everyone';
  const where = a.platform === 'app' ? 'on the Android app' : a.platform === 'web' ? 'on the website' : 'on the app and the website';
  const place = a.city ? ` in ${a.city.replace(/_/g, ' ')}, ${countryName}` : a.state ? ` in ${a.state}, ${countryName}` : a.country ? ` in ${countryName}` : '';
  return `${who[0].toUpperCase()}${who.slice(1)} ${where}${place}.`;
}

export const BROADCAST_LIMITS = {
  title: 80,
  body: 240,
  url: 500,
} as const;

/** What the message screen shows when there is media: a still or a clip. */
export type BroadcastMediaKind = 'image' | 'video';

export type Broadcast = {
  title: string;
  body: string;
  /** Shown inside the notification itself. Android and the web both want a still. */
  imageUrl: string;
  /** Shown on the message screen the app opens. May be a video. */
  mediaUrl: string;
  mediaKind: BroadcastMediaKind;
  /** Where a tap goes. Empty means "open Mehfil and show the message". */
  link: string;
};

export const EMPTY_BROADCAST: Broadcast = {
  title: '',
  body: '',
  imageUrl: '',
  mediaUrl: '',
  mediaKind: 'image',
  link: '',
};

function text(v: unknown, max: number): string {
  const s = typeof v === 'string' ? v.trim() : '';
  return s.length > max ? s.slice(0, max) : s;
}

/** An https URL, or ''. Anything else is refused rather than escaped. */
export function safeUrl(v: unknown): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s || s.length > BROADCAST_LIMITS.url) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' || !u.hostname) return '';
    return u.toString();
  } catch {
    return '';
  }
}

/** A video by its extension, so the message screen knows what to draw. */
export function mediaKindOf(url: string): BroadcastMediaKind {
  const path = url.split('?')[0].toLowerCase();
  return /\.(mp4|webm|mov|m4v)$/.test(path) ? 'video' : 'image';
}

/**
 * Read what an admin typed into something that can be sent, or say why not.
 * The error is the sentence shown under the Send button, so it is written for
 * the merchant, not for a log.
 */
export function shapeBroadcast(
  raw: unknown,
): { ok: true; value: Broadcast } | { ok: false; error: string } {
  const o = (raw ?? {}) as Record<string, unknown>;
  const title = text(o.title, BROADCAST_LIMITS.title);
  const body = text(o.body, BROADCAST_LIMITS.body);
  if (!title) return { ok: false, error: 'A notification needs a title.' };
  if (!body) return { ok: false, error: 'A notification needs a line of text under the title.' };

  const imageUrl = safeUrl(o.imageUrl);
  if (o.imageUrl && !imageUrl) {
    return { ok: false, error: 'The picture link has to start with https://' };
  }
  const mediaUrl = safeUrl(o.mediaUrl);
  if (o.mediaUrl && !mediaUrl) {
    return { ok: false, error: 'The picture or video link has to start with https://' };
  }
  const link = safeUrl(o.link);
  if (o.link && !link) {
    return { ok: false, error: 'The link has to start with https://' };
  }

  return {
    ok: true,
    value: { title, body, imageUrl, mediaUrl, mediaKind: mediaKindOf(mediaUrl), link },
  };
}

/**
 * The FCM HTTP v1 body for a topic send.
 *
 * `notification` is what Android and the browser draw by themselves when the
 * app is not in front — the only way a killed app shows anything at all. The
 * same fields ride in `data` as well, because that is what a FOREGROUND app
 * reads, and because the message screen needs the media and the link, which
 * the notification block has no room for.
 *
 * Everything in `data` must be a string: FCM refuses anything else.
 */
export function fcmTopicMessage(
  b: Broadcast,
  target: string | { condition: string },
  id: string,
  clickUrl: string,
) {
  return {
    message: {
      ...(typeof target === 'string' ? { topic: target } : { condition: target.condition }),
      notification: {
        title: b.title,
        body: b.body,
        ...(b.imageUrl ? { image: b.imageUrl } : {}),
      },
      data: {
        kind: 'broadcast',
        id,
        title: b.title,
        body: b.body,
        imageUrl: b.imageUrl,
        mediaUrl: b.mediaUrl,
        mediaKind: b.mediaKind,
        link: b.link,
      },
      android: {
        priority: 'HIGH',
        notification: {
          channel_id: 'mehfil_broadcast',
          ...(b.imageUrl ? { image: b.imageUrl } : {}),
          /**
           * WHAT MAKES IT LOOK LIKE AN APP'S NOTIFICATION rather than a line
           * of text. None of this is the app's to decide — a message drawn by
           * Android from this block never wakes Dart, so everything about how
           * it looks is settled here or not at all.
           *
           * `image` above is what gives the expandable picture; these are the
           * rest of it: the brand tint on the small icon (the manifest names
           * the same colour as the default, this covers a sender that did
           * not), the icon itself, a heads-up rather than a silent row in the
           * list, and sound and vibration the listener can still turn off per
           * channel.
           */
          icon: 'ic_stat_mehfil',
          color: '#D4AF61',
          notification_priority: 'PRIORITY_HIGH',
          default_sound: true,
          default_vibrate_timings: true,
          // Shown in full on a locked screen: these are announcements, never
          // anything personal — the same message goes to everyone.
          visibility: 'PUBLIC',
          // No `click_action`: FCM would then build the tap intent with that
          // action, and an Android app without a matching intent-filter is
          // one where tapping the notification does nothing at all. Left
          // alone, the tap opens the launcher activity and firebase_messaging
          // hands the message to the app, which is what we want.
        },
      },
      webpush: {
        notification: {
          title: b.title,
          body: b.body,
          ...(b.imageUrl ? { image: b.imageUrl, icon: b.imageUrl } : {}),
        },
        fcm_options: { link: clickUrl },
      },
    },
  };
}
