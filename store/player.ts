import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Station } from '@/lib/firebase';
import { track } from '@/lib/firebase';

export type Track = { id: string; title?: string; artist?: string };
export type SavedList = { list: string; title: string; count: number; savedAt: number };

export type Repeat = 'off' | 'all';

type State = {
  /** The live IFrame player, created on first load. Never persisted. */
  player: YT.Player | null;
  playerReady: boolean;
  /** First user gesture happened — browsers only allow audible playback after it. */
  unlocked: boolean;

  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;

  listId: string | null;
  listTitle: string;
  tracks: Track[];
  index: number;
  truncated: boolean;

  playing: boolean;
  buffering: boolean;
  position: number;
  duration: number;

  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: Repeat;

  library: SavedList[];
  stations: Station[];

  queueOpen: boolean;
  libraryOpen: boolean;
};

type Actions = {
  set: (patch: Partial<State>) => void;

  toggle: () => void;
  next: () => void;
  prev: () => void;
  playAt: (index: number) => void;
  seek: (seconds: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  toggleRepeat: () => void;

  saveToLibrary: (entry: SavedList) => void;
  removeFromLibrary: (list: string) => void;
};

export const usePlayer = create<State & Actions>()(
  persist(
    (set, get) => ({
      player: null,
      playerReady: false,
      unlocked: false,

      status: 'idle',
      error: null,

      listId: null,
      listTitle: '',
      tracks: [],
      index: 0,
      truncated: false,

      playing: false,
      buffering: false,
      position: 0,
      duration: 0,

      volume: 80,
      muted: false,
      shuffle: false,
      repeat: 'all',

      library: [],
      stations: [],

      queueOpen: false,
      libraryOpen: false,

      set: (patch) => set(patch),

      toggle: () => {
        const { player, playing } = get();
        if (!player) return;
        if (playing) player.pauseVideo();
        else player.playVideo();
        // Optimistic: the state-change event confirms it a beat later.
        set({ playing: !playing, unlocked: true });
        track(playing ? 'pause' : 'play', { index: get().index });
      },

      next: () => {
        get().player?.nextVideo();
        set({ unlocked: true, position: 0 });
        track('skip_next');
      },

      prev: () => {
        const { player, position } = get();
        if (!player) return;
        // Restart the track first, like every real player does.
        if (position > 4) player.seekTo(0, true);
        else player.previousVideo();
        set({ unlocked: true, position: 0 });
        track('skip_prev');
      },

      playAt: (index) => {
        const { player, tracks } = get();
        if (!player || index < 0 || index >= tracks.length) return;
        player.playVideoAt(index);
        set({ index, position: 0, unlocked: true, playing: true });
        track('select_track', { index });
      },

      seek: (seconds) => {
        get().player?.seekTo(seconds, true);
        set({ position: seconds });
      },

      setVolume: (volume) => {
        const clamped = Math.max(0, Math.min(100, Math.round(volume)));
        const { player } = get();
        player?.setVolume(clamped);
        if (clamped > 0 && get().muted) player?.unMute();
        set({ volume: clamped, muted: clamped === 0 ? get().muted : false });
      },

      toggleMute: () => {
        const { player, muted } = get();
        if (muted) player?.unMute();
        else player?.mute();
        set({ muted: !muted });
      },

      toggleShuffle: () => {
        const next = !get().shuffle;
        get().player?.setShuffle(next);
        set({ shuffle: next });
        track('toggle_shuffle', { on: next });
      },

      toggleRepeat: () => {
        const next: Repeat = get().repeat === 'off' ? 'all' : 'off';
        get().player?.setLoop(next === 'all');
        set({ repeat: next });
        track('toggle_repeat', { mode: next });
      },

      saveToLibrary: (entry) =>
        set({
          library: [entry, ...get().library.filter((l) => l.list !== entry.list)].slice(0, 40),
        }),

      removeFromLibrary: (list) => set({ library: get().library.filter((l) => l.list !== list) }),
    }),
    {
      name: 'mehfil.v1',
      // Rehydrated manually in <PlayerHost/> to keep SSR markup and the first
      // client render identical.
      skipHydration: true,
      partialize: (s) => ({
        library: s.library,
        volume: s.volume,
        muted: s.muted,
        shuffle: s.shuffle,
        repeat: s.repeat,
        listId: s.listId,
        listTitle: s.listTitle,
      }),
    },
  ),
);
