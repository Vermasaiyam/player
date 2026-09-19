import { NextResponse } from 'next/server';

/**
 * The newest published Android build, so the site can tell somebody their app
 * is behind and hand them the update.
 *
 * A PROXY, because the manifest cannot be read from a page: GitHub serves
 * release assets with no `Access-Control-Allow-Origin`, so the browser refuses
 * it. Same file the app's own updater reads (services/update_service.dart) —
 * one source of truth for "what is the current build", not a number kept in
 * sync by hand here.
 *
 * Cached for an hour at the edge. Releases happen by hand, a few times a month;
 * an hour late on a version number costs nobody anything and keeps a popular
 * day from turning into a few thousand requests at GitHub.
 */

export const runtime = 'nodejs';

const MANIFEST =
  'https://github.com/Vermasaiyam/mehfil-releases/releases/latest/download/latest.json';
const HOUR = 3600;

export async function GET() {
  try {
    const res = await fetch(MANIFEST, {
      next: { revalidate: HOUR },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return NextResponse.json(null);
    // Served as application/octet-stream, so parse the text ourselves.
    const data = JSON.parse(await res.text()) as {
      versionCode?: number;
      versionName?: string;
      apkUrl?: string;
    };
    const versionCode = Number(data.versionCode);
    if (!Number.isFinite(versionCode) || versionCode <= 0) return NextResponse.json(null);
    return NextResponse.json(
      {
        versionCode,
        versionName: String(data.versionName ?? ''),
        // Only ever our own releases: this URL becomes a download button.
        apkUrl:
          typeof data.apkUrl === 'string' &&
          data.apkUrl.startsWith('https://github.com/Vermasaiyam/')
            ? data.apkUrl
            : null,
      },
      { headers: { 'Cache-Control': 'public, max-age=1800, s-maxage=3600' } },
    );
  } catch {
    // Offline, blocked, malformed — the caller falls back to the plain offer.
    return NextResponse.json(null);
  }
}
