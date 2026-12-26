import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adLink, audioAdDue, audioCreatives, creativesFor, DEFAULT_REELS_LABEL, emptyAdsConfig, hasWords, reelMediaUrl,
  HOUSE_AD_IDS, HOUSE_ADS, MAX_FALLBACK_URLS, mediaCandidates,
  parseAdItem, parseAdsConfig, placementMatches, popupAllowed, safeLink,
} from './adsConfig.ts';

/** A config with the spot between songs on, and whatever else the case needs. */
const withAudio = (audio: Record<string, unknown>) =>
  parseAdsConfig({ enabled: true, audio: { enabled: true, ...audio } });

test('no document, junk or missing fields → everything off', () => {
  for (const raw of [undefined, null, 'nope', 42, {}, { enabled: 'yes' }]) {
    const cfg = parseAdsConfig(raw);
    assert.equal(cfg.enabled, false);
    assert.equal(cfg.banner.enabled, false);
    assert.deepEqual(creativesFor(cfg, 'banner'), []);
  }
});

test('only https links survive', () => {
  assert.equal(safeLink('https://nirmaan.ai/'), 'https://nirmaan.ai/');
  for (const bad of ['javascript:alert(1)', 'http://nirmaan.ai', 'data:text/html,x', 'intent://x', '', 'nirmaan.ai']) {
    assert.equal(safeLink(bad), '', bad);
  }
});

test('an image with no usable url is dropped, not half-rendered', () => {
  assert.equal(parseAdItem({ kind: 'image', url: 'javascript:x' }), null);
  assert.equal(parseAdItem({ kind: 'video', url: '' }), null);
  assert.equal(parseAdItem({ kind: 'builtin' })?.kind, 'builtin');
  assert.equal(parseAdItem('nope'), null);
});

test('fallback links: https only, capped at 5, in order after the primary', () => {
  const many = Array.from({ length: 8 }, (_, i) => `https://cdn.example.com/${i}.mp4`);
  const item = parseAdItem({ kind: 'video', url: 'https://cdn.example.com/0main.mp4', fallbackUrls: many })!;
  assert.equal(item.fallbackUrls!.length, MAX_FALLBACK_URLS);
  assert.deepEqual(item.fallbackUrls, many.slice(0, MAX_FALLBACK_URLS));
  assert.deepEqual(mediaCandidates(item), ['https://cdn.example.com/0main.mp4', ...many.slice(0, MAX_FALLBACK_URLS)]);

  // A bad one among good ones is dropped, not kept as a dead candidate.
  const mixed = parseAdItem({
    kind: 'image', url: 'https://cdn.example.com/a.png',
    fallbackUrls: ['javascript:x', 'https://cdn.example.com/b.png', ''],
  })!;
  assert.deepEqual(mixed.fallbackUrls, ['https://cdn.example.com/b.png']);

  // None given: the field is absent, and the primary is the only candidate.
  const none = parseAdItem({ kind: 'image', url: 'https://cdn.example.com/a.png' })!;
  assert.equal(none.fallbackUrls, undefined);
  assert.deepEqual(mediaCandidates(none), ['https://cdn.example.com/a.png']);
});

test('strings are clamped and lists are not capped', () => {
  const long = 'x'.repeat(500);
  const cfg = parseAdsConfig({
    enabled: true,
    banner: { enabled: true, items: Array.from({ length: 50 }, () => ({ kind: 'builtin', title: long })) },
  });
  assert.equal(cfg.banner.items.length, 50);
  assert.equal(cfg.banner.items[0].title.length, 300);
});

test('a format with no items shows the house cards; master off shows nothing', () => {
  const on = parseAdsConfig({ enabled: true, banner: { enabled: true } });
  assert.deepEqual(creativesFor(on, 'banner'), HOUSE_ADS);
  const off = parseAdsConfig({ enabled: false, banner: { enabled: true } });
  assert.deepEqual(creativesFor(off, 'banner'), []);
});

