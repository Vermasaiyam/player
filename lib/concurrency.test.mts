import assert from 'node:assert/strict';
import test from 'node:test';
import { singleflight, inflightCount } from './singleflight.ts';
import { rateLimit } from './ratelimit.ts';

/**
 * The two pieces that decide what happens under load. Both are pure enough to
 * check without a server: singleflight counts calls, and rateLimit takes `now`
 * as an argument specifically so a burst can be replayed in microseconds.
 */

test('singleflight collapses a burst into one upstream call', async () => {
  let calls = 0;
  const work = async () => {
    calls++;
    await new Promise((r) => setTimeout(r, 20));
    return 'title';
  };

  const results = await Promise.all(
    Array.from({ length: 500 }, () => singleflight('video:abc', work)),
  );

  assert.equal(calls, 1, '500 concurrent readers must produce one upstream request');
  assert.ok(
    results.every((r) => r === 'title'),
    'every caller still gets the answer',
  );
  assert.equal(inflightCount(), 0, 'the key is released once it settles');
});

test('singleflight does not memoise — a later call runs again', async () => {
  let calls = 0;
  const work = async () => {
    calls++;
    return calls;
  };

  assert.equal(await singleflight('k', work), 1);
  assert.equal(await singleflight('k', work), 2, 'caching results is the caller’s job, not ours');
});

test('a failed flight is retried rather than remembered as a failure', async () => {
  let calls = 0;
  const failing = async () => {
    calls++;
    throw new Error('upstream 503');
  };

  await assert.rejects(singleflight('flaky', failing));
  assert.equal(inflightCount(), 0, 'a rejection must still release the key');
  await assert.rejects(singleflight('flaky', failing));
  assert.equal(calls, 2, 'the next caller gets a fresh attempt');
});

test('rateLimit spends the bucket, then refuses with a usable Retry-After', () => {
  const limit = { capacity: 5, refillPerSec: 1 };
  const t0 = 1_000_000;

  for (let i = 0; i < 5; i++) {
    assert.equal(rateLimit('ip-a', limit, t0).ok, true, `request ${i + 1} is within capacity`);
  }

  const denied = rateLimit('ip-a', limit, t0);
  assert.equal(denied.ok, false, 'the sixth request in the same instant is refused');
  assert.ok(denied.retryAfter >= 1, 'and is told how long to wait');
});

test('a bucket refills over time, and never past capacity', () => {
  const limit = { capacity: 5, refillPerSec: 1 };
  const t0 = 2_000_000;

  for (let i = 0; i < 5; i++) rateLimit('ip-b', limit, t0);
  assert.equal(rateLimit('ip-b', limit, t0).ok, false);

  // Two seconds later: two tokens back, and only two.
  assert.equal(rateLimit('ip-b', limit, t0 + 2000).ok, true);
  assert.equal(rateLimit('ip-b', limit, t0 + 2000).ok, true);
  assert.equal(rateLimit('ip-b', limit, t0 + 2000).ok, false, 'refill is not a free reset');

  // An hour idle must not bank an hour of tokens.
  let allowed = 0;
  for (let i = 0; i < 50; i++) if (rateLimit('ip-b', limit, t0 + 3_600_000).ok) allowed++;
  assert.equal(allowed, 5, 'a long idle refills to capacity, no further');
});

test('one heavy client cannot spend another client’s budget', () => {
  const limit = { capacity: 3, refillPerSec: 1 };
  const t0 = 3_000_000;

  for (let i = 0; i < 3; i++) rateLimit('noisy', limit, t0);
  assert.equal(rateLimit('noisy', limit, t0).ok, false);
  assert.equal(rateLimit('quiet', limit, t0).ok, true, 'buckets are per key');
});
