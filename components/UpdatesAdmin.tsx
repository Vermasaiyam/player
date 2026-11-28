'use client';

import { useEffect, useState } from 'react';
import { firebaseEnabled } from '@/lib/firebase';
import { isAdmin } from '@/lib/feedback';
import { usePlayer } from '@/store/player';
import { watchAuth } from '@/lib/auth';
import { readUpdatePolicy, saveUpdatePolicy } from '@/lib/updates';
import {
  MAX_UPDATE_WAITS, NEVER_FORCE, STANDARD_POLICY, waitsSentence, type UpdatePolicy,
} from '@/lib/updatePolicy';

/**
 * HOW HARD THE ANDROID APP PUSHES ITS OWN UPDATES — set here, not in a build.
 *
 * Writes one document, `config/updates`, which every copy of the app reads on
 * launch. The numbers are LAUNCHES, not days: someone who opens Mehfil once a
 * week has weeks before an allowance of 7 runs out.
 *
 * Mirrors the app's screens/update_admin_screen.dart field for field, and the
 * rule itself is lib/updatePolicy.ts, shared with the app's twin.
 */
export default function UpdatesAdmin() {
  const user = usePlayer((s) => s.user);
  const authReady = usePlayer((s) => s.authReady);
  const [admin, setAdmin] = useState<boolean | null>(null);
  const [policy, setPolicy] = useState<UpdatePolicy>({ ...STANDARD_POLICY });
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState('');

  // These pages have no player to start the session check, so they start it.
  useEffect(() => {
    watchAuth();
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!user) return setAdmin(false);
    let live = true;
    void isAdmin(user.uid).then((yes) => live && setAdmin(yes));
    return () => {
      live = false;
    };
  }, [authReady, user]);

  // Read the live document once. Another admin may have changed it since this
  // page was opened, and saving a stale form would quietly undo them.
  useEffect(() => {
    if (!admin || loaded) return;
    let live = true;
    void readUpdatePolicy().then((p) => {
      if (!live) return;
      setPolicy(p);
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, [admin, loaded]);

  if (!firebaseEnabled) return <Shell>Accounts are off in this build.</Shell>;
  if (!authReady || admin === null) return <Shell>Checking…</Shell>;
  if (!admin) return <Shell>Not available.</Shell>;

  async function save() {
    setSaving(true);
    const ok = await saveUpdatePolicy(policy);
    setSaving(false);
    setNote(ok ? 'Saved.' : 'Could not save. Check your connection.');
  }

  return (
    <Shell>
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="font-display text-2xl text-cream-50">Updates</h1>
        <button
          type="button"
          onClick={save}
          disabled={saving || !loaded}
          className="rounded-full bg-[#4F46E5] px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
      {note && <p className="mb-4 text-[13px] text-cream-300">{note}</p>}

      <section className="mb-5 rounded-2xl border border-white/10 bg-black/20 p-4">
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={policy.enabled}
            onChange={(e) => setPolicy({ ...policy, enabled: e.target.checked })}
            className="mt-1"
          />
          <span>
            <span className="block text-sm font-semibold text-cream-50">
              Tell people about new versions
            </span>
            <span className="mt-1 block text-[12px] text-cream-500">
              Off means the app never mentions an update on its own — no banner and no
              forced screen, however far behind someone is. Checking by hand in the app&apos;s
              settings still works.
            </span>
          </span>
        </label>
      </section>

      <h2 className="mb-1 text-[15px] font-bold text-cream-50">When “later” runs out</h2>
      <p className="mb-3 text-[12px] leading-relaxed text-cream-500">
        Counted in <strong>launches</strong>, not days: 6 means six times they opened Mehfil,
        saw the banner and carried on — the seventh asks properly and will not take no. Set a
        number to 0 to force it the first time, or tick <em>Never force</em> to only ever offer.
      </p>

      <section className="rounded-2xl border border-white/10 bg-black/20 p-4">
        <Waits
          label="A big release (1.4 → 2.0)"
          value={policy.majorWaits}
          onChange={(v) => setPolicy({ ...policy, majorWaits: v })}
        />
        <hr className="my-4 border-white/10" />
        <Waits
          label="A feature release (1.4 → 1.5)"
          value={policy.minorWaits}
          onChange={(v) => setPolicy({ ...policy, minorWaits: v })}
        />
        <hr className="my-4 border-white/10" />
        <Waits
          label="A fix (1.5.0 → 1.5.1)"
          value={policy.patchWaits}
          onChange={(v) => setPolicy({ ...policy, patchWaits: v })}
        />
      </section>

      <p className="mt-4 text-[12px] leading-relaxed text-cream-500">
        These apply to the phone app only — the website updates itself. Someone on a build older
        than the one you published sees whichever of these matches the size of the jump.
      </p>
    </Shell>
  );
}

/** One allowance: the number, a Never switch, and what it will actually do. */
function Waits({
  label, value, onChange,
}: { label: string; value: number; onChange: (v: number) => void }) {
  const never = value < 0;
  return (
    <div>
      <span className="block text-sm font-semibold text-cream-50">{label}</span>
      <div className="mt-2 flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2">
          <span className="text-[12px] text-cream-500">Launches</span>
          <input
            type="number"
            min={0}
            max={MAX_UPDATE_WAITS}
            value={never ? '' : value}
            disabled={never}
            onChange={(e) => {
              const n = Number.parseInt(e.target.value, 10);
              if (!Number.isFinite(n)) return;
              onChange(n < 0 ? 0 : Math.min(n, MAX_UPDATE_WAITS));
            }}
            className="w-24 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-cream-50 outline-none disabled:opacity-40"
          />
        </label>
        <label className="flex items-center gap-2 text-[13px] text-cream-200">
          <input
            type="checkbox"
            checked={never}
            onChange={(e) => onChange(e.target.checked ? NEVER_FORCE : 6)}
          />
          Never force
        </label>
      </div>
      <p className="mt-2 text-[11.5px] text-cream-500">{waitsSentence(value)}</p>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto w-full max-w-3xl px-4 py-10">{children}</main>;
}