test('links carry UTM and fall back to the global default', () => {
  const cfg = parseAdsConfig({ enabled: true, defaultLink: 'https://nirmaan.ai/x', utmCampaign: 'diwali' });
  const url = new URL(adLink(cfg, { ...HOUSE_ADS[0], link: '' }, 'popup'));
  assert.equal(url.origin + url.pathname, 'https://nirmaan.ai/x');
  assert.equal(url.searchParams.get('utm_source'), 'mehfil');
  assert.equal(url.searchParams.get('utm_medium'), 'popup');
  assert.equal(url.searchParams.get('utm_campaign'), 'diwali');
});

test('a default link cleared by the admin stays cleared', () => {
  const cfg = parseAdsConfig({ enabled: true, defaultLink: '' });
  assert.equal(cfg.defaultLink, '');
  assert.equal(adLink(cfg, { ...HOUSE_ADS[0], link: '' }, 'popup'), '');
});

test('a document that never mentions a default still gets the built-in link', () => {
  assert.equal(parseAdsConfig({ enabled: true }).defaultLink, 'https://nirmaan.ai');
});

test('one plain card among linked ones opens nothing', () => {
  const cfg = parseAdsConfig({ enabled: true, defaultLink: 'https://nirmaan.ai' });
  assert.equal(adLink(cfg, { ...HOUSE_ADS[0], link: '', noLink: true }, 'banner'), '');
  // Its neighbours are untouched.
  assert.ok(adLink(cfg, { ...HOUSE_ADS[0], link: '' }, 'banner').startsWith('https://nirmaan.ai'));
});

test('placement: nothing ticked means nowhere', () => {
  assert.equal(placementMatches([], '/'), false);
  assert.equal(placementMatches(['/'], '/'), true);
  assert.equal(placementMatches(['/'], '/faq'), false);
  assert.equal(placementMatches(['/faq'], '/faq/'), true);
  assert.equal(placementMatches(['/playlist'], '/playlist/abc'), true);
  assert.equal(placementMatches(['/playlist'], '/playlists'), false);
});

test('frequency caps', () => {
  const hour = 3600_000;
  const base = { everyHours: 6, shownThisSession: false, now: 100 * hour };
  assert.equal(popupAllowed({ ...base, frequency: 'session', lastShownAt: 99 * hour }), true);
  assert.equal(popupAllowed({ ...base, shownThisSession: true, frequency: 'session', lastShownAt: null }), false);
  assert.equal(popupAllowed({ ...base, frequency: 'daily', lastShownAt: 99 * hour }), false);
  assert.equal(popupAllowed({ ...base, frequency: 'daily', lastShownAt: 70 * hour }), true);
  assert.equal(popupAllowed({ ...base, frequency: 'hours', lastShownAt: 95 * hour }), false);
  assert.equal(popupAllowed({ ...base, frequency: 'hours', lastShownAt: 93 * hour }), true);
});

test('an empty config is inert', () => {
  const cfg = emptyAdsConfig();
  for (const f of ['banner', 'popup', 'corner'] as const) assert.deepEqual(creativesFor(cfg, f), []);
});

test('audio ad: off unless the admin said when', () => {
  const cfg = parseAdsConfig({ enabled: true, audio: { enabled: true } }).audio;
  const base = { cfg, songsThisSession: 50, songsSinceAd: 50, minutesSinceAd: 999, minutesSinceStart: 999, adsThisHour: 0, adsToday: 0 };
  assert.equal(audioAdDue(base), false); // neither everySongs nor everyMinutes set
  assert.equal(audioAdDue({ ...base, cfg: { ...cfg, everySongs: 3 } }), true);
  assert.equal(audioAdDue({ ...base, cfg: { ...cfg, everyMinutes: 20 } }), true);
});

