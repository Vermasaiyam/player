import { usePlayer } from '@/store/player';

/**
 * The guided tour, as data.
 *
 * Each step names the thing it is pointing at, what to say about it, and
 * anything that has to happen first — opening the queue, entering theater mode,
 * scrolling down the page. Keeping that as a list rather than a chain of
 * callbacks is what makes the sequence reviewable: you can read the whole tour
 * top to bottom without following code.
 *
 * `target` is a data attribute rather than a class, so restyling anything cannot
 * silently break the tour by moving a class name.
 *
 * A step whose target is not on screen is skipped, not fatal. Half the controls
 * only exist once a playlist is loaded, so the tour adapts instead of pointing
 * at nothing — and `needsTrack` marks the steps that require one.
 */

export type TourStep = {
  id: string;
  /** Value of the data-tour attribute to highlight. Null centres the card. */
  target: string | null;
  title: string;
  body: string;
  /** Only shown when a playlist is loaded. */
  needsTrack?: boolean;
  /**
   * Only shown when one is NOT — for the paste box, which the player replaces
   * the moment a playlist loads. Without this the second step of the tour lit
   * up an empty screen and talked about a box that was not there.
   */
  needsEmpty?: boolean;
  /** Put the app in the state this step describes. */
  before?: () => void;
  /** Undo anything `before` opened, so the next step starts clean. */
  after?: () => void;
  /** Where the bubble sits relative to the target. */
  place?: 'top' | 'bottom' | 'left' | 'right';
};

const store = () => usePlayer.getState();

/** Closes every panel, so one step's state never leaks into the next. */
function closePanels(): void {
  store().set({ queueOpen: false, libraryOpen: false, lyricsOpen: false });
}

export const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    target: null,
    title: 'Welcome to Mehfil',
    body: 'Play any playlist — YouTube, Spotify, Apple Music, JioSaavn, Gaana or Deezer — on one calm screen, as audio or video, and listen together in a jam. Here is a quick look around. Leave any time with Escape or Skip.',
  },
  {
    id: 'paste',
    target: 'paste',
    title: 'Search, or paste a link',
    body: 'Type a song or an artist to search — your library and the whole catalogue, with artists too. Or paste a playlist link from YouTube, Spotify, Apple Music, JioSaavn, Gaana or Deezer and it runs from the first track to the last.',
    needsEmpty: true,
    place: 'bottom',
    before: closePanels,
  },
  {
    id: 'artwork',
    target: 'artwork',
    title: 'What is playing',
    body: 'The song, the artist and the artwork for whatever is on. Tap Watch video underneath to see the video instead of just hearing it.',
    needsTrack: true,
    place: 'bottom',
    before: closePanels,
  },
  {
    id: 'progress',
    target: 'progress',
    title: 'Move through the song',
    body: 'Drag the bar to jump anywhere. The times either side show how far in you are and how long the song runs.',
    needsTrack: true,
    place: 'top',
  },
  {
    id: 'transport',
    target: 'transport',
    title: 'Play, skip, shuffle, repeat',
    body: 'Play and pause in the middle, skip either side. The outer two shuffle the order and repeat the playlist. Your spacebar also plays and pauses.',
    needsTrack: true,
    place: 'top',
  },
  {
    id: 'settings',
    target: 'settings',
    title: 'Speed and video size',
    body: 'Change how fast the music plays, and — while watching a video — how large the picture is. A smaller picture uses less data, which helps on a weak connection.',
    needsTrack: true,
    place: 'top',
  },
  {
    id: 'lyrics',
    target: 'lyrics-open',
    title: 'Words, in time with the music',
    body: 'Where lyrics are available, each line lights up as it is sung — and tapping a line jumps straight to that moment.',
    needsTrack: true,
    place: 'top',
    before: () => store().set({ lyricsOpen: true, queueOpen: false, libraryOpen: false }),
    after: () => store().set({ lyricsOpen: false }),
  },
  {
    id: 'queue',
    target: 'queue-open',
    title: 'Everything coming up',
    body: 'Every song in the playlist, in order. Tap one to jump to it — and drag a row, or use the arrows on it, to rearrange the order.',
    place: 'left',
    before: () => store().set({ queueOpen: true, libraryOpen: false, lyricsOpen: false }),
    after: () => store().set({ queueOpen: false }),
  },
  {
    id: 'library',
    target: 'library-open',
    title: 'Keep the ones you like',
    body: 'Save a playlist and it is here next time. Sign in (top of the page) to keep your library on every device — or skip that, and it stays on this one.',
    place: 'left',
    before: () => store().set({ libraryOpen: true, queueOpen: false, lyricsOpen: false }),
    after: () => store().set({ libraryOpen: false }),
  },
  {
    id: 'change',
    // NOTE: targets the player's "More" button (data-tour="change-list").
    target: 'change-list',
    title: 'More to do here',
    body: 'The heart likes a song. This More button holds the rest — change or add to a playlist, save, share the song or the playlist, and open on YouTube or Spotify.',
    needsTrack: true,
    place: 'top',
    before: closePanels,
  },
  // The two below came with the blocking and reporting work, and neither was
  // findable: the first question asked about each was "where is that?". Both
  // sit in the library panel, so they share its `before`/`after`.
  {
    id: 'blocked',
    target: 'library-open',
    title: 'Never play this again',
    body: 'A song you cannot stand, or a whole artist: the menu on any song blocks it, and it then never plays — not in a mix, not when a playlist reaches it. A blocked song stays visible, greyed with a ⊘, so you can see why it was skipped. The Blocked list here takes any of it back.',
    place: 'left',
    before: () => store().set({ libraryOpen: true, queueOpen: false, lyricsOpen: false }),
    after: () => store().set({ libraryOpen: false }),
  },
  {
    id: 'report',
    target: 'library-open',
    title: 'Tell us when something is wrong',
    body: '"Report a problem with the site", at the bottom of this panel, reaches us about anything at all — it does not have to be about a song, and it does not need an account.',
    place: 'left',
    before: () => store().set({ libraryOpen: true, queueOpen: false, lyricsOpen: false }),
    after: () => store().set({ libraryOpen: false }),
  },
  {
    id: 'about',
    target: 'about',
    title: 'The rest of it',
    body: 'Further down the page there are answers to the usual questions — how big a playlist can be, whether it keeps playing when your screen locks, and what happens on a weak connection.',
    place: 'top',
    before: closePanels,
  },
  {
    id: 'done',
    target: null,
    title: 'That is everything',
    body: 'Paste a link and enjoy it. You can run this tour again whenever you like — the button is at the top of the page.',
    before: closePanels,
  },
];

const SEEN_KEY = 'mehfil:tour:seen';

/** Whether this browser has been shown the tour before. */
export function tourSeen(): boolean {
  try {
    return window.localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    // Storage blocked: treat as seen, so a first-run tour cannot reappear on
    // every single visit and become the thing people remember about the app.
    return true;
  }
}

export function markTourSeen(): void {
  try {
    window.localStorage.setItem(SEEN_KEY, '1');
  } catch {
    /* nothing to do */
  }
}
