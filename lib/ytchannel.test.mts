import assert from 'node:assert/strict';
import test from 'node:test';
import { channelPath, parseChannelData, parseChannelPage } from './ytchannelParse.ts';

/**
 * `channelPath` is a trust boundary: whatever it returns is concatenated into a
 * URL the SERVER fetches. A permissive parser here is a request-forgery hole,
 * so the refusals matter more than the acceptances.
 */

test('the shapes people actually paste are accepted', () => {
  assert.equal(channelPath('https://www.youtube.com/@tseries'), '@tseries');
  assert.equal(channelPath('https://www.youtube.com/@tseries/playlists'), '@tseries');
  assert.equal(channelPath('https://m.youtube.com/@t.series_1/videos'), '@t.series_1');
  assert.equal(channelPath('  @tseries  '), '@tseries', 'a bare handle, as copied from the app');
  assert.equal(channelPath('youtube.com/@tseries'), '@tseries', 'no scheme');
  assert.equal(
    channelPath('https://www.youtube.com/channel/UCq-Fj5jknLsUf-MWSy4_brA'),
    'channel/UCq-Fj5jknLsUf-MWSy4_brA',
  );
  assert.equal(channelPath('UCq-Fj5jknLsUf-MWSy4_brA'), 'channel/UCq-Fj5jknLsUf-MWSy4_brA');
  assert.equal(channelPath('https://www.youtube.com/user/tseries'), 'user/tseries');
  assert.equal(channelPath('https://www.youtube.com/c/tseries'), 'c/tseries');
  // The @ or the domain left off — all still accepted as the handle.
  assert.equal(channelPath('saiyam5'), '@saiyam5', 'a bare name, no @ and no domain');
  assert.equal(channelPath('youtube.com/saiyam5'), '@saiyam5', 'no @ in the path');
  assert.equal(channelPath('https://www.youtube.com/saiyam5'), '@saiyam5', 'no @, full url');
  assert.equal(channelPath('@saiyam5'), '@saiyam5');
});

test('nothing that could redirect the fetch gets through', () => {
  assert.equal(channelPath('https://evil.com/@tseries'), null, 'another host');
  assert.equal(channelPath('https://youtube.com.evil.com/@x'), null, 'host that merely starts right');
  assert.equal(channelPath('https://www.youtube.com/@a/../../admin'), null, 'traversal in the handle');
  assert.equal(channelPath('https://www.youtube.com/channel/notachannelid'), null, 'wrong id shape');
  assert.equal(channelPath('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), null, 'a video, not a channel');
  assert.equal(channelPath('https://www.youtube.com/'), null, 'no path at all');
  assert.equal(channelPath(''), null);
  assert.equal(channelPath('@'), null, 'an empty handle');
  assert.equal(channelPath('https://www.youtube.com/@a b'), null, 'a space in the handle');
  assert.equal(channelPath('@' + 'a'.repeat(200)), null, 'absurdly long');
});

/** A cut-down copy of the node shape a real channel page uses. */
const lockup = (contentId: string, contentType: string, title: string, badge?: string) => ({
  lockupViewModel: {
    contentId,
    contentType,
    metadata: { lockupMetadataViewModel: { title: { content: title } } },
    contentImage: {
      collectionThumbnailViewModel: {
        primaryThumbnail: {
          thumbnailViewModel: {
            overlays: badge
              ? [{ thumbnailOverlayBadgeViewModel: { thumbnailBadges: [{ thumbnailBadgeViewModel: { text: badge } }] } }]
              : [],
          },
        },
      },
    },
  },
});

test('playlists are read, and videos on the same page are not', () => {
  const page = parseChannelData({
    metadata: { channelMetadataRenderer: { title: 'T-Series' } },
    contents: [
      lockup('PL9bw4S5ePsEFXg-VBA_DR9zOfdC8cpZ17', 'LOCKUP_CONTENT_TYPE_PLAYLIST', 'Best of Nora', '24 videos'),
      // YouTube files plenty of ordinary music playlists as podcasts.
      lockup('PLdCQOsQ9MM6M', 'LOCKUP_CONTENT_TYPE_PODCAST', 'Ramayana', '1 video'),
      // A video lockup: same node shape, must not be swept in.
      lockup('dQw4w9WgXcQ', 'LOCKUP_CONTENT_TYPE_VIDEO', 'Never Gonna Give You Up', '3:33'),
    ],
  });

  assert.equal(page.channel, 'T-Series');
  assert.deepEqual(page.playlists.map((p) => p.list), ['PL9bw4S5ePsEFXg-VBA_DR9zOfdC8cpZ17', 'PLdCQOsQ9MM6M']);
  assert.equal(page.playlists[0].title, 'Best of Nora');
  assert.equal(page.playlists[0].count, 24);
  assert.equal(page.playlists[1].count, 1);
});

test('the same playlist twice on a page is kept once', () => {
  const one = lockup('PL9bw4S5ePsEFXg-VBA_DR9zOfdC8cpZ17', 'LOCKUP_CONTENT_TYPE_PLAYLIST', 'Best of Nora', '2 videos');
  const page = parseChannelData({ contents: [one, { shelf: { items: [one] } }] });
  assert.equal(page.playlists.length, 1);
});

test('a page that cannot be read is empty rather than wrong', () => {
  // An empty result and a channel with no playlists look identical, which is
  // why the route turns both into the same honest message.
  assert.equal(parseChannelPage('<html>signed out, no data here</html>'), null);
  assert.equal(parseChannelPage('var ytInitialData = {not json};</script>'), null);
  assert.deepEqual(parseChannelData({}).playlists, []);
  assert.deepEqual(parseChannelData(null).playlists, []);
});

test('a badge that is not a count reads as unknown, not as zero songs', () => {
  const page = parseChannelData({
    contents: [lockup('PLaaaaaaaaaaaa', 'LOCKUP_CONTENT_TYPE_PLAYLIST', 'Mix', 'LIVE')],
  });
  assert.equal(page.playlists[0].count, 0);
});

test('a badge counting in thousands is read as a number', () => {
  const page = parseChannelData({
    contents: [lockup('PLaaaaaaaaaaaa', 'LOCKUP_CONTENT_TYPE_PLAYLIST', 'Everything', '1,204 videos')],
  });
  assert.equal(page.playlists[0].count, 1204);
});
