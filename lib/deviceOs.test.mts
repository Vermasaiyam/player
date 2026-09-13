import assert from 'node:assert/strict';
import test from 'node:test';
import { desktopOsFrom, installWayFrom, osOrder } from './deviceOs.ts';

const MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
const WIN_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const LINUX_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

test('desktop machines are told apart', () => {
  assert.equal(desktopOsFrom(MAC_UA, 'MacIntel', 0), 'mac');
  assert.equal(desktopOsFrom(WIN_UA, 'Win32', 0), 'windows');
  assert.equal(desktopOsFrom(LINUX_UA, 'Linux x86_64', 0), 'linux');
});

test('phones and tablets are not desktops', () => {
  assert.equal(desktopOsFrom(ANDROID_UA, 'Linux armv8l', 5), null);
  assert.equal(desktopOsFrom(IPHONE_UA, 'iPhone', 5), null);
  // iPadOS pretends to be a Mac; touch points give it away.
  assert.equal(desktopOsFrom(MAC_UA, 'MacIntel', 5), null);
});

test('the visitor’s own system leads the list', () => {
  assert.deepEqual(osOrder('linux'), ['linux', 'mac', 'windows']);
  assert.deepEqual(osOrder('windows'), ['windows', 'mac', 'linux']);
  assert.deepEqual(osOrder('mac'), ['mac', 'windows', 'linux']);
  assert.deepEqual(osOrder(null), ['mac', 'windows', 'linux']);
});

test('install route follows the browser', () => {
  assert.equal(installWayFrom(WIN_UA, true), 'prompt');
  assert.equal(installWayFrom(WIN_UA, false), 'menu');
  assert.equal(installWayFrom(MAC_UA, false), 'safari');
  assert.equal(installWayFrom('Mozilla/5.0 (X11; Linux x86_64; rv:125.0) Gecko/20100101 Firefox/125.0', false), 'firefox');
  // Chrome on a Mac also says "Safari" — it is not Safari.
  assert.equal(installWayFrom(MAC_UA.replace('Version/17.4', 'Chrome/124.0'), false), 'menu');
});
