import assert from 'node:assert/strict';
import test from 'node:test';
import {
  androidInstall,
  needsUpdate,
  STALE_MS,
  type DeviceSlot,
  type Latest,
} from './appRelease.ts';

/**
 * Two ways to get this wrong, and both are visible to a listener: telling
 * somebody who has the app to install it, and telling somebody on the newest
 * build to update. The rules that decide it are here.
 */

const NOW = 1_800_000_000_000;
const LATEST: Latest = { versionCode: 33, versionName: '1.5.0', apkUrl: null };

const slot = (over: Partial<DeviceSlot> = {}): DeviceSlot => ({
  platform: 'android',
  version: '1.4.7',
  build: '32',
  at: NOW - 1000,
  ...over,
});

test('a browser slot is not an app', () => {
  assert.equal(androidInstall([slot({ platform: 'web', build: undefined })], NOW), null);
  assert.equal(androidInstall([], NOW), null);
});

test('an app that has been writing recently counts as installed', () => {
  assert.deepEqual(androidInstall([slot()], NOW), { build: 32, version: '1.4.7' });
});

test('a slot nobody has touched in months is not evidence of an install', () => {
  // Uninstalled, signed out of, abandoned — all the same from here, and all
  // better served by offering the app again than by hiding the offer forever.
  assert.equal(androidInstall([slot({ at: NOW - STALE_MS - 1 })], NOW), null);
  assert.equal(androidInstall([slot({ at: 0 })], NOW), null);
});

test('the furthest-ahead device is the one judged', () => {
  // A current phone and a forgotten tablet: the phone in the hand is unknowable,
  // so silence beats nagging the wrong one.
  const found = androidInstall([slot({ build: '20' }), slot({ build: '33' })], NOW);
  assert.equal(found?.build, 33);
  assert.equal(needsUpdate(found!, LATEST), false);
});

test('behind the published build means an update', () => {
  assert.equal(needsUpdate({ build: 32, version: '1.4.7' }, LATEST), true);
  assert.equal(needsUpdate({ build: 33, version: '1.5.0' }, LATEST), false);
  // Ahead of the manifest (a local build) is not "behind".
  assert.equal(needsUpdate({ build: 40, version: '1.6.0' }, LATEST), false);
});

test('without a build number the version name decides, and never cries wolf', () => {
  // Every CI build reuses the name and only moves the number, so an equal name
  // can only ever mean "no update", never a false one.
  assert.equal(needsUpdate({ build: 0, version: '1.4.7' }, LATEST), true);
  assert.equal(needsUpdate({ build: 0, version: '1.5.0' }, LATEST), false);
  assert.equal(needsUpdate({ build: 0, version: '' }, { ...LATEST, versionName: '' }), false);
});
