import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  BROADCAST_LIMITS,
  fcmTopicMessage,
  mediaKindOf,
  safeUrl,
  shapeBroadcast,
} from './broadcast.ts';

/**
 * What may be sent to every Mehfil user at once.
 *
 * There is no undo on a notification, and the fields are the one place a
 * stranger's content (a pasted link, an image URL) reaches every listener —
 * so the rules here are the ones worth pinning. The app's twin is
 * test/broadcast_test.dart and the two must agree.
 */
const ok = (raw: unknown) => {
  const r = shapeBroadcast(raw);
  assert.ok(r.ok, r.ok ? '' : r.error);
  return r.value;
};

test('a notification needs words', () => {
  const noTitle = shapeBroadcast({ body: 'something' });
  assert.equal(noTitle.ok, false);
  const noBody = shapeBroadcast({ title: 'Mehfil' });
  assert.equal(noBody.ok, false);
  assert.equal(ok({ title: 'Mehfil', body: 'Something new' }).title, 'Mehfil');
});

test('long text is cut rather than refused', () => {
  const b = ok({ title: 'x'.repeat(200), body: 'y'.repeat(900) });
  assert.equal(b.title.length, BROADCAST_LIMITS.title);
  assert.equal(b.body.length, BROADCAST_LIMITS.body);
});

test('every link must be https, and nothing else is escaped into one', () => {
  assert.equal(safeUrl('https://mehfilmusic.vercel.app/x'), 'https://mehfilmusic.vercel.app/x');
  assert.equal(safeUrl('http://mehfilmusic.vercel.app'), '');
  assert.equal(safeUrl('javascript:alert(1)'), '');
  assert.equal(safeUrl('data:text/html;base64,AAAA'), '');
  assert.equal(safeUrl('intent://x'), '');
  assert.equal(safeUrl(''), '');

  const bad = shapeBroadcast({ title: 'a', body: 'b', link: 'javascript:alert(1)' });
  assert.equal(bad.ok, false, 'a bad link is reported, not silently dropped');
});

test('a video is told from a picture by its name', () => {
  assert.equal(mediaKindOf('https://x.test/a.mp4'), 'video');
  assert.equal(mediaKindOf('https://x.test/a.WEBM?v=2'), 'video');
  assert.equal(mediaKindOf('https://x.test/a.jpg'), 'image');
  assert.equal(mediaKindOf(''), 'image');
  assert.equal(ok({ title: 'a', body: 'b', mediaUrl: 'https://x.test/c.mov' }).mediaKind, 'video');
});

test('the wire message carries the same thing twice, on purpose', () => {
  const b = ok({
    title: 'New in Mehfil',
    body: 'Lyrics everywhere',
    imageUrl: 'https://x.test/a.jpg',
    mediaUrl: 'https://x.test/b.mp4',
    link: 'https://mehfilmusic.vercel.app/',
  });
  const m = fcmTopicMessage(b, 'all', 'b123', b.link) as {
    message: {
      topic: string;
      notification: { title: string; body: string; image?: string };
      data: Record<string, string>;
      android: { notification: { channel_id: string } };
      webpush: { fcm_options: { link: string } };
    };
  };
  assert.equal(m.message.topic, 'all');
  // The look of the drawn notification is settled here or not at all: Android
  // draws a message with a `notification` block without ever waking the app,
  // so a missing accent or priority cannot be put right on the phone.
  const an = (m.message.android as { notification: Record<string, unknown> }).notification;
  assert.equal(an.color, '#D4AF61');
  assert.equal(an.icon, 'ic_stat_mehfil');
  assert.equal(an.notification_priority, 'PRIORITY_HIGH');
  assert.equal(an.default_sound, true);
  assert.equal(an.visibility, 'PUBLIC');
  // The picture is what makes it expand, and it has to be in BOTH blocks:
  // the android one wins on a phone, the top-level one is all the web gets.
  assert.equal(an.image, 'https://x.test/a.jpg');
  // The notification block is what a killed app draws by itself…
  assert.equal(m.message.notification.title, 'New in Mehfil');
  assert.equal(m.message.notification.image, 'https://x.test/a.jpg');
  // …and the data block is what a running one reads, with the media and link
  // the notification has no room for.
  assert.equal(m.message.data.mediaUrl, 'https://x.test/b.mp4');
  assert.equal(m.message.data.mediaKind, 'video');
  assert.equal(m.message.data.id, 'b123');
  assert.equal(m.message.android.notification.channel_id, 'mehfil_broadcast');
  assert.equal(m.message.webpush.fcm_options.link, 'https://mehfilmusic.vercel.app/');
  // FCM refuses anything that is not a string in `data`.
  for (const v of Object.values(m.message.data)) assert.equal(typeof v, 'string');
});

test('an empty picture is left out of the wire message entirely', () => {
  const b = ok({ title: 'a', body: 'b' });
  const m = fcmTopicMessage(b, 'all', 'b1', 'https://mehfilmusic.vercel.app/') as {
    message: { notification: Record<string, unknown> };
  };
  assert.equal('image' in m.message.notification, false);
});
