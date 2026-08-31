import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDeployMeta } from './deployMeta.ts';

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
