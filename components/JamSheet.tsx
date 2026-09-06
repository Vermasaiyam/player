'use client';

import { useState } from 'react';
import { usePlayer } from '@/store/player';
import Sheet from '@/components/Sheet';
import { jamFromUrl, readJamCode } from '@/lib/jam';
import { JamScanner } from '@/components/JamScanner';
import { createJam, decideMember, endJam, findJam, setJamOpen } from '@/lib/jamRoom';
import { QRCodeSVG } from 'qrcode.react';

import { SITE_URL } from '@/lib/site';
import { toast } from '@/lib/toast';
import { Check, Headphones, Share, Spinner, Swap } from '@/components/icons';

/**
 * Starting a jam, or joining one.
 *
 * A jam is a room every device plays from. What it is NOT is a search for
 * devices nearby: a browser cannot see them, and a phone that could would still
 * need permission for it. So the room has a short code, read out or sent, and
 * being in the same room is what the feature is for rather than how it works.
 *
 * The code alphabet has no I, O, 0, 1, 8 or B in it — see lib/jam. This is the
 * screen where that decision earns its keep, because the code is read aloud
 * over music.
 */
export default function JamSheet() {
  const open = usePlayer((s) => s.jamOpen);
  const jam = usePlayer((s) => s.jam);
  const user = usePlayer((s) => s.user);
  const set = usePlayer((s) => s.set);
  const close = () => set({ jamOpen: false });

  if (jam) return <InRoom onClose={close} open={open} />;

  return (
    <Sheet open={open} onClose={close} title="Jam" subtitle="One song, every device, at the same moment">
      <div className="px-2 pb-2 pt-1">
        {!user ? (
          <>
            <p className="text-[0.8125rem] leading-relaxed text-cream-300">
              Sign in first. A jam needs to know who is who — both to keep the room yours and to say
              who changed the song.
            </p>
            <button
              type="button"
              onClick={() => set({ jamOpen: false, authOpen: true })}
              className="pill mt-4 !px-4 !py-2 !text-[0.78125rem]"
            >
              Sign in
            </button>
          </>
        ) : (
          <>
            <Invite />
            <Start />
            <Join />
          </>
        )}
      </div>
    </Sheet>
  );
}

/**
 * Somebody followed a `?jam=` link.
 *
 * Shown as an offer rather than joined outright: joining is audible on every
 * other device in the room, and doing that to somebody who tapped a link out of
 * curiosity — in the middle of a meeting, on a train — is not ours to decide.
 */
function Invite() {
  const code = usePlayer((s) => s.jamInvite);
  const [busy, setBusy] = useState(false);
  const set = usePlayer((s) => s.set);
  if (!code) return null;

  async function accept() {
    if (!code) return;
    setBusy(true);
    const room = await findJam(code);
    setBusy(false);
    if (!room) {
      set({ jamInvite: null });
      return toast('That jam has ended.', 'bad');
    }
    set({ jam: room, jamHost: false, jamInvite: null });
    toast(`Joined ${room.hostName}'s jam.`);
  }

  return (
    <section className="mb-6 rounded-2xl border border-gold-400/30 bg-gold-400/[0.06] p-3">
      <p className="text-[0.8125rem] text-cream-100">
        You were invited to jam <span className="font-mono tracking-[0.2em] text-gold-400">{code}</span>
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => void accept()} className="pill !px-4 !py-2 !text-[0.78125rem] disabled:opacity-60">
          {busy ? <Spinner /> : <Headphones />}
          Join it
        </button>
        <button type="button" onClick={() => set({ jamInvite: null })} className="pill !px-4 !py-2 !text-[0.78125rem]">
          Not now
        </button>
      </div>
    </section>
  );
}

function Start() {
  const [busy, setBusy] = useState(false);
  const set = usePlayer((s) => s.set);

  async function start(open: boolean) {
    setBusy(true);
    const code = await createJam(open);
    setBusy(false);
    if (!code) return toast('Could not start a jam — check your connection.', 'bad');
    const user = usePlayer.getState().user;
    // This device STARTED the room → it is the host (jamHost), even if another
    // device on the same account joins later.
    set({ jam: { code, host: user?.uid ?? '', hostName: user?.name ?? 'You', open }, jamHost: true });
  }

  return (
    <section>
      <p className="text-[0.8125rem] leading-relaxed text-cream-300">
        Start a room and read out the code. Everyone who joins hears the same song at the same
        second — several phones in a room is the point of it.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void start(true)}
          className="pill !px-4 !py-2 !text-[0.78125rem] disabled:opacity-60"
        >
          {busy ? <Spinner /> : <Headphones />}
          Start — anyone can change it
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void start(false)}
          className="pill !px-4 !py-2 !text-[0.78125rem] disabled:opacity-60"
        >
          Start — only me
        </button>
      </div>
      {/* Said here rather than in a tooltip, because it is the decision being
          made and it can be changed afterwards. */}
      <p className="mt-2 text-[0.6875rem] text-cream-600">You can switch this later.</p>
    </section>
  );
}

