/**
 * The questions people actually type before they find something like this —
 * and the honest answers, including where the answer is a limitation.
 *
 * ONE source for both the visible FAQ section and the FAQPage JSON-LD. Google
 * requires structured-data Q&A to be present on the page for a human to read;
 * schema describing answers that are not there is a guidelines violation, and
 * the usual outcome is the markup being ignored entirely. Keeping both from the
 * same array is what guarantees they can never drift apart.
 */

export type Faq = { q: string; a: string };

export const FAQS: Faq[] = [
  {
    q: 'How do I play a YouTube playlist without the feed and suggestions?',
    a: 'Paste the playlist link into Mehfil. It plays the list start to finish in a single screen — no recommendations, no thumbnail grid, no autoplay into unrelated videos.',
  },
  {
    q: 'Does Mehfil remove YouTube ads?',
    a: 'No. Playback runs through YouTube’s own privacy-enhanced embedded player, so whether an ad appears is YouTube’s decision. Nothing here blocks or strips ads. Embedded music playback is often uninterrupted, but that is not a guarantee.',
  },
  {
    q: 'Can I play a Spotify playlist for free?',
    a: 'You can import one. Spotify audio is DRM-protected and only Spotify’s own player can decode it, so nothing is streamed from Spotify. Mehfil reads the public track list — titles, artists, durations — matches each song to its YouTube video, and plays it from there. No Spotify account is needed.',
  },
  {
    q: 'Does it keep playing in the background or with the screen off?',
    a: 'Yes. Mehfil supports the Media Session API, so lockscreen artwork, headset buttons and notification controls all work. Installing it to the home screen gives the steadiest background playback. iOS Safari suspends non-native audio when the screen locks, which no web player can work around.',
  },
  {
    q: 'Is there a limit on playlist size?',
    a: 'YouTube’s embedded player hands over at most 200 tracks per playlist, and a Spotify import reads up to 100. When a list is longer than that, the interface says so rather than quietly truncating it.',
  },
  {
    q: 'Are lyrics available, and do they scroll with the song?',
    a: 'Yes, where they exist. Lyrics come from LRCLIB, a free and open database that also provides time-synced lyrics, so lines highlight in time with playback and tapping a line seeks to it.',
  },
  {
    q: 'Which links can I paste?',
    a: 'YouTube playlists and videos, YouTube Music playlists and albums, and Spotify playlists, albums and single tracks. Mixes and radio lists, Watch Later and Liked Videos cannot be embedded by YouTube, and Mehfil says so instead of failing silently.',
  },
  {
    q: 'Do I need an account, and does it cost anything?',
    a: 'Neither. There is no sign-up, no account and no payment. Saved playlists live in your own browser’s storage, not on a server.',
  },
];
