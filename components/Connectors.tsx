'use client';

import { useEffect, useState } from 'react';
import { LIBRARY_MAX, usePlayer, type SavedList } from '@/store/player';
import { openSaved } from '@/lib/actions';
import { apiFetch } from '@/lib/responseCipher';
import { track as logEvent } from '@/lib/firebase';
import { toast } from '@/lib/toast';
import { Spinner } from '@/components/icons';
import { labelled } from '@/lib/labelled';
import { channelPath } from '@/lib/ytchannelParse';

/**
 * Bringing a whole YouTube channel's playlists across at once.
 *
 * The honest scope, stated in the UI rather than discovered: PUBLIC playlists
 * only. Liked Songs and anything private belong to the signed-in Google account
 * and are not on the page at all — reaching them needs the `youtube.readonly`
 * OAuth scope, which Google classifies as sensitive and gates behind an app
 * review measured in weeks. Rather than half-ship a connector that works for
 * hand-added test accounts, this covers the public half completely and says
 * plainly what it cannot see.
 *
 * There is no Spotify equivalent for the same reason and worse: a Spotify
 * profile page carries no playlist data at all (it is drawn client-side from
 * their API), so it is OAuth or nothing — and a Spotify app is capped at 25
 * named users until Spotify grants a quota extension.
 */

type Found = { list: string; title: string; count: number };

