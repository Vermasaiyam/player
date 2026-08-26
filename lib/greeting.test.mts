import assert from 'node:assert/strict';
import test from 'node:test';
import { greetingFor } from './greeting.ts';

/**
 * Festival dates are hand-verified fixed entries (a computed wrong Diwali is
 * worse than no Diwali), so the failure mode is a stale copy-paste — which is
 * exactly what happened: 2026 carried 2024's Janmashtami date (26 Aug). These
 * pin the date so it cannot drift back silently. Noon local time so nothing
 * rolls into an adjacent day.
 */
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12, 0, 0);

test('Janmashtami 2026 is 4 September, not 26 August', () => {
  assert.equal(greetingFor(at(2026, 9, 4)).hello, 'Happy Janmashtami');
  assert.notEqual(greetingFor(at(2026, 8, 26)).hello, 'Happy Janmashtami');
});

test('the corrected 2026/2027 lunar dates hold', () => {
  // Holi is the colour day (Rangwali), not Holika Dahan the night before.
  assert.equal(greetingFor(at(2026, 3, 4)).hello, 'Happy Holi');
  assert.notEqual(greetingFor(at(2026, 3, 3)).hello, 'Happy Holi');
  assert.equal(greetingFor(at(2027, 9, 4)).hello, 'Happy Ganesh Chaturthi');
  assert.equal(greetingFor(at(2027, 10, 29)).hello, 'Happy Diwali');
});

test('a wildcard festival applies in any year', () => {
  assert.equal(greetingFor(at(2026, 12, 25)).hello, 'Merry Christmas');
  assert.equal(greetingFor(at(2031, 12, 25)).hello, 'Merry Christmas');
});

test('an ordinary day falls back to a non-empty time-of-day greeting', () => {
  const g = greetingFor(at(2026, 8, 26));
  assert.ok(g.hello.length > 0);
  assert.notEqual(g.hello, 'Happy Janmashtami');
});
