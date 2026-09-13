import assert from 'node:assert/strict';
import test from 'node:test';
import { desktopOsFrom, deviceKindFrom, installWayFrom, osOrder } from './deviceOs.ts';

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
  assert.deepEqual(osOrder('linux'), ['linux', 'mac', 'windows', 'unix']);
  assert.deepEqual(osOrder('windows'), ['windows', 'mac', 'linux', 'unix']);
  assert.deepEqual(osOrder('mac'), ['mac', 'windows', 'linux', 'unix']);
  assert.deepEqual(osOrder(null), ['mac', 'windows', 'linux', 'unix']);
});

test('install route follows the browser', () => {
  assert.equal(installWayFrom(WIN_UA, true), 'prompt');
  assert.equal(installWayFrom(WIN_UA, false), 'menu');
  assert.equal(installWayFrom(MAC_UA, false), 'safari');
  assert.equal(installWayFrom('Mozilla/5.0 (X11; Linux x86_64; rv:125.0) Gecko/20100101 Firefox/125.0', false), 'firefox');
  // Chrome on a Mac also says "Safari" — it is not Safari.
  assert.equal(installWayFrom(MAC_UA.replace('Version/17.4', 'Chrome/124.0'), false), 'menu');
});

/**
 * The three-way split the Download page branches on. Getting `ios` wrong is the
 * expensive one: an iPhone cannot sideload at all, so offering it the APK is a
 * button that can never work.
 */

test('each device is offered the thing it can actually install', () => {
  assert.equal(deviceKindFrom(ANDROID_UA, 'Linux armv8l', 5), 'android');
  assert.equal(deviceKindFrom(IPHONE_UA, 'iPhone', 5), 'ios');
  assert.equal(deviceKindFrom(MAC_UA, 'MacIntel', 0), 'desktop');
  assert.equal(deviceKindFrom(WIN_UA, 'Win32', 0), 'desktop');
  assert.equal(deviceKindFrom(LINUX_UA, 'Linux x86_64', 0), 'desktop');
});

test('an iPad is iOS, however much it insists it is a Mac', () => {
  // iPadOS 13+ sends a desktop Mac user agent on purpose. Only the touch-point
  // count separates it from a MacBook — and an iPad offered the APK is the
  // worst version of this page.
  assert.equal(deviceKindFrom(MAC_UA, 'MacIntel', 5), 'ios');
  assert.equal(deviceKindFrom(MAC_UA, 'MacIntel', 0), 'desktop', 'a real Mac');
});

test('an unrecognised device is its own answer, not a guess', () => {
  // `other` rather than forcing it into one of the three: DeviceOnly decides
  // what to DO about it (it shows such a visitor the Android section, which is
  // what the page assumed for everyone before it could tell), and keeping that
  // decision at the point of use means the classifier never has to lie.
  assert.equal(deviceKindFrom('SomeNewBrowser/1.0', '', 0), 'other');
});

/**
 * Every desktop must land on SOME branch. `null` here does not mean "unknown",
 * it means "phone" to every caller — so a real computer that matched nothing
 * was shown no install offer at all.
 */

const FREEBSD_UA = 'Mozilla/5.0 (X11; FreeBSD amd64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const SOLARIS_UA = 'Mozilla/5.0 (X11; SunOS i86pc) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const CROS_UA = 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

test('the unixes are recognised as unix, not mistaken for Linux', () => {
  // Every BSD ships X11 in its user agent, so an X11 test that ran first would
  // quietly relabel all of these "Linux".
  assert.equal(desktopOsFrom(FREEBSD_UA, 'FreeBSD amd64', 0), 'unix');
  assert.equal(desktopOsFrom(SOLARIS_UA, 'SunOS i86pc', 0), 'unix');
  assert.equal(desktopOsFrom('Mozilla/5.0 (X11; OpenBSD amd64)', 'OpenBSD amd64', 0), 'unix');
  assert.equal(desktopOsFrom('Mozilla/5.0 (X11; NetBSD amd64)', 'NetBSD amd64', 0), 'unix');
  assert.equal(desktopOsFrom('Mozilla/5.0 (X11; AIX 7.2)', 'AIX', 0), 'unix');
});

test('ChromeOS stays under Linux, deliberately', () => {
  // It installs sites exactly the way desktop Chrome does, which is the only
  // thing this label decides.
  assert.equal(desktopOsFrom(CROS_UA, 'Linux x86_64', 0), 'linux');
});

test('a distro name alone is enough to be a Linux desktop', () => {
  assert.equal(desktopOsFrom('Mozilla/5.0 (Ubuntu; Linux x86_64)', '', 0), 'linux');
  assert.equal(desktopOsFrom('Mozilla/5.0 (Fedora; x86_64)', '', 0), 'linux');
});

test('the unixes are desktops to the Download page too', () => {
  assert.equal(deviceKindFrom(FREEBSD_UA, 'FreeBSD amd64', 0), 'desktop');
  assert.equal(deviceKindFrom(SOLARIS_UA, 'SunOS i86pc', 0), 'desktop');
});

test('a unix visitor sees their own system first too', () => {
  assert.deepEqual(osOrder('unix'), ['unix', 'mac', 'windows', 'linux']);
});