test('audio ad: every guard rail can say no', () => {
  const cfg = parseAdsConfig({
    enabled: true,
    audio: { enabled: true, everySongs: 3, notBeforeSongs: 2, minGapMinutes: 15, maxPerHour: 2, maxPerDay: 8 },
  }).audio;
  const ok = { cfg, songsThisSession: 10, songsSinceAd: 3, minutesSinceAd: 20, minutesSinceStart: 20, adsThisHour: 0, adsToday: 0 };
  assert.equal(audioAdDue(ok), true);
  assert.equal(audioAdDue({ ...ok, songsThisSession: 1 }), false);  // first songs of a session
  assert.equal(audioAdDue({ ...ok, songsSinceAd: 2 }), false);      // not enough songs yet
  assert.equal(audioAdDue({ ...ok, minutesSinceAd: 5 }), false);    // minimum gap
  assert.equal(audioAdDue({ ...ok, adsThisHour: 2 }), false);       // hourly cap
  assert.equal(audioAdDue({ ...ok, adsToday: 8 }), false);          // daily cap
  assert.equal(audioAdDue({ ...ok, blocked: true }), false);        // jam / offline / tour
  assert.equal(audioAdDue({ ...ok, cfg: { ...cfg, enabled: false } }), false);
});

test('audio clip url must be https, and the card falls back to a builtin', () => {
  const cfg = parseAdsConfig({ enabled: true, audio: { enabled: true, clipUrl: 'http://x/a.mp3', item: 'junk' } }).audio;
  assert.equal(cfg.clipUrl, '');
  assert.equal(cfg.item.kind, 'builtin');
  assert.equal(cfg.maxSeconds, 30);
});

test('the new slot formats follow the master switch too', () => {
  const on = parseAdsConfig({ enabled: true, playerStrip: { enabled: true }, announce: { enabled: true }, listCard: { enabled: true, everyRows: 999 } });
  assert.deepEqual(creativesFor(on, 'playerStrip'), HOUSE_ADS);
  assert.deepEqual(creativesFor(on, 'announce'), HOUSE_ADS);
  assert.equal(on.listCard.everyRows, 50); // clamped
  const off = parseAdsConfig({ enabled: false, playerStrip: { enabled: true } });
  assert.deepEqual(creativesFor(off, 'playerStrip'), []);
});

test('a picture can carry the words too', () => {
  const on = parseAdItem({
    kind: 'image',
    url: 'https://cdn.example.com/a.png',
    title: 'Diwali sale',
    cta: 'Shop',
  })!;
  assert.equal(on.overlay, true);
  assert.equal(hasWords(on), true);

  const off = parseAdItem({
    kind: 'image',
    url: 'https://cdn.example.com/a.png',
    title: 'Diwali sale',
    overlay: false,
  })!;
  assert.equal(off.overlay, false);

  const bare = parseAdItem({ kind: 'image', url: 'https://cdn.example.com/a.png' })!;
  assert.equal(hasWords(bare), false);
});

test('the built-in creatives are a choice, not a given', () => {
  const on = { enabled: true, banner: { enabled: true, appScreens: ['home'] } };

  // No `house` key at all = every default, which is what every existing
  // document looks like. Nothing changes for them.
  const all = parseAdsConfig(on);
  assert.deepEqual(all.houseAds, HOUSE_AD_IDS);
  assert.equal(creativesFor(all, 'banner').length, HOUSE_AD_IDS.length);
  assert.ok(creativesFor(all, 'banner').some((i) => i.title === 'Coming soon'));

  // Keep one.
  const one = parseAdsConfig({ ...on, house: ['coming-soon'] });
  assert.deepEqual(one.houseAds, ['coming-soon']);
  assert.deepEqual(
    creativesFor(one, 'banner').map((i) => i.title),
    ['Coming soon'],
  );

  // Unknown ids are dropped and the order is ours, not the document's.
  const odd = parseAdsConfig({ ...on, house: ['nope', 'coming-soon', 'own-app'] });
  assert.deepEqual(odd.houseAds, ['own-app', 'coming-soon']);

  // Keep none: a format with no pictures of its own shows nothing. A real
  // choice, and it must not silently fall back to the house ads.
  const none = parseAdsConfig({ ...on, house: [] });
  assert.deepEqual(none.houseAds, []);
  assert.deepEqual(creativesFor(none, 'banner'), []);

  // ...but the format's own creatives are untouched by any of it.
  const mine = parseAdsConfig({
    ...on,
    house: [],
    banner: {
      enabled: true,
      appScreens: ['home'],
      items: [{ kind: 'image', url: 'https://cdn.example.com/a.png' }],
    },
  });
  assert.equal(creativesFor(mine, 'banner').length, 1);
});

