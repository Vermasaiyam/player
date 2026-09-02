import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDeployMeta, planTag } from './deployMeta.ts';

/**
 * A wrong answer here puts a git tag on the wrong commit, which then looks
 * authoritative. So the cases that matter are the ones where it must refuse.
 */

const page = (content: string) =>
  `<html><head><meta charset="utf-8"/><meta name="mehfil-deploy" content="${content}"/></head></html>`;

test('reads the stamp and the short sha', () => {
  assert.deepEqual(parseDeployMeta(page('prod-2026-08-31-2021 a1eede0')), {
    tag: 'prod-2026-08-31-2021',
    sha: 'a1eede0',
  });
});

test('a full 40-char sha is fine too', () => {
  const sha = 'a1eede0'.padEnd(40, '0');
  assert.equal(parseDeployMeta(page(`prod-2026-01-01-0000 ${sha}`))?.sha, sha);
});

test('no stamp at all is null, not a throw — that is a local build', () => {
  assert.equal(parseDeployMeta('<html><head></head></html>'), null);
});

test('refuses a stamp with no sha, rather than tagging something arbitrary', () => {
  assert.equal(parseDeployMeta(page('prod-2026-08-31-2021')), null);
});

test('refuses a malformed stamp or a non-hex sha', () => {
  assert.equal(parseDeployMeta(page('prod-2026-8-31-2021 a1eede0')), null);
  assert.equal(parseDeployMeta(page('dev-2026-08-31-2021 a1eede0')), null);
  assert.equal(parseDeployMeta(page('prod-2026-08-31-2021 zzzzzzz')), null);
  assert.equal(parseDeployMeta(page('prod-2026-08-31-2021 a1e')), null);
});

test('is not fooled by another meta tag on the page', () => {
  const html =
    '<meta name="description" content="prod-2026-08-31-2021 a1eede0"/>' +
    page('prod-2026-09-01-0930 bbbbbbb');
  assert.equal(parseDeployMeta(html)?.tag, 'prod-2026-09-01-0930');
});

/**
 * The tag-naming decision. The first case here is a deploy that failed in CI
 * while being perfectly tagged already.
 */

test('a free name is simply used', () => {
  assert.deepEqual(
    planTag({ tag: 'prod-2026-09-02-0101', sha: '82b591a', liveCommit: 'aaa', existingCommit: null }),
    { verb: 'create', tag: 'prod-2026-09-02-0101' },
  );
});

test('the name already on the live commit is left alone, not treated as a clash', () => {
  assert.deepEqual(
    planTag({ tag: 'prod-2026-09-02-0101', sha: '82b591a', liveCommit: 'aaa', existingCommit: 'aaa' }),
    { verb: 'already', tag: 'prod-2026-09-02-0101' },
  );
});

test('two builds in one minute disambiguate instead of failing', () => {
  // The stamp has minute resolution, so this is a real possibility — and a
  // live deploy must never be left untagged because of a name collision.
  assert.deepEqual(
    planTag({ tag: 'prod-2026-09-02-0101', sha: '82b591a', liveCommit: 'aaa', existingCommit: 'bbb' }),
    { verb: 'create', tag: 'prod-2026-09-02-0101-82b591a' },
  );
});