function Join() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const set = usePlayer((s) => s.set);

  async function joinCode(wanted: string) {
    setBusy(true);
    const room = await findJam(wanted);
    setBusy(false);
    if (!room) return toast('No jam with that code. It may have ended.', 'bad');
    set({ jam: room, jamHost: false });
    toast(`Joined ${room.hostName}'s jam.`);
  }

  async function join(event: React.FormEvent) {
    event.preventDefault();
    const wanted = readJamCode(code);
    // Checked here rather than after a round trip: a mistyped code is the
    // common case, and "that is not a code" is a better answer than "no such
    // room" for something with an O in it.
    if (!wanted) return toast('That is not a jam code — six letters and numbers.', 'bad');
    await joinCode(wanted);
  }

  // A scanned QR holds the ?jam= link (or a bare code) — accept either.
  function onScanned(raw: string) {
    setScanning(false);
    const wanted = jamFromUrl(raw) ?? readJamCode(raw);
    if (!wanted) return toast('That QR is not a Mehfil jam code.', 'bad');
    void joinCode(wanted);
  }

  return (
    <form onSubmit={join} className="mt-6 border-t border-white/10 pt-5">
      <label htmlFor="jam-code" className="text-[0.71875rem] text-cream-400">
        Or join one
      </label>
      <div className="mt-2 flex gap-2">
        <input
          id="jam-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          // Placeholder uses only characters the alphabet actually has, so it
          // is never an example of a code that would be refused.
          placeholder="KQ4M7X"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          maxLength={9}
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[0.8125rem] uppercase tracking-[0.2em] text-cream-100 outline-none placeholder:tracking-normal placeholder:text-cream-600 focus:border-gold-400/50"
        />
        <button type="submit" disabled={busy} className="pill !px-4 !py-2 !text-[0.78125rem] disabled:opacity-60">
          {busy ? <Spinner /> : 'Join'}
        </button>
      </div>
      {scanning ? (
        <JamScanner onCode={onScanned} onClose={() => setScanning(false)} />
      ) : (
        <button
          type="button"
          onClick={() => setScanning(true)}
          className="mt-2 text-[0.78125rem] text-cream-400 transition hover:text-cream-50"
        >
          Or scan a QR
        </button>
      )}
    </form>
  );
}