export default function Connectors() {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [channel, setChannel] = useState<string | null>(null);
  const [found, setFound] = useState<Found[] | null>(null);
  const [more, setMore] = useState(false);

  const library = usePlayer((s) => s.library);
  const importLists = usePlayer((s) => s.importLists);
  const connectorSeed = usePlayer((s) => s.connectorSeed);
  const set = usePlayer((s) => s.set);

  // A channel link pasted into the main box lands here (openPastedLink opens the
  // Library with a connectorSeed): pre-fill and auto-run, then clear the seed so
  // it fires once. `find` is a hoisted function declaration, so referencing it
  // above its definition is fine.
  useEffect(() => {
    if (!connectorSeed) return;
    set({ connectorSeed: null });
    void find(undefined, connectorSeed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectorSeed]);

  async function find(event?: React.FormEvent, override?: string) {
    event?.preventDefault();
    const query = (override ?? value).trim();
    if (!query || busy) return;
    if (override !== undefined) setValue(override);

    /**
     * Checked here as well as on the server, with the same parser.
     *
     * `apiFetch` turns every non-2xx into `null`, so the route's careful "that
     * is not a channel link" never reaches anybody — they would get the generic
     * network message for a typo. Running the parser locally gives the precise
     * answer instantly and costs no round trip; the server keeps its own check,
     * because a guard that only runs in the browser is not a guard.
     */
    if (!channelPath(query)) {
      setFound(null);
      setError(
        'That is not a YouTube channel link. Open your channel on YouTube and copy the address — it looks like youtube.com/@yourname.',
      );
      return;
    }

    setBusy(true);
    setError(null);

    const data = await apiFetch<{ channel?: string; playlists?: Found[]; more?: boolean; error?: string }>(
      `/api/ytchannel?channel=${encodeURIComponent(query)}`,
    );
    setBusy(false);

    if (!data || data.error || !data.playlists?.length) {
      setFound(null);
      // The link itself was already checked above, so anything reaching here
      // is about the channel or the network — and the two are indistinguishable
      // from this side, so the message covers both rather than guessing.
      setError(
        data?.error ??
          'Could not read that channel. It may have no public playlists, or YouTube may be unreachable just now. Private playlists and Liked Songs can never be read here.',
      );
      return;
    }

    setChannel(data.channel || null);
    setFound(data.playlists);
    setMore(Boolean(data.more));
    logEvent('connector_found', { count: data.playlists.length });
  }

  const already = (list: string) => library.some((l) => l.list === list);

  function addAll() {
    if (!found) return;
    const now = Date.now();
    const added = importLists(
      found.map(
        (p): SavedList => ({ list: p.list, title: p.title, count: p.count, savedAt: now, source: 'youtube' }),
      ),
    );
    logEvent('connector_added', { count: added });
    /**
     * Says what LANDED, and says so when the library ran out of room. It used
     * to report what was offered — "200 playlists added" while keeping sixty.
     */
    const short = missing - added;
    toast(
      added
        ? `${added} playlist${added === 1 ? '' : 's'} added to your library.${
            short > 0 ? ` ${short} did not fit — the library holds ${LIBRARY_MAX}.` : ''
          }`
        : missing
          ? 'Your library is full — remove a playlist to make room.'
          : 'Those are all in your library already.',
      added ? 'ok' : 'info',
      4500,
    );
  }

  function addOne(p: Found) {
    const added = importLists([
      { list: p.list, title: p.title, count: p.count, savedAt: Date.now(), source: 'youtube' },
    ]);
    if (added) toast(`“${p.title}” added to your library.`, 'ok', 3000);
  }

  const missing = found?.filter((p) => !already(p.list)).length ?? 0;
  // What will actually fit. Offering "Add 140" into a full library is a button
  // that can only disappoint.
  const room = Math.max(0, LIBRARY_MAX - library.length);
  const fits = Math.min(missing, room);

  return (
    <div className="px-3 pb-1">
      <form onSubmit={find} className="flex items-center gap-2">
        <input
          type="text"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          placeholder="youtube.com/@yourname"
          spellCheck={false}
          autoComplete="off"
          {...labelled('Your YouTube channel link')}
          className="min-w-0 flex-1 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-[0.8125rem] text-cream-100 placeholder:text-cream-600 focus:border-gold-400/40 focus:outline-none"
        />
        <button type="submit" disabled={busy} className="pill shrink-0 !py-2 !text-[0.71875rem]">
          {busy ? <Spinner /> : null}
          {busy ? 'Looking' : 'Find'}
        </button>
      </form>

      <p className="mt-2 text-[0.6875rem] leading-relaxed text-cream-600">
        Open your channel on YouTube and copy the address. Public playlists come across — Liked Songs and
        private playlists stay on YouTube, because only you can see those.
      </p>

      {error && <p className="mt-2 text-[0.75rem] leading-relaxed text-rose-300/90">{error}</p>}

      {found && (
        <div className="mt-3">
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 truncate text-[0.75rem] text-cream-300">
              {channel ? `${channel} · ` : ''}
              {found.length} playlist{found.length === 1 ? '' : 's'}
              {more ? ' (first 200)' : ''}
            </p>
            <button
              type="button"
              onClick={addAll}
              disabled={!fits}
              className="pill shrink-0 !py-1.5 !text-[0.6875rem] disabled:opacity-40"
            >
              {fits ? `Add ${fits}` : missing ? 'Library full' : 'All added'}
            </button>
          </div>

          {/*
            Capped in height and scrolled: a label's channel can have two
            hundred playlists, and an unbounded list would bury everything below
            it in the sheet.
          */}
          <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto pr-1">
            {found.map((p) => (
              <li key={p.list} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    openSaved({ list: p.list, title: p.title, count: p.count, savedAt: Date.now(), source: 'youtube' })
                  }
                  className="min-w-0 flex-1 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-white/[0.05]"
                >
                  <span className="block truncate text-[0.78125rem] text-cream-100">{p.title}</span>
                  <span className="block text-[0.65625rem] text-cream-600">
                    {p.count ? `${p.count} song${p.count === 1 ? '' : 's'}` : 'Playlist'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => addOne(p)}
                  disabled={already(p.list)}
                  className="pill shrink-0 !py-1 !text-[0.65625rem] disabled:opacity-40"
                  {...labelled(already(p.list) ? `${p.title} is already saved` : `Save ${p.title}`)}
                >
                  {already(p.list) ? 'Saved' : 'Save'}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
