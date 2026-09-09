import assert from 'node:assert/strict';
import test from 'node:test';
import { LIMITS, MAX_PER_SESSION, describe, shapeReport, shouldSend } from './errorReport.ts';

/**
 * A report is the one document a stranger's browser may write without an
 * account, so the shaping must be the thing that keeps it small — the rules
 * only refuse what slips past. And a throwing render loop must cost one write.
 */

const base = { kind: 'error' as const, url: 'https://m.app/x?list=secret#frag', ua: 'UA', deploy: 'prod-1 abc', trace: [] };

test('bounds every field and keeps only the path of the url', () => {
  const doc = shapeReport({
    ...base,
    error: new Error('m'.repeat(2000)),
    ua: 'u'.repeat(1000),
    trace: Array.from({ length: 500 }, (_, i) => ({ t: i, kind: 'yt:state', detail: { s: 'BUFFERING' } })),
  });
  assert.equal(doc.url, '/x');
  assert.ok(doc.message.length <= LIMITS.message);
  assert.ok(doc.ua.length <= LIMITS.ua);
  assert.ok(doc.trace.length <= LIMITS.trace);
  // The END of the trace survives — the entries nearest the failure.
  assert.ok(doc.trace.endsWith(']'));
  assert.ok(doc.trace.includes('"t":499'));
});

test('describes non-Error throws without blowing up', () => {
  assert.equal(describe('boom').message, 'boom');
  assert.equal(describe({ message: 'obj' }).message, 'obj');
  assert.equal(describe(undefined).message, 'unknown');
  assert.equal(describe({ a: 1 }).message, '{"a":1}');
});

test('sends a distinct error once, and stops at the session cap', () => {
  const seen = new Set<string>();
  assert.equal(shouldSend({ kind: 'error', message: 'same' }, seen), true);
  assert.equal(shouldSend({ kind: 'error', message: 'same' }, seen), false);
  assert.equal(shouldSend({ kind: 'rejection', message: 'same' }, seen), true);
  for (let i = 0; i < MAX_PER_SESSION; i++) shouldSend({ kind: 'error', message: `n${i}` }, seen);
  assert.equal(shouldSend({ kind: 'error', message: 'one more' }, seen), false);
});