function InRoom({ open, onClose }: { open: boolean; onClose: () => void }) {
  const jam = usePlayer((s) => s.jam)!;
  const set = usePlayer((s) => s.set);
  // The host is the device that STARTED the room, not merely the account — so a
  // second device on the same account sees the guest UI, not host controls.
  const host = usePlayer((s) => s.jamHost);
  const link = `${SITE_URL}/?jam=${jam.code}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast('Jam link copied');
    } catch {
      toast(`Share this code: ${jam.code}`);
    }
  }

  function leave() {
    // A guest leaves; the host ending it takes the room with them, because
    // every other device is watching that document and nothing else.
    if (host) void endJam(jam.code);
    set({ jam: null, jamHost: false, jamOpen: false });
    toast(host ? 'Jam ended.' : 'Left the jam.');
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Jam"
      subtitle={host ? 'Your room' : `${jam.hostName}'s room`}
    >
      <div className="px-2 pb-2 pt-1">
        <Waiting />
        <p className="text-[0.71875rem] text-cream-400">Room code</p>
        <p className="mt-1 font-mono text-[1.75rem] tracking-[0.3em] text-gold-400">{jam.code}</p>

        {/* The join link as a QR — a friend points a phone camera (or Google
            Lens) at it and it opens the ?jam= link, joining them. Inline SVG, so
            no CSP worries. On white so it always scans. */}
        <div className="mt-4 flex flex-col items-center gap-1.5">
          <div className="rounded-xl bg-white p-3">
            <QRCodeSVG value={link} size={168} marginSize={0} />
          </div>
          <p className="text-[0.6875rem] text-cream-500">Point a camera here to join</p>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => set({ shareOpen: 'jam' })}
            className="pill !px-4 !py-2 !text-[0.78125rem]"
          >
            <Share />
            Share the code
          </button>
          <button type="button" onClick={() => void copy()} className="pill !px-4 !py-2 !text-[0.78125rem]">
            Copy link
          </button>
          <button type="button" onClick={leave} className="pill !px-4 !py-2 !text-[0.78125rem]">
            {host ? 'End the jam' : 'Leave'}
          </button>
        </div>

        <Members host={host} code={jam.code} />

        {host ? (
          <button
            type="button"
            onClick={() => {
              const next = !jam.open;
              set({ jam: { ...jam, open: next } });
              void setJamOpen(jam.code, next);
            }}
            className="mt-5 flex w-full items-start gap-3 rounded-2xl border border-white/10 p-3 text-left transition hover:bg-white/[0.04]"
          >
            <span
              className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md text-[0.625rem] ${
                jam.open ? 'bg-gold-400 text-ink-900' : 'border border-white/20 text-transparent'
              }`}
            >
              <Check />
            </span>
            <span className="min-w-0">
              <span className="block text-[0.8125rem] text-cream-100">Anyone can change the music</span>
              <span className="block text-[0.71875rem] leading-relaxed text-cream-500">
                {jam.open
                  ? 'Everyone in the room can skip, pause and pick songs.'
                  : 'Only you can. Everyone else listens along.'}
              </span>
            </span>
          </button>
        ) : (
          <p className="mt-5 flex items-start gap-2 rounded-2xl border border-white/10 p-3 text-[0.71875rem] leading-relaxed text-cream-400">
            <Swap className="mt-0.5 shrink-0 text-gold-400" />
            {jam.open
              ? 'Everyone here can skip, pause and pick songs — including you.'
              : `Only ${jam.hostName} can change the music — you are listening along.`}
          </p>
        )}
      </div>
    </Sheet>
  );
}

/**
 * Who is in the room, and who is asking.
 *
 * THE HOST DECIDES, and this is where. A browser cannot see the devices around
 * it — Web Bluetooth can connect to a chosen device but cannot advertise or
 * scan for one, so there is no proximity to test even in principle. Every
 * stand-in is worse than the problem: location is a permission nobody would
 * grant for this and still refuses the friend through a thick wall.
 *
 * So a join is a request with a name on it and it plays nothing until the host
 * says yes. Somebody who found the link is a line on this list, not a device
 * that is suddenly in the music.
 */
function Waiting() {
  const approved = usePlayer((s) => s.jamApproved);
  const jam = usePlayer((s) => s.jam);
  if (approved || !jam) return null;
  return (
    <p className="mb-4 flex items-start gap-2 rounded-2xl border border-gold-400/30 bg-gold-400/[0.06] p-3 text-[0.75rem] leading-relaxed text-cream-200">
      <Spinner />
      Waiting for {jam.hostName} to let you in. Nothing plays until they do.
    </p>
  );
}

function Members({ host, code }: { host: boolean; code: string }) {
  const members = usePlayer((s) => s.jamMembers);
  const approved = members.filter((m) => m.approved);
  const waiting = members.filter((m) => !m.approved);

  return (
    <section className="mt-6 border-t border-white/10 pt-5">
      {host && waiting.length > 0 && (
        <>
          <p className="text-[0.71875rem] text-cream-400">
            {waiting.length === 1 ? 'Someone wants in' : `${waiting.length} want in`}
          </p>
          <ul className="mt-2 space-y-1.5">
            {waiting.map((m) => (
              <li key={m.uid} className="flex items-center gap-2 rounded-xl bg-white/[0.04] p-2">
                <span className="min-w-0 flex-1 truncate text-[0.8125rem] text-cream-100">{m.name}</span>
                <button
                  type="button"
                  onClick={() => void decideMember(code, m.uid, true)}
                  className="rounded-lg bg-gold-400 px-2.5 py-1 text-[0.71875rem] font-semibold text-ink-900"
                >
                  Let in
                </button>
                <button
                  type="button"
                  onClick={() => void decideMember(code, m.uid, false)}
                  className="rounded-lg bg-white/[0.06] px-2.5 py-1 text-[0.71875rem] text-cream-200"
                >
                  No
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <p className={`text-[0.71875rem] text-cream-400 ${host && waiting.length > 0 ? 'mt-4' : ''}`}>
        In the room
      </p>
      <ul className="mt-2 space-y-1">
        <li className="text-[0.8125rem] text-cream-200">
          {host ? 'You' : 'The host'} · started it
        </li>
        {approved.map((m) => (
          <li key={m.uid} className="flex items-center gap-2 text-[0.8125rem] text-cream-200">
            <span className="min-w-0 flex-1 truncate">{m.name}</span>
            {host && (
              <button
                type="button"
                onClick={() => void decideMember(code, m.uid, false)}
                className="text-[0.71875rem] text-cream-500 hover:text-cream-200"
              >
                Remove
              </button>
            )}
          </li>
        ))}
        {approved.length === 0 && (
          <li className="text-[0.75rem] text-cream-600">
            Nobody else yet — read the code out.
          </li>
        )}
      </ul>
    </section>
  );
}
