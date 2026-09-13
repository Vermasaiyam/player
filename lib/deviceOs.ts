/**
 * Which kind of machine is reading the page — pure, so it can be tested, and
 * shared by the install bar, the Download page and the desktop card, so all
 * three agree about what "this device" is.
 */
export type DesktopOs = 'mac' | 'windows' | 'linux' | 'unix';

export const OS_LABEL: Record<DesktopOs, string> = {
  mac: 'Mac',
  windows: 'Windows',
  linux: 'Linux',
  unix: 'Unix',
};

/** The machine, in a sentence: "on your Mac", "on your Windows PC". */
export const MACHINE: Record<DesktopOs, string> = {
  mac: 'Mac',
  windows: 'Windows PC',
  linux: 'Linux machine',
  unix: 'Unix machine',
};

/** Every desktop OS, with [first] moved to the front — the visitor's own machine leads. */
export function osOrder(first: DesktopOs | null): DesktopOs[] {
  const all: DesktopOs[] = ['mac', 'windows', 'linux', 'unix'];
  return first ? [first, ...all.filter((o) => o !== first)] : all;
}

/**
 * The desktop OS, or null for a phone or tablet (where the desktop install
 * makes no sense — Android has the APK, iOS has Add to Home Screen).
 * iPadOS 13+ claims to be a Mac; the touch-point count gives it away.
 */
export function desktopOsFrom(ua: string, platform: string, maxTouchPoints: number): DesktopOs | null {
  if (/Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(ua)) return null;
  if (/Mac/i.test(platform) || /Macintosh|Mac OS X/i.test(ua)) {
    return maxTouchPoints > 1 ? null : 'mac';
  }
  if (/Win/i.test(platform) || /Windows/i.test(ua)) return 'windows';

  /**
   * THE UNIXES GO BEFORE THE LINUX TEST, NOT AFTER.
   *
   * Every BSD ships X11 in its user agent, so the `X11` branch below would
   * happily call a FreeBSD box "Linux" if it were reached first. Solaris and
   * AIX are worse off still: they match nothing at all, so they used to fall
   * through to `null` — and null means "this is a phone" to every caller, which
   * left a real desktop with no install offer on the page.
   */
  const both = `${platform} ${ua}`;
  if (/FreeBSD|OpenBSD|NetBSD|DragonFly|SunOS|Solaris|AIX|HP-?UX|Irix/i.test(both)) {
    return 'unix';
  }
  // ChromeOS stays under Linux on purpose: it installs sites exactly the way
  // desktop Chrome does, which is all this label is used to decide.
  if (/Linux|X11|CrOS|Ubuntu|Fedora|Debian/i.test(both)) return 'linux';
  return null;
}

/** How this browser installs a site as an app. */
export type InstallWay = 'prompt' | 'menu' | 'safari' | 'firefox';

/**
 * `prompt` when the browser has handed us its install event; otherwise the
 * menu path for Chromium browsers, Safari's File → Add to Dock, or Firefox,
 * which cannot install sites as apps at all.
 */
export function installWayFrom(ua: string, hasPrompt: boolean): InstallWay {
  if (hasPrompt) return 'prompt';
  if (/Firefox/i.test(ua)) return 'firefox';
  if (/Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Brave/i.test(ua)) return 'safari';
  return 'menu';
}

/** The device in hand, for deciding which install to lead with. */
export type DeviceKind = 'android' | 'ios' | 'desktop' | 'other';

/**
 * Which install this device can actually accept.
 *
 * `other` is a real answer, not a shrug: the classifier refuses to guess, and
 * DeviceOnly decides what to show such a visitor (the Android section, which is
 * what the page assumed for everyone before it could tell). Keeping that
 * decision at the point of use means this never has to lie about a device.
 *
 * iPadOS 13+ sends a desktop Mac user agent on purpose, so the touch-point
 * count is the only thing separating an iPad from a MacBook — and an iPad shown
 * the APK is the worst version of this page, since iOS cannot sideload at all.
 */
export function deviceKindFrom(ua: string, platform: string, maxTouchPoints: number): DeviceKind {
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(platform) && maxTouchPoints > 1)) return 'ios';
  if (desktopOsFrom(ua, platform, maxTouchPoints)) return 'desktop';
  return 'other';
}
