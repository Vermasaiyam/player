import assert from 'node:assert/strict';
import test from 'node:test';

/**
 * A browser told to block site data does not hide `localStorage` — it leaves
 * the property there and THROWS when anything reads it, `typeof` included.
 * That is how a counter nobody can see took the whole page down: the read sat
 * in a `useMemo`, the SecurityError walked out of it, and the error boundary
 * caught a white screen. Every one of these must answer with its empty value
 * instead.
 */
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  get() {
    const err = new Error("Failed to read the 'localStorage' property from 'Window': Access is denied for this document.");
    err.name = 'SecurityError';
    throw err;
  },
});

const { readStats } = await import('./stats.ts');
const { readSongs } = await import('./songIndex.ts');
const { readPlayLog, recordPlay, noteHeard } = await import('./playLog.ts');

test('blocked storage: listening stats read as empty, never throw', () => {
  const s = readStats();
  assert.equal(s.songs, 0);
  assert.equal(s.seconds, 0);
});

test('blocked storage: the song index reads as empty, never throws', () => {
  assert.deepEqual(readSongs(), []);
});

test('blocked storage: the play log reads empty and writes are dropped quietly', () => {
  assert.deepEqual(readPlayLog(), []);
  assert.doesNotThrow(() => recordPlay('abc123', 'A song', 'An artist'));
  assert.doesNotThrow(() => noteHeard('abc123', 30_000, 200_000));
});