test('a format can run on one platform only', () => {
  const both = parseAdsConfig({
    enabled: true,
    banner: { enabled: true, webPages: ['/'] },
  });
  assert.equal(both.banner.app, true);
  assert.equal(both.banner.web, true);
  assert.ok(creativesFor(both, 'banner').length > 0);

  // Turned on for the app only: the website shows nothing, however many
  // pages are ticked.
  const appOnly = parseAdsConfig({
    enabled: true,
    banner: { enabled: true, web: false, webPages: ['/'] },
  });
  assert.deepEqual(creativesFor(appOnly, 'banner'), []);

  // Turned on for the website only: still shown here.
  const webOnly = parseAdsConfig({
    enabled: true,
    banner: { enabled: true, app: false, webPages: ['/'] },
  });
  assert.ok(creativesFor(webOnly, 'banner').length > 0);
});

test('the button on a creative is a choice', () => {
  const on = parseAdItem({ kind: 'builtin', title: 'Hi' })!;
  assert.equal(on.showCta, true);
  const off = parseAdItem({ kind: 'builtin', title: 'Hi', showCta: false })!;
  assert.equal(off.showCta, false);
});


test('the built-in NirmaanAI spot is there by default', () => {
  const spots = audioCreatives(withAudio({}));
  assert.equal(spots.length, 1);
  assert.equal(spots[0].clipUrl, ''); // empty = the bundled clip
  assert.equal(spots[0].title, HOUSE_ADS[0].title);
});

test('their own spots play in turn, after the built-in one', () => {
  const spots = audioCreatives(
    withAudio({
      items: [
        { kind: 'builtin', title: 'One', clipUrl: 'https://x.test/1.mp3' },
        { kind: 'builtin', title: 'Two', clipUrl: 'https://x.test/2.mp3' },
      ],
    }),
  );
  assert.deepEqual(spots.map((s) => s.title), ['Want your own app?', 'One', 'Two']);
  assert.deepEqual(spots.map((s) => s.clipUrl ?? ''), ['', 'https://x.test/1.mp3', 'https://x.test/2.mp3']);
});

test('the built-in one can be dropped, leaving only theirs', () => {
  const spots = audioCreatives(
    withAudio({
      useBuiltin: false,
      items: [{ kind: 'builtin', title: 'Mine', clipUrl: 'https://x.test/1.mp3' }],
    }),
  );
  assert.deepEqual(spots.map((s) => s.title), ['Mine']);
});

test('no built-in and no spots of their own means no spot at all', () => {
  assert.equal(audioCreatives(withAudio({ useBuiltin: false })).length, 0);
});

test('a spot with words but no file of its own plays the built-in clip', () => {
  const spots = audioCreatives(
    withAudio({ useBuiltin: false, items: [{ kind: 'builtin', title: 'Words only' }] }),
  );
  assert.equal(spots.length, 1);
  assert.ok(!spots[0].clipUrl);
});

test('a sound file must be https, like every other link', () => {
  const spots = audioCreatives(
    withAudio({
      useBuiltin: false,
      items: [{ kind: 'builtin', title: 'Bad', clipUrl: 'javascript:alert(1)' }],
    }),
  );
  assert.ok(!spots[0].clipUrl);
});

test('a document from before this folds its single clip in as one spot', () => {
  const spots = audioCreatives(
    withAudio({
      useBuiltin: false,
      clipUrl: 'https://x.test/old.mp3',
      item: { kind: 'builtin', title: 'Old card' },
    }),
  );
  assert.equal(spots.length, 1);
  assert.equal(spots[0].title, 'Old card');
  assert.equal(spots[0].clipUrl, 'https://x.test/old.mp3');
});

test('the sound file survives a parse', () => {
  const item = parseAdItem({ kind: 'builtin', title: 'A', clipUrl: 'https://x.test/a.mp3' })!;
  assert.equal(item.clipUrl, 'https://x.test/a.mp3');
});

