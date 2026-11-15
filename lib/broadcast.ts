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
export function fcmTopicMessage(b: Broadcast, topic: string, id: string, clickUrl: string) {
  return {
    message: {
      topic,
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
