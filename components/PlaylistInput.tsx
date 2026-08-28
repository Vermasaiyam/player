'use client';

import { useRef, useState } from 'react';
import { loadImport, loadList } from '@/lib/actions';
import { parseSource, unwrapSelfLink } from '@/lib/importParse';
import { parsePlaylistId } from '@/lib/yt';
import { usePlayer } from '@/store/player';
import { Play, Spinner } from '@/components/icons';
import { labelled } from '@/lib/labelled';

/**
 * The one input in the app. Accepts a playlist URL, a bare playlist id, or a
 * single video link. Submitting counts as the user gesture that unlocks
 * audible autoplay, so playback starts on the same tick.
 */
export default function PlaylistInput({ autoFocus = false }: { autoFocus?: boolean }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const loading = usePlayer((s) => s.status === 'loading');
  const set = usePlayer((s) => s.set);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!value.trim()) return;
    set({ unlocked: true });

    // A Mehfil share link (…/?im=… or …/?list=…) is unwrapped to the source it
    // carries first, so pasting one of our own links opens what it points to.
    const target = unwrapSelfLink(value) ?? value;

    // Anything that is not YouTube takes the import path: read the song list,
    // then match each song to YouTube (none of those services' own audio can
    // be played here — Spotify's is DRM'd, and the rest are no different).
    const source = parseSource(target);
    const result = source ? await loadImport(target, true) : loadList(target, true);

    if (!result.ok) {
      setError(result.error ?? 'Could not read that link.');
      input.current?.focus();
      return;
    }
    setError(null);
    setValue('');

    // Land on the Spotify-style detail screen for the list the paste just
    // formed — but only for an actual list, not a lone track/video (those flow
    // into Mixes and have nothing to open). The key matches how the library
    // stores it: an import by its URL, a YouTube list by its id.
    const key = source ? (source.kind === 'track' ? null : target.trim()) : parsePlaylistId(target);
    if (key) set({ detailKey: key });
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="w-full" noValidate data-tour="paste">
      <div
        className="glass flex items-center gap-2 rounded-full p-1.5 pl-4 shadow-halo transition
          duration-300 focus-within:border-gold-400/30
          focus-within:shadow-[0_0_0_4px_rgba(200,162,74,0.09),0_20px_60px_-20px_rgba(0,0,0,0.8)]"
      >
        <input
          ref={input}
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          // No real link is anywhere near this long; the parsers cap at the
          // same figure, so this only saves the user from pasting a novel.
          maxLength={2048}
          {...labelled('Playlist link')}
          aria-invalid={Boolean(error)}
          placeholder="Paste a YouTube, Spotify, Apple Music, JioSaavn link…"
          className="min-w-0 flex-1 bg-transparent py-2.5 text-[0.9375rem] text-cream-50 placeholder:text-cream-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!value.trim() || loading}
          className="flex shrink-0 items-center gap-2 rounded-full bg-cream-50 px-4 py-2.5 text-[0.8125rem] font-semibold text-ink-900 transition hover:bg-white active:scale-[0.97] disabled:opacity-40"
        >
          {loading ? <Spinner className="text-[0.9375rem]" /> : <Play className="text-[0.8125rem]" />}
          <span>{loading ? 'Loading' : 'Play'}</span>
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-2.5 px-4 text-[0.78125rem] leading-relaxed text-red-300/90">
          {error}
        </p>
      )}
    </form>
  );
}