/**
 * THE SPOTLIGHT FEED. A format that gets a whole page has to be impossible to
 * turn on by accident, and impossible to open empty: those are the two ways a
 * full-screen ad goes wrong, and both are decided here rather than in the UI.
 */
test('the feed is off, unnamed and empty by default', () => {
  const cfg = parseAdsConfig({ enabled: true });
  assert.equal(cfg.reels.enabled, false);
  assert.equal(cfg.reels.label, DEFAULT_REELS_LABEL);
  assert.equal(cfg.reels.startMuted, false);
  assert.deepEqual(creativesFor(cfg, 'reels'), []);
});

test('a switched-off reel is kept in the list but never played', () => {
  const cfg = parseAdsConfig({
    enabled: true,
    reels: { enabled: true, items: [
      { kind: 'video', url: 'https://x.test/a.mp4', active: false },
      { kind: 'video', url: 'https://x.test/b.mp4' },
    ] },
  });
  assert.equal(cfg.reels.items.length, 2);
  assert.equal(cfg.reels.items[0].active, false);
  assert.deepEqual(creativesFor(cfg, 'reels').map((i) => i.url), ['https://x.test/b.mp4']);
});

test('a reel needs a real file — house cards are never a feed', () => {
  const cfg = parseAdsConfig({
    enabled: true,
    reels: {
      enabled: true,
      items: [
        { kind: 'builtin', title: 'Words only' },
        { kind: 'video', url: 'https://res.cloudinary.com/demo/video/upload/dog.mp4', title: 'A reel' },
        { kind: 'image', url: 'javascript:alert(1)', title: 'Nope' },
      ],
    },
  });
  const items = creativesFor(cfg, 'reels');
  assert.equal(items.length, 1, 'the builtin and the bad url are both out');
  assert.equal(items[0].title, 'A reel');
});

test('the feed obeys the platform switch and the master switch', () => {
  const doc = {
    enabled: true,
    reels: {
      enabled: true,
      web: false,
      items: [{ kind: 'image', url: 'https://x.test/a.jpg' }],
    },
  };
  assert.deepEqual(creativesFor(parseAdsConfig(doc), 'reels'), [],
    'app-only means nothing on the website');
  assert.equal(
    creativesFor(parseAdsConfig({ ...doc, reels: { ...doc.reels, web: true } }), 'reels').length,
    1,
  );
  assert.deepEqual(
    creativesFor(parseAdsConfig({ ...doc, enabled: false, reels: { ...doc.reels, web: true } }), 'reels'),
    [],
    'the master switch still wins',
  );
});

test('a blank or missing name falls back, a real one is kept', () => {
  assert.equal(parseAdsConfig({ reels: { label: '   ' } }).reels.label, DEFAULT_REELS_LABEL);
  assert.equal(parseAdsConfig({ reels: { label: ' Nazara ' } }).reels.label, 'Nazara');
});

test('a reel carries its own link, and may carry none', () => {
  const cfg = parseAdsConfig({
    enabled: true,
    defaultLink: 'https://nirmaan.ai',
    reels: {
      enabled: true,
      items: [
        { kind: 'video', url: 'https://x.test/a.mp4', link: 'https://example.test/a' },
        { kind: 'video', url: 'https://x.test/b.mp4', noLink: true },
        { kind: 'video', url: 'https://x.test/c.mp4' },
      ],
    },
  });
  const [own, none, fallback] = creativesFor(cfg, 'reels');
  assert.match(adLink(cfg, own, 'reels'), /^https:\/\/example\.test\/a\?/);
  assert.equal(adLink(cfg, none, 'reels'), '', 'a poster opens nothing');
  assert.match(adLink(cfg, fallback, 'reels'), /^https:\/\/nirmaan\.ai\/?\?/);
  assert.match(adLink(cfg, own, 'reels'), /utm_medium=reels/);
});

test('the light version for a weak or metered connection is smaller still', () => {
  const v = 'https://res.cloudinary.com/demo/video/upload/v1795/promo.mp4';
  assert.equal(reelMediaUrl(v, true, true), 'https://res.cloudinary.com/demo/video/upload/q_auto:low,w_480,c_limit/v1795/promo.mp4');
});

