'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePlayer } from '@/store/player';
import { genreById, genresFor, tasteForEditing } from '@/lib/tasteGenres';
import { market } from '@/lib/market';
import { pushTaste } from '@/lib/sync';

/**
 * First-run personalization: pick genres, then artists, so the otherwise-empty
 * home lands full of songs the listener likes. Fully skippable — skipping shows
 * "Popular right now" instead and they can personalize later. Captures the taste
 * into the store; HomeShelves fills itself from it. Gated on `onboardingOpen`.
 */
export default function Onboarding() {
  const open = usePlayer((s) => s.onboardingOpen);
  const set = usePlayer((s) => s.set);
  const user = usePlayer((s) => s.user);
  const loginPromptSeen = usePlayer((s) => s.loginPromptSeen);

  const [step, setStep] = useState<0 | 1>(0);
  const [genres, setGenres] = useState<string[]>([]);
  const [artists, setArtists] = useState<string[]>([]);

  // Every artist across the picked genres, in order, de-duplicated.
  const artistChoices = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const id of genres) {
      for (const a of genreById(id, market())?.artists ?? []) {
        if (!seen.has(a)) {
          seen.add(a);
          out.push(a);
        }
      }
    }
    return out;
  }, [genres]);

  /**
   * REOPENED TO EDIT → START FROM WHAT IS ALREADY SAVED.
   *
   * Settings offers this as "Update your taste", but it opened with nothing
   * ticked: updating one genre meant remembering and re-ticking every other,
   * and pressing Done on the empty picker replaced a full taste with an empty
   * one. First run is unaffected — there is nothing saved, so it opens empty
   * exactly as before.
   *
   * AN EFFECT, NOT A useState INITIALISER, because this component never
   * unmounts — it returns null while closed, so the initialisers run once for
   * the whole page and never again. That is also why `step` is reset here: it
   * kept whatever the last visit ended on, so reopening could land straight on
   * the artists screen with no genres in sight.
   *
   * The saved taste is read from the store inside the effect rather than
   * subscribed to, so editing is seeded once at open and a sync arriving
   * mid-edit cannot overwrite what is being ticked.
   */
  useEffect(() => {
    if (!open) return;
    const saved = usePlayer.getState().taste;
    const seed = tasteForEditing(saved?.genres ?? [], saved?.artists ?? []);
    setGenres(seed.genres);
    setArtists(seed.artists);
    setStep(0);
  }, [open]);

  if (!open) return null;

  const onGenres = step === 0;
  const canGo = onGenres ? genres.length > 0 : artists.length > 0;

  const toggle = (arr: string[], v: string, setter: (a: string[]) => void) =>
    setter(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  // After the wizard closes, nudge a first-run guest to sign in (to keep their
  // taste + music across devices) by opening the existing auth sheet, once.
  const signInNudge = !user && !loginPromptSeen ? { authOpen: true, loginPromptSeen: true } : {};

  const next = () => {
    if (onGenres) {
      setArtists((a) => a.filter((x) => artistChoices.includes(x)));
      setStep(1);
    } else {
      set({ taste: { genres, artists }, tasteSeen: true, onboardingOpen: false, ...signInNudge });
      void pushTaste({ genres, artists }); // to the account if signed in; else no-op
    }
  };
  const skip = () => set({ tasteSeen: true, onboardingOpen: false, ...signInNudge });

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-ink-900">
      <div className="mx-auto flex h-full w-full max-w-2xl flex-col px-5 pb-5 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex items-center justify-between">
          {onGenres ? (
            <span className="w-16" />
          ) : (
            <button
              onClick={() => setStep(0)}
              className="rounded-full px-2 py-1 text-cream-200 transition hover:text-cream-50"
              aria-label="Back"
            >
              ← Back
            </button>
          )}
          <button onClick={skip} className="px-2 py-1 text-sm text-cream-400 transition hover:text-cream-100">
            Skip
          </button>
        </div>

        <h1 className="mt-3 text-2xl font-extrabold text-cream-50">
          {onGenres ? 'What do you love?' : 'Pick your artists'}
        </h1>
        <p className="mt-1 text-sm text-cream-400">
          {onGenres
            ? "Choose a few — we'll fill your home with music you'll like."
            : 'Tap the ones you listen to. Add as many as you want.'}
        </p>

        {/* `min-h-0` is what keeps the Finish button on screen. A flex child
            defaults to `min-height: auto`, so with enough artists to choose from
            this list simply grew past the bottom of the screen and took the
            button with it — reported from a TV, where the list is longest and
            there is no way to scroll the page to go looking for it.
            `overscroll-contain` is the other half: without it, a flick that
            reaches the end of the chips carries on into the page behind. */}
        <div className="mt-4 min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="flex flex-wrap gap-2.5 pb-4">
            {onGenres
              ? genresFor(market()).map((g) => (
                  <Chip
                    key={g.id}
                    label={`${g.emoji}  ${g.label}`}
                    selected={genres.includes(g.id)}
                    onClick={() => toggle(genres, g.id, setGenres)}
                  />
                ))
              : artistChoices.map((a) => (
                  <Chip
                    key={a}
                    label={a}
                    selected={artists.includes(a)}
                    onClick={() => toggle(artists, a, setArtists)}
                  />
                ))}
          </div>
        </div>

        <button
          onClick={next}
          disabled={!canGo}
          className="mt-2 w-full rounded-full bg-gold-400 py-3.5 text-[15px] font-bold text-ink-900 transition enabled:hover:brightness-105 disabled:cursor-not-allowed disabled:bg-ink-600 disabled:text-cream-500"
        >
          {onGenres ? 'Continue' : 'Finish'}
        </button>
      </div>
    </div>
  );
}

function Chip({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={
        'rounded-full border px-4 py-2.5 text-sm transition ' +
        (selected
          ? 'border-gold-400 bg-gold-400 font-bold text-ink-900'
          : 'border-white/10 bg-ink-700 font-medium text-cream-200 hover:border-white/20')
      }
    >
      {label}
    </button>
  );
}
