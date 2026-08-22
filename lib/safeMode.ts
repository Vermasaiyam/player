/**
 * The compliance switch.
 *
 * Set `NEXT_PUBLIC_SAFE_MODE=1` and the features that break a third party's
 * terms turn OFF for that deployment:
 *   - JioSaavn audio (a private API + decrypting their media URLs) — playback
 *     falls back to the plain YouTube embed, so there is no background audio.
 *   - Hiding YouTube's own branding on the video — the player shows its title,
 *     logo and centre button as YouTube intends.
 *   - The non-YouTube playlist importers (Spotify/Apple/etc. scraping).
 *
 * UNSET — the default — leaves everything exactly as it was. Nothing about the
 * app changes unless this is deliberately turned on.
 *
 * `NEXT_PUBLIC_` so the same value is inlined for the browser and readable in
 * the API routes, from one variable.
 */
export const SAFE_MODE = process.env.NEXT_PUBLIC_SAFE_MODE === '1';