test('a plain Cloudinary reel is asked for at screen size, anything else is left alone', () => {
  const v = 'https://res.cloudinary.com/demo/video/upload/v1795/promo.mp4';
  assert.equal(reelMediaUrl(v, true), 'https://res.cloudinary.com/demo/video/upload/q_auto,w_720,c_limit/v1795/promo.mp4');
  assert.equal(
    reelMediaUrl('https://res.cloudinary.com/demo/image/upload/v1/a.jpg', false),
    'https://res.cloudinary.com/demo/image/upload/q_auto,w_1080,c_limit/v1/a.jpg',
  );
  const t = 'https://res.cloudinary.com/demo/video/upload/c_fill,ar_9:16,w_720/dog.mp4';
  assert.equal(reelMediaUrl(t, true), t, 'already transformed: as given');
  assert.equal(reelMediaUrl('https://x.test/video/upload/v1/a.mp4', true), 'https://x.test/video/upload/v1/a.mp4');
  assert.equal(reelMediaUrl(v, false), v, 'wrong kind: untouched');
});

test('there is no limit on how many reels the feed can hold', () => {
  const items = Array.from({ length: 150 }, (_, i) => ({ kind: 'video', url: `https://x.test/${i}.mp4` }));
  const cfg = parseAdsConfig({ enabled: true, reels: { enabled: true, items } });
  assert.equal(cfg.reels.items.length, 150);
  assert.equal(creativesFor(cfg, 'reels').length, 150);
});

test('a public cloud share link in a media field becomes the file itself', async () => {
  const { safeMediaLink } = await import('./adsConfig.ts');
  const d = 'https://drive.usercontent.google.com/download?id=AbC_123-x&export=download&confirm=t';
  // Google Drive: every shape of share link, and the docs.google.com twin
  assert.equal(safeMediaLink('https://drive.google.com/file/d/AbC_123-x/view?usp=sharing'), d);
  assert.equal(safeMediaLink('https://drive.google.com/open?id=AbC_123-x'), d);
  assert.equal(safeMediaLink('https://drive.google.com/uc?export=download&id=AbC_123-x'), d);
  assert.equal(safeMediaLink('https://docs.google.com/uc?id=AbC_123-x'), d);
  assert.equal(safeMediaLink('https://drive.google.com/drive/folders/AbC_123-x'), 'https://drive.google.com/drive/folders/AbC_123-x'); // a folder is not a file
  // Dropbox: dl=0 off, raw=1 on, the key kept
  assert.equal(
    safeMediaLink('https://www.dropbox.com/scl/fi/abc/clip.mp4?rlkey=xyz&dl=0'),
    'https://www.dropbox.com/scl/fi/abc/clip.mp4?rlkey=xyz&raw=1',
  );
  assert.equal(safeMediaLink('https://www.dropbox.com/s/abc/p.png'), 'https://www.dropbox.com/s/abc/p.png?raw=1');
  // OneDrive: the shares API, token = base64url of the link without padding
  for (const link of ['https://1drv.ms/v/s!AbCdEf?e=x', 'https://onedrive.live.com/redir?resid=A!1&authkey=!B']) {
    const tok = Buffer.from(new URL(link).toString()).toString('base64url');
    assert.equal(safeMediaLink(link), `https://api.onedrive.com/v1.0/shares/u!${tok}/root/content`);
  }
  // GitHub blob → raw
  assert.equal(
    safeMediaLink('https://github.com/o/r/blob/main/ads/a b.png'),
    'https://raw.githubusercontent.com/o/r/main/ads/a%20b.png',
  );
  assert.equal(safeMediaLink('https://github.com/o/r'), 'https://github.com/o/r');
  // everything else is untouched; http and junk are dropped
  assert.equal(safeMediaLink('https://res.cloudinary.com/x/a.mp4'), 'https://res.cloudinary.com/x/a.mp4');
  assert.equal(safeMediaLink('http://drive.google.com/file/d/A/view'), '');
  assert.equal(safeMediaLink('not a url'), '');
});
