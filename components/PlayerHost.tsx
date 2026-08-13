'use client';

import { useEffect } from 'react';
import { usePlayer } from '@/store/player';
import { destroyPlayer, restoreSession, syncPlaylist } from '@/lib/actions';
import { applyCaps } from '@/lib/device';
import { initPerformance, track as logEvent } from '@/lib/firebase';
import { thumbUrl } from '@/lib/format';
import { MOUNT_ID } from '@/lib/yt';

/**
 * Mount point plus every side effect around playback: progress ticks, load
 * watchdog, OS media controls, keyboard shortcuts. Renders nothing visible —
 * the UI reads the store. The embed itself is built lazily in lib/actions.
 */
export default function PlayerHost() {
  // ── boot ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    const c = applyCaps();
    initPerformance();
    logEvent('app_open', { lite: c.lite, slow_network: c.slowNetwork, cores: c.cores });

    // Saved prefs first, then whatever the link (or last session) asked for.
    void Promise.resolve(usePlayer.persist.rehydrate()).then(restoreSession);
    return destroyPlayer;
  }, []);

  // ── progress ticks ────────────────────────────────────────────────────────
  useEffect(() => {
    const id = window.setInterval(() => {
      const { player, playing, duration, set } = usePlayer.getState();
      if (!player?.getCurrentTime || !playing) return;
      const position = player.getCurrentTime() || 0;
      const live = player.getDuration() || duration;
      set({ position, duration: live });
      publishPosition(position, live);
    }, 500);
    return () => window.clearInterval(id);
  }, []);

  // ── a list that never reports back is a dead list ─────────────────────────
  useEffect(
    () =>
      usePlayer.subscribe((state, prev) => {
        if (state.status !== 'loading' || prev.status === 'loading') return;
        let waited = 0;
        const id = window.setInterval(() => {
          waited += 700;
          syncPlaylist();
          const s = usePlayer.getState();
          if (s.status !== 'loading' || s.tracks.length) return window.clearInterval(id);
          if (waited >= 15_000) {
            window.clearInterval(id);
            s.set({
              status: 'error',
              error: 'No response from YouTube for that list. Check the link or your connection.',
            });
          }
        }, 700);
      }),
    [],
  );

  // ── OS media controls: lockscreen, headset buttons, background tab ────────
  useEffect(
    () =>
      usePlayer.subscribe((state, prev) => {
        if (!('mediaSession' in navigator)) return;
        const now = state.tracks[state.index];
        const before = prev.tracks[prev.index];
        const unchanged =
          now?.id === before?.id && now?.title === before?.title && state.playing === prev.playing;
        if (unchanged) return;

        navigator.mediaSession.playbackState = state.playing ? 'playing' : 'paused';
        if (!now) return;
        navigator.mediaSession.metadata = new MediaMetadata({
          title: now.title ?? 'Loading…',
          artist: now.artist ?? state.listTitle,
          album: state.listTitle || 'Mehfil',
          artwork: [
            { src: thumbUrl(now.id, true), sizes: '120x90', type: 'image/jpeg' },
            { src: thumbUrl(now.id), sizes: '320x180', type: 'image/jpeg' },
            {
              src: `https://i.ytimg.com/vi/${now.id}/hqdefault.jpg`,
              sizes: '480x360',
              type: 'image/jpeg',
            },
          ],
        });
      }),
    [],
  );

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const s = usePlayer.getState();
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => !usePlayer.getState().playing && s.toggle()],
      ['pause', () => usePlayer.getState().playing && s.toggle()],
      ['stop', () => usePlayer.getState().playing && s.toggle()],
      ['nexttrack', () => s.next()],
      ['previoustrack', () => s.prev()],
      ['seekbackward', () => s.seek(Math.max(0, usePlayer.getState().position - 10))],
      ['seekforward', () => s.seek(usePlayer.getState().position + 10)],
      ['seekto', (details) => details.seekTime != null && s.seek(details.seekTime)],
    ];
    for (const [action, handler] of handlers) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        /* unsupported action on this browser */
      }
    }
    return () => {
      for (const [action] of handlers) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {
          /* ignore */
        }
      }
    };
  }, []);

  // ── keyboard ──────────────────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) {
        return;
      }

      const s = usePlayer.getState();
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      // Panel keys work even on the empty screen.
      if (!mod && !event.altKey) {
        if (key === 'escape') {
          s.set({ queueOpen: false, libraryOpen: false });
          return;
        }
        if (key === '/') {
          event.preventDefault();
          s.set({ libraryOpen: true, queueOpen: false });
          // The panel focuses its close button on open; land on the field after.
          window.setTimeout(() => {
            document
              .querySelector<HTMLInputElement>('input[aria-label="YouTube playlist link"]')
              ?.focus();
          }, 90);
          return;
        }
        if (key === 'b') {
          s.set({ libraryOpen: !s.libraryOpen, queueOpen: false });
          return;
        }
        if (key === 'q') {
          s.set({ queueOpen: !s.queueOpen, libraryOpen: false });
          return;
        }
      }

      if (!s.tracks.length) return;
      const end = s.duration > 0 ? s.duration : Number.POSITIVE_INFINITY;

      // ⌘/Ctrl + arrows change track, Spotify-style. Every other browser
      // shortcut is left alone.
      if (mod) {
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          s.next();
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault();
          s.prev();
        }
        return;
      }
      if (event.altKey) return;

      // 0–9 → jump to that tenth of the track.
      if (/^[0-9]$/.test(event.key) && s.duration > 0) {
        s.seek((Number(event.key) / 10) * s.duration);
        return;
      }

      switch (key) {
        case ' ':
        case 'k':
          event.preventDefault(); // Space would scroll the page
          s.toggle();
          break;
        case 'arrowright':
          event.preventDefault();
          s.seek(Math.min(end, s.position + 5));
          break;
        case 'arrowleft':
          event.preventDefault();
          s.seek(Math.max(0, s.position - 5));
          break;
        case 'l':
          s.seek(Math.min(end, s.position + 10));
          break;
        case 'j':
          s.seek(Math.max(0, s.position - 10));
          break;
        case 'arrowup':
          event.preventDefault();
          s.setVolume(s.volume + 5);
          break;
        case 'arrowdown':
          event.preventDefault();
          s.setVolume(s.volume - 5);
          break;
        case 'home':
          event.preventDefault();
          s.seek(0);
          break;
        case 'end':
          event.preventDefault();
          if (s.duration > 0) s.seek(Math.max(0, s.duration - 1));
          break;
        case 'n':
          s.next();
          break;
        case 'p':
          s.prev();
          break;
        case 's':
          s.toggleShuffle();
          break;
        case 'r':
          s.toggleRepeat();
          break;
        case 'm':
          s.toggleMute();
          break;
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Off-screen rather than display:none — a hidden iframe gets its playback
  // suspended by the browser.
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed left-0 top-0 h-px w-px overflow-hidden opacity-0"
    >
      <div id={MOUNT_ID} />
    </div>
  );
}

function publishPosition(position: number, duration: number) {
  if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
  if (!Number.isFinite(duration) || duration <= 0) return;
  try {
    navigator.mediaSession.setPositionState({
      duration,
      position: Math.min(position, duration),
      playbackRate: 1,
    });
  } catch {
    /* Firefox throws on some combinations */
  }
}
