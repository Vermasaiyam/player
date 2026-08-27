/**
 * What the Android app does that this website cannot.
 *
 * EVERY LINE WAS CHECKED AGAINST THE APP BEFORE IT WAS WRITTEN. That is the
 * whole method: a list of things the website already does is not a reason to
 * install anything, and a claim that turns out to be false is worse than no
 * list at all — the download is the moment someone decides to trust this.
 *
 * Left out on purpose, because the website does them too: signing in and having
 * your library follow you, bringing a YouTube channel across, synced lyrics,
 * speed. Real features, no reason to install.
 *
 * ONE array for both the homepage section and `/download`, so the two pages can
 * never end up promising different things.
 */

export type AppExtra = { title: string; body: string };

export const APP_EXTRAS: AppExtra[] = [
  {
    title: 'Download the whole playlist',
    body: 'One song, a handful, or every track in the list — as audio, or as the video. It downloads in the background and you can stop any of it at any point.',
  },
  {
    title: 'Then play it with no signal',
    body: 'On a flight, on the underground, out where there are no bars. What you have downloaded plays the same as it does here.',
  },
  {
    title: 'Search for any song at all',
    body: 'Not only the ones you have already played. Type a name, get the song, press play — no link to find, nothing to paste.',
  },
  {
    title: 'Every song survives a locked screen',
    body: 'Not most of them. Lock the phone or open something else and it carries on, with the song and the controls where you expect them.',
  },
  {
    title: 'Watch it, then walk away',
    body: 'Full screen, double-tap to skip, the same speed control. Leave the app mid-video and the song hands itself over to the audio and keeps going.',
  },
  {
    title: 'On your home screen',
    body: 'A small widget showing what is playing. Tap it and you are back where you were.',
  },
];
