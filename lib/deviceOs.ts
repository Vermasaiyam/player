/**
 * Which kind of machine is reading the page — pure, so it can be tested, and
 * shared by the install bar, the Download page and the desktop card, so all
 * three agree about what "this device" is.
 */
export type DesktopOs = 'mac' | 'windows' | 'linux';

export const OS_LABEL: Record<DesktopOs, string> = {
  mac: 'Mac',
  windows: 'Windows',
  linux: 'Linux',
};

/** The machine, in a sentence: "on your Mac", "on your Windows PC". */
export const MACHINE: Record<DesktopOs, string> = {
  mac: 'Mac',
  windows: 'Windows PC',
  linux: 'Linux machine',
};

/** Every desktop OS, with [first] moved to the front — the visitor's own machine leads. */
export function osOrder(first: DesktopOs | null): DesktopOs[] {
  const all: DesktopOs[] = ['mac', 'windows', 'linux'];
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
  if (/Linux|X11|CrOS/i.test(platform) || /Linux|X11|CrOS/i.test(ua)) return 'linux';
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
