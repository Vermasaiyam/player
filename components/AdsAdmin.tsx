'use client';

import { useEffect, useMemo, useState } from 'react';
import { firebaseEnabled } from '@/lib/firebase';
import { isAdmin } from '@/lib/feedback';
import { usePlayer } from '@/store/player';
import { watchAuth } from '@/lib/auth';
import { announceReels, newReels } from '@/lib/reelNotice';
import { containsProfanity, PROFANITY_MESSAGE } from '@/lib/profanity';
import { cachedAdsConfig, saveAds, watchAds } from '@/lib/ads';
import { AdCreative, AdsProvider } from '@/components/Ads';
import {
  DEFAULT_REELS_LABEL, emptyAdsConfig, HOUSE_AD_IDS, HOUSE_ADS_BY_ID,
  MAX_FALLBACK_URLS, MAX_STRING, parseAdItem,
  type AdItem, type AdsConfig,
} from '@/lib/adsConfig';

/**
 * The NirmaanAI promos, edited here and nowhere else on the website.
 *
 * Everything a visitor can see is on this screen: the master switch, each
 * format, which pages and which app screens it appears on, every creative,
 * every link. The form writes one document, `config/ads`, which the website
 * and the Android app both read — so a change here reaches both.
 *
 * Mirrors the app's screens/ads_admin_screen.dart field for field.
 */

const APP_SCREENS: Record<string, string> = {
  home: 'Home',
  search: 'Search',
  library: 'Library',
  playlist: 'Playlist / album',
  account: 'Account',
};

const WEB_PAGES: Record<string, string> = {
  '/': 'Home',
  '/faq': 'FAQ',
  '/how-it-works': 'Features',
  '/download': 'Download',
  '/playlist': 'Playlist pages',
};

type Doc = Record<string, any>;

/** The config as a plain document, so an edit keeps every field. */
function toDoc(c: AdsConfig): Doc {
  const items = (list: AdItem[]) => list.map((i) => ({ ...i }));
  return {
    enabled: c.enabled,
    defaultLink: c.defaultLink,
    utmCampaign: c.utmCampaign,
    house: [...c.houseAds],
    banner: { ...c.banner, items: items(c.banner.items) },
    popup: { ...c.popup, items: items(c.popup.items) },
    corner: { ...c.corner, items: items(c.corner.items) },
    listCard: { ...c.listCard, items: items(c.listCard.items) },
    playerStrip: { ...c.playerStrip, items: items(c.playerStrip.items) },
    searchEmpty: { ...c.searchEmpty, items: items(c.searchEmpty.items) },
    reels: { ...c.reels, items: items(c.reels.items) },
    announce: { ...c.announce, items: items(c.announce.items) },
    // A document written before an admin could add more than one spot keeps
    // its single clip and card — as the first spot, so opening this screen
    // and saving does not quietly drop it.
    audio: {
      ...c.audio,
      item: { ...c.audio.item },
      items: c.audio.items.length
        ? items(c.audio.items)
        : c.audio.clipUrl
          ? [{ ...c.audio.item, clipUrl: c.audio.clipUrl }]
          : [],
    },
  };
}

export default function AdsAdmin() {
  const user = usePlayer((s) => s.user);
  const authReady = usePlayer((s) => s.authReady);
  const [admin, setAdmin] = useState<boolean | null>(null);
  const [doc, setDoc] = useState<Doc>(() => toDoc(emptyAdsConfig()));
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  // The last loaded or saved document: Save is live only while doc differs.
  const [base, setBase] = useState(() => JSON.stringify(toDoc(emptyAdsConfig())));
  const [note, setNote] = useState('');
  // ON by default, as the owner asked: publishing a reel tells everyone, and the
  // tap opens Spotlight. Untick it for a save that should stay quiet.
  const [tellAll, setTellAll] = useState(true);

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

  // Load the live document once, then stop listening: a form that rewrites
  // itself under the person typing in it is worse than a stale one.
  useEffect(() => {
    if (!admin || loaded) return;
    setDoc(toDoc(cachedAdsConfig()));
    const stop = watchAds((cfg) => {
      const d = toDoc(cfg);
      setDoc(d);
      setBase(JSON.stringify(d));
      setLoaded(true);
      stop();
    });
    return stop;
  }, [admin, loaded]);

  const profanity = useMemo(() => {
    const sections = ['banner', 'popup', 'corner', 'listCard', 'playerStrip', 'searchEmpty', 'reels', 'announce', 'audio'];
    for (const s of sections) {
      for (const item of (doc[s]?.items ?? []) as AdItem[]) {
        for (const key of ['title', 'subtitle', 'cta'] as const) {
          const v = String(item[key] ?? '');
          if (v && containsProfanity(v)) return true;
        }
      }
    }
    for (const key of ['title', 'subtitle', 'cta'] as const) {
      const v = String(doc.audio?.item?.[key] ?? '');
      if (v && containsProfanity(v)) return true;
    }
    return false;
  }, [doc]);

  if (!firebaseEnabled) return <Shell>Accounts are off in this build.</Shell>;
  if (!authReady || admin === null) return <Shell>Checking…</Shell>;
  if (!admin) return <Shell>Not available.</Shell>;

  const set = (section: string, key: string, value: unknown) =>
    setDoc((d) => ({ ...d, [section]: { ...d[section], [key]: value } }));

  const setItems = (section: string, items: AdItem[]) => set(section, 'items', items);

  /** The audio spots as the editor holds them. */
  const audioSpots: AdItem[] = (doc.audio?.items as AdItem[] | undefined) ?? [];

  const dirty = loaded && JSON.stringify(doc) !== base;

  async function save() {
    if (profanity) {
      setNote(PROFANITY_MESSAGE);
      return;
    }
    setSaving(true);
    const ok = await saveAds(doc);
    setSaving(false);
    if (!ok) {
      setNote('Could not save. Check your connection.');
      return;
    }
    const fresh = tellAll ? newReels(JSON.parse(base), doc) : [];
    setBase(JSON.stringify(doc));
    if (!fresh.length) return setNote('Saved.');
    const sent = await announceReels(fresh, String(doc.reels?.label ?? ''));
    setNote(
      sent
        ? `Saved, and everyone was told about ${fresh.length === 1 ? 'the new reel' : `${fresh.length} new reels`}.`
        : 'Saved, but the notification could not be sent — send it from Notifications.',
    );
  }

  return (
    <Shell>
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="font-display text-2xl text-cream-50">Ads</h1>
        <button
          type="button"
          onClick={save}
          disabled={saving || !dirty}
          className="rounded-full bg-[#4F46E5] px-4 py-2 text-sm font-bold text-white disabled:opacity-40"
        >
          {saving ? 'Saving…' : dirty ? 'Save changes' : 'Saved'}
        </button>
      </div>
      <label className="mb-4 flex items-center gap-2 text-[13px] text-cream-200">
        <input type="checkbox" checked={tellAll} onChange={(e) => setTellAll(e.target.checked)} />
        Tell everyone when I publish a new reel (opens Spotlight)
      </label>
      {note && <p className="mb-4 text-[13px] text-cream-300">{note}</p>}

      <Card>
        <Toggle
          label="Show ads"
          hint="The master switch. Off means nothing appears anywhere, on the website or the phone."
          value={doc.enabled === true}
          onChange={(v) => setDoc((d) => ({ ...d, enabled: v }))}
        />
        <Text
          label="Default link (https, optional)"
          value={String(doc.defaultLink ?? '')}
          onChange={(v) => setDoc((d) => ({ ...d, defaultLink: v }))}
          help="Where an ad goes when it has no link of its own. Leave it blank and ads open nothing unless you give one a link — a poster rather than a button."
        />
        <Text
          label="UTM campaign (optional)"
          value={String(doc.utmCampaign ?? '')}
          onChange={(v) => setDoc((d) => ({ ...d, utmCampaign: v }))}
        />
      </Card>

      <Card>
        <p className="text-[13px] font-semibold text-cream-100">Built-in creatives</p>
        <p className="mb-2 mt-1 text-[12px] text-cream-500">
          What a format shows when you have given it no pictures of your own.
          Untick the ones you do not want. Untick them all and a format with no
          pictures of its own shows nothing.
        </p>
        {HOUSE_AD_IDS.map((id) => {
          const kept = (Array.isArray(doc.house) ? (doc.house as string[]) : HOUSE_AD_IDS);
          const on = kept.includes(id);
          return (
            <label key={id} className="mt-2 flex items-start gap-2 text-[13px] text-cream-200">
              <input
                type="checkbox"
                checked={on}
                onChange={(e) => {
                  const next = new Set(kept);
                  if (e.target.checked) next.add(id);
                  else next.delete(id);
                  // Canonical order, always — the list is a selection, not an
                  // ordering.
                  setDoc((d) => ({ ...d, house: HOUSE_AD_IDS.filter((k) => next.has(k)) }));
                }}
                className="mt-0.5"
              />
              <span>
                {HOUSE_ADS_BY_ID[id].title}
                <span className="block text-[11.5px] text-cream-500">
                  {HOUSE_ADS_BY_ID[id].subtitle}
                </span>
              </span>
            </label>
          );
        })}
        <div className="mt-3 space-y-2">
          {(Array.isArray(doc.house) ? (doc.house as string[]) : HOUSE_AD_IDS)
            .filter((id) => HOUSE_ADS_BY_ID[id])
            .map((id) => (
              <AdCreative key={id} item={HOUSE_ADS_BY_ID[id]} format="preview" heightClass="h-[56px]" />
            ))}
        </div>
      </Card>

      <Format
        name="banner"
        title="Banner"
        hint="A strip inside the page. 320×50 on a phone, 728×90 from 768 px up."
        doc={doc}
        set={set}
        setItems={setItems}
      >
        <Ticks label="Website pages" options={WEB_PAGES} value={doc.banner.webPages ?? []} onChange={(v) => set('banner', 'webPages', v)} />
        <Ticks label="App screens" options={APP_SCREENS} value={doc.banner.appScreens ?? []} onChange={(v) => set('banner', 'appScreens', v)} />
        <Choice label="Position" value={doc.banner.position} options={{ top: 'Top', bottom: 'Bottom' }} onChange={(v) => set('banner', 'position', v)} />
        <Num label="Rotate every (seconds)" value={doc.banner.rotateSeconds} min={3} max={60} onChange={(v) => set('banner', 'rotateSeconds', v)} />
      </Format>

      <Format name="popup" title="Opening popup" hint="A card when the site loads or the app opens. Recommended image 1080×1350." doc={doc} set={set} setItems={setItems}>
        <Num label="Show after (seconds)" value={doc.popup.delaySeconds} min={0} max={30} onChange={(v) => set('popup', 'delaySeconds', v)} />
        <Num label="Close button appears after (seconds)" value={doc.popup.closeAfterSeconds} min={0} max={5} onChange={(v) => set('popup', 'closeAfterSeconds', v)} />
        <Choice label="How often" value={doc.popup.frequency} options={{ session: 'Once per session', daily: 'Once a day', hours: 'Every N hours' }} onChange={(v) => set('popup', 'frequency', v)} />
        {doc.popup.frequency === 'hours' && (
          <Num label="N hours" value={doc.popup.everyHours} min={1} max={168} onChange={(v) => set('popup', 'everyHours', v)} />
        )}
      </Format>

      <Format name="corner" title="Corner reel" hint="A small floating 9:16 card. Recommended 540×960." doc={doc} set={set} setItems={setItems}>
        <Choice label="Side" value={doc.corner.side} options={{ left: 'Bottom left', right: 'Bottom right' }} onChange={(v) => set('corner', 'side', v)} />
      </Format>

      <Format name="listCard" title="Sponsored row in lists" hint="A card between rows. Recommended 1200×400." doc={doc} set={set} setItems={setItems}>
        <Ticks label="Website pages" options={WEB_PAGES} value={doc.listCard.webPages ?? []} onChange={(v) => set('listCard', 'webPages', v)} />
        <Ticks label="App screens" options={APP_SCREENS} value={doc.listCard.appScreens ?? []} onChange={(v) => set('listCard', 'appScreens', v)} />
        <Num label="After every N rows" value={doc.listCard.everyRows} min={2} max={50} onChange={(v) => set('listCard', 'everyRows', v)} />
      </Format>

      <Format name="playerStrip" title="Player strip" hint="A thin strip under the artwork. Recommended 1200×150." doc={doc} set={set} setItems={setItems} />
      <Format name="searchEmpty" title="Search promo" hint="Shown before anything is typed in search. Recommended 1200×600." doc={doc} set={set} setItems={setItems} />
      <Format
        name="reels"
        title="Spotlight feed (its own tab / page)"
        hint="A full-screen vertical feed, swiped like Instagram. Each item is a video or an image with words over it. Recommended 1080×1920 (9:16), video up to 5 MB."
        doc={doc}
        set={set}
        setItems={setItems}
      >
        <Text
          label="Feed name"
          value={doc.reels?.label ?? DEFAULT_REELS_LABEL}
          onChange={(v) => set('reels', 'label', v)}
          help={`What the app's fourth tab and the website's link are called. One short word — four tabs share the bar. Default: ${DEFAULT_REELS_LABEL}.`}
        />
        <Check
          label="Start with the sound off"
          value={doc.reels?.startMuted === true}
          onChange={(v) => set('reels', 'startMuted', v)}
        />
        <p className="mt-2 text-[12px] text-cream-500">
          The tab and the link only appear once this is on AND has at least one video or image in it.
        </p>
      </Format>

      <Format name="announce" title="Announcement bar" hint="A dismissible strip across the top of the website." doc={doc} set={set} setItems={setItems} />

      <Card>
        <Toggle
          label="Audio ad between songs"
          hint="Plays only at a track boundary, never cutting a song. Audio mp3/m4a/ogg, up to 30 s and 1 MB."
          value={doc.audio.enabled === true}
          onChange={(v) => set('audio', 'enabled', v)}
        />
        {doc.audio.enabled && (
          <>
            <Num label="After every N songs (0 = off)" value={doc.audio.everySongs} min={0} max={50} onChange={(v) => set('audio', 'everySongs', v)} />
            <Num label="Or after M minutes (0 = off)" value={doc.audio.everyMinutes} min={0} max={240} onChange={(v) => set('audio', 'everyMinutes', v)} />
            <Num label="Minimum gap between ads (minutes)" value={doc.audio.minGapMinutes} min={0} max={240} onChange={(v) => set('audio', 'minGapMinutes', v)} />
            <Num label="Most per hour (0 = no cap)" value={doc.audio.maxPerHour} min={0} max={20} onChange={(v) => set('audio', 'maxPerHour', v)} />
            <Num label="Most per day (0 = no cap)" value={doc.audio.maxPerDay} min={0} max={100} onChange={(v) => set('audio', 'maxPerDay', v)} />
            <Num label="Not before the first K songs" value={doc.audio.notBeforeSongs} min={0} max={20} onChange={(v) => set('audio', 'notBeforeSongs', v)} />
            <Num label="Skippable after (seconds, 0 = not skippable)" value={doc.audio.skipAfterSeconds} min={0} max={30} onChange={(v) => set('audio', 'skipAfterSeconds', v)} />
            <Toggle
              label="Include the built-in NirmaanAI spot"
              hint="It plays in turn with your own spots below. Off = only yours."
              value={doc.audio.useBuiltin !== false}
              onChange={(v) => set('audio', 'useBuiltin', v)}
            />
            {/* As many spots as they like, each its own sound and its own card.
                They play in turn, one per break, the way an ad server rotates
                creatives rather than repeating the same thirty seconds. */}
            <p className="mt-2 text-[12px] text-cream-500">
              {audioSpots.length
                ? `Spots (${audioSpots.length}) — they play in turn, one per break`
                : 'No spots of your own — only the built-in NirmaanAI one plays.'}
            </p>
            <ItemList
              audio
              items={audioSpots}
              onItems={(next) => setItems('audio', next)}
              blank={{ kind: 'builtin', url: '', title: '', subtitle: '', cta: '', link: '', overlay: true, showCta: true, clipUrl: '' }}
              addLabel="+ Add a spot"
            />
          </>
        )}
      </Card>

      <p className="mt-6 text-[12px] leading-5 text-cream-500">
        Paste an https link to an image or video. Image png/jpg/webp up to 1 MB; video mp4/webm up to
        5 MB and 15 s, always muted.
      </p>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <AdsProvider>{children}</AdsProvider>
    </main>
  );
}

/** A plain labelled checkbox — the admin screen's smallest control. */
function Check({
  label, value, onChange,
}: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 py-1 text-[13px] text-cream-200">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="glass mb-3 rounded-2xl p-4">{children}</div>;
}

function Toggle({
  label, hint, value, onChange,
}: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-start gap-3 py-2">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} className="mt-1 h-4 w-4" />
      <span>
        <span className="block text-sm font-semibold text-cream-50">{label}</span>
        {hint && <span className="block text-[12px] text-cream-500">{hint}</span>}
      </span>
    </label>
  );
}

function Text({
  label, value, onChange, help,
}: { label: string; value: string; onChange: (v: string) => void; help?: string }) {
  return (
    <label className="block py-2">
      <span className="mb-1 block text-[12px] text-cream-500">{label}</span>
      <input
        value={value}
        maxLength={MAX_STRING}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-cream-50 outline-none"
      />
      {help && <span className="mt-1 block text-[11.5px] text-cream-500">{help}</span>}
    </label>
  );
}

function Num({
  label, value, min, max, onChange,
}: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 py-2">
      <span className="text-[12px] text-cream-500">{`${label} (${min}–${max})`}</span>
      <input
        type="number"
        value={Number(value ?? min)}
        min={min}
        max={max}
        onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value) || 0)))}
        className="w-24 rounded-lg border border-white/10 bg-black/20 px-2 py-1 text-sm text-cream-50 outline-none"
      />
    </label>
  );
}

function Choice({
  label, value, options, onChange,
}: { label: string; value: string; options: Record<string, string>; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 py-2">
      <span className="text-[12px] text-cream-500">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-lg border border-white/10 bg-black/20 px-2 py-1 text-sm text-cream-50"
      >
        {Object.entries(options).map(([k, v]) => (
          <option key={k} value={k}>{v}</option>
        ))}
      </select>
    </label>
  );
}

function Ticks({
  label, options, value, onChange,
}: { label: string; options: Record<string, string>; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="py-2">
      <p className="mb-1 text-[12px] text-cream-500">{label}</p>
      <div className="flex flex-wrap gap-2">
        {Object.entries(options).map(([k, v]) => {
          const on = value.includes(k);
          return (
            <button
              key={k}
              type="button"
              onClick={() => onChange(on ? value.filter((x) => x !== k) : [...value, k])}
              className={`rounded-full px-3 py-1 text-[12px] ${on ? 'bg-[#4F46E5] text-white' : 'bg-white/10 text-cream-300'}`}
            >
              {v}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Format({
  name, title, hint, doc, set, setItems, children,
}: {
  name: string;
  title: string;
  hint: string;
  doc: Doc;
  set: (section: string, key: string, value: unknown) => void;
  setItems: (section: string, items: AdItem[]) => void;
  children?: React.ReactNode;
}) {
  const section = doc[name] ?? {};
  const items: AdItem[] = section.items ?? [];
  return (
    <Card>
      <Toggle label={title} hint={hint} value={section.enabled === true} onChange={(v) => set(name, 'enabled', v)} />
      {section.enabled && (
        <>
          {/* Where it runs. Both to begin with; either can be turned off so a
              format runs on the phone only, or the website only. */}
          {name !== 'announce' && (
            <div className="mb-1 flex gap-5">
              <Check label="In the app" value={section.app !== false} onChange={(v) => set(name, 'app', v)} />
              <Check label="On the website" value={section.web !== false} onChange={(v) => set(name, 'web', v)} />
            </div>
          )}
          {children}
          <p className="mt-2 text-[12px] text-cream-500">
            {items.length ? `Creatives (${items.length})` : 'No creatives — the built-in NirmaanAI card is shown.'}
          </p>
          <ItemList
            reel={name === 'reels'}
            items={items}
            onItems={(next) => setItems(name, next)}
            blank={{ kind: 'builtin', url: '', title: '', subtitle: '', cta: '', link: '', overlay: true, showCta: true }}
            addLabel="+ Add creative"
          />
        </>
      )}
    </Card>
  );
}

const KIND_ICON: Record<string, string> = { builtin: '▤', image: '🖼', video: '▶' };

/**
 * The creatives of one format: collapsed rows with a summary, one open at a
 * time (adding one opens it and folds the rest), and up/down to set the order
 * they run in — the first is the first shown.
 */
function ItemList({
  items, onItems, blank, addLabel, audio = false, reel = false,
}: {
  items: AdItem[];
  onItems: (next: AdItem[]) => void;
  blank: AdItem;
  addLabel: string;
  audio?: boolean;
  /** Spotlight: the preview is a tall reel card, not a banner strip. */
  reel?: boolean;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    onItems(next);
    setOpen((o) => (o === i ? j : o === j ? i : o));
  };
  // Drag a row onto another to put it there — the first is the first shown.
  const dropOn = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return;
    const next = [...items];
    next.splice(to, 0, next.splice(from, 1)[0]);
    onItems(next);
    setOpen(null);
  };
  return (
    <>
      {items.map((item, i) => (
        <ItemEditor
          key={i}
          audio={audio}
          reel={reel}
          onDropFrom={(from) => dropOn(from, i)}
          item={item}
          index={i}
          count={items.length}
          open={open === i}
          onToggle={() => setOpen(open === i ? null : i)}
          onMove={(d) => move(i, d)}
          onChange={(next) => onItems(items.map((x, j) => (j === i ? next : x)))}
          onRemove={() => {
            onItems(items.filter((_, j) => j !== i));
            setOpen(null);
          }}
        />
      ))}
      <button
        type="button"
        onClick={() => {
          // The newest goes FIRST, so the latest reel is the first one people see.
          onItems([{ ...blank }, ...items]);
          setOpen(0);
        }}
        className="mt-3 w-full rounded-xl border border-dashed border-[#8b85ff]/50 py-2.5 text-[13px] font-semibold text-[#8b85ff] disabled:opacity-40"
      >
        {addLabel}
      </button>
      {items.length > 1 && (
        <button
          type="button"
          onClick={() => {
            onItems([...items].reverse());
            setOpen(null);
          }}
          className="mt-2 w-full text-[12px] text-cream-400"
        >
          Reverse the order (oldest ↔ newest)
        </button>
      )}
      {items.length > 0 && (
        <button
          type="button"
          onClick={() => {
            if (window.confirm(`Delete all ${items.length} here? Switch them off instead to keep them for later.`)) {
              onItems([]);
              setOpen(null);
            }
          }}
          className="mt-1 w-full text-[12px] text-red-300"
        >
          Delete all
        </button>
      )}
    </>
  );
}

/** Backup links for the SAME picture/clip above — tried in order if it (then
 *  each one before it) fails to load, up to MAX_FALLBACK_URLS. */
function FallbackLinks({ item, onChange }: { item: AdItem; onChange: (next: AdItem) => void }) {
  const links = item.fallbackUrls ?? [];
  const set = (next: string[]) => onChange({ ...item, fallbackUrls: next });
  return (
    <div className="py-2">
      <span className="mb-1 block text-[12px] text-cream-500">Backup links (tried in order if the one above fails)</span>
      {links.map((url, i) => (
        <div key={i} className="mb-2 flex items-center gap-2">
          <input
            value={url}
            maxLength={MAX_STRING}
            onChange={(e) => set(links.map((u, j) => (j === i ? e.target.value : u)))}
            className="w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-cream-50 outline-none"
          />
          <button
            type="button"
            aria-label="Remove backup link"
            onClick={() => set(links.filter((_, j) => j !== i))}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/5 text-[13px] text-red-300"
          >
            ✕
          </button>
        </div>
      ))}
      {links.length < MAX_FALLBACK_URLS && (
        <button type="button" onClick={() => set([...links, ''])} className="text-[12px] text-[#4F46E5]">
          + Add a backup link ({links.length}/{MAX_FALLBACK_URLS})
        </button>
      )}
    </div>
  );
}

function ItemEditor({
  item, onChange, onRemove, audio = false, reel = false, onDropFrom, index, count, open, onToggle, onMove,
}: {
  item: AdItem;
  reel?: boolean;
  onDropFrom: (from: number) => void;
  onChange: (next: AdItem) => void;
  onRemove: () => void;
  index: number;
  count: number;
  open: boolean;
  onToggle: () => void;
  onMove: (d: number) => void;
  /** An audio spot: it has a sound file of its own, and a picture is optional. */
  audio?: boolean;
}) {
  const preview = parseAdItem(item) ?? {
    kind: 'builtin', url: '', title: item.title, subtitle: item.subtitle,
    cta: item.cta, link: '', overlay: item.overlay !== false,
    showCta: item.showCta !== false,
  };
  const summary = item.title || item.url.split('/').pop() || 'Built-in card';
  const arrow = 'grid h-7 w-7 place-items-center rounded-lg bg-white/5 text-[13px] text-cream-200 disabled:opacity-25';
  return (
    <div
      className="mt-3 rounded-xl border border-white/10"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const from = Number(e.dataTransfer.getData('text/plain'));
        if (Number.isInteger(from)) onDropFrom(from);
      }}
    >
      <div className="flex items-center gap-2 p-2">
        <span
          draggable
          onDragStart={(e) => e.dataTransfer.setData('text/plain', String(index))}
          title="Drag to reorder"
          aria-label="Drag to reorder"
          className="cursor-grab select-none px-1 text-[16px] leading-none text-cream-400"
        >
          ⠿
        </span>
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#4F46E5] text-[11px] font-bold text-white">
          {index + 1}
        </span>
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <span aria-hidden>{KIND_ICON[item.kind] ?? '▤'}</span>
          <span className={`truncate text-[13px] font-semibold ${item.active === false ? 'text-cream-500 line-through' : 'text-cream-50'}`}>{summary}</span>
          <span className="ml-auto text-cream-400" aria-hidden>{open ? '▴' : '▾'}</span>
        </button>
        <label className="flex items-center gap-1 text-[11px] text-cream-300">
          <input type="checkbox" checked={item.active !== false} onChange={(e) => onChange({ ...item, active: e.target.checked })} />
          Active
        </label>
        <button
          type="button"
          aria-label="Delete"
          onClick={() => { if (window.confirm('Delete this creative? Switch it off instead to keep it for later.')) onRemove(); }}
          className="grid h-7 w-7 place-items-center rounded-lg bg-white/5 text-[13px] text-red-300"
        >
          ✕
        </button>
        <button type="button" aria-label="Move earlier" disabled={index === 0} onClick={() => onMove(-1)} className={arrow}>↑</button>
        <button type="button" aria-label="Move later" disabled={index === count - 1} onClick={() => onMove(1)} className={arrow}>↓</button>
      </div>
      {open && (
      <div className="border-t border-white/10 p-3">
      <div className="flex items-center justify-between gap-3">
        <Choice
          label="Type"
          value={item.kind}
          options={{ builtin: 'Built-in card', image: 'Image', video: 'Video (muted)' }}
          onChange={(v) => onChange({ ...item, kind: v as AdItem['kind'] })}
        />
        <button type="button" onClick={onRemove} className="text-[12px] text-red-300">Remove</button>
      </div>
      {audio && (
        <Text
          label="Sound file (https, mp3/m4a/ogg — blank = the built-in NirmaanAI clip)"
          value={item.clipUrl ?? ''}
          onChange={(v) => onChange({ ...item, clipUrl: v })}
        />
      )}
      {item.kind !== 'builtin' && (
        <Text
          label={item.kind === 'video' ? 'Video URL (https, mp4/webm, ≤5 MB, ≤15 s)' : 'Image URL (https, png/jpg/webp, ≤1 MB)'}
          value={item.url}
          onChange={(v) => onChange({ ...item, url: v })}
        />
      )}
      {item.kind !== 'builtin' && <FallbackLinks item={item} onChange={onChange} />}
      <Text label="Title" value={item.title} onChange={(v) => onChange({ ...item, title: v })} />
      <Text label="Subtitle" value={item.subtitle} onChange={(v) => onChange({ ...item, subtitle: v })} />
      <Check
        label="Show a button on the ad"
        value={item.showCta !== false}
        onChange={(v) => onChange({ ...item, showCta: v })}
      />
      {item.showCta !== false && (
        <Text
          label={'Button label (blank = "Get started")'}
          value={item.cta}
          onChange={(v) => onChange({ ...item, cta: v })}
        />
      )}
      <Check
        label="This one opens nothing (a plain message)"
        value={item.noLink === true}
        onChange={(v) => onChange({ ...item, noLink: v })}
      />
      {item.noLink !== true && (
        <Text
          label="Link (https, blank = the default link)"
          value={item.link}
          onChange={(v) => onChange({ ...item, link: v })}
        />
      )}
      {/* Your own picture AND the wording, rather than one or the other. */}
      {item.kind !== 'builtin' && (
        <label className="mt-3 flex items-start gap-2 text-[13px] text-cream-200">
          <input
            type="checkbox"
            checked={item.overlay !== false}
            onChange={(e) => onChange({ ...item, overlay: e.target.checked })}
            className="mt-0.5"
          />
          <span>
            Show the words over the picture
            <span className="block text-[11.5px] text-cream-500">
              Off = the picture on its own, for artwork that already has the message in it.
            </span>
          </span>
        </label>
      )}
      <p className="mb-1 mt-3 text-[12px] text-cream-500">Preview</p>
      {reel ? <ReelPreview item={preview} /> : <AdCreative item={preview} format="preview" heightClass="h-[72px]" />}
      </div>
      )}
    </div>
  );
}

/** A reel as the Spotlight feed shows it: a tall 9:16 card with the words over the picture. */
function ReelPreview({ item }: { item: AdItem }) {
  const has = item.kind !== 'builtin' && !!item.url;
  return (
    <div className="relative mx-auto aspect-[9/16] w-[150px] overflow-hidden rounded-2xl border border-white/10 bg-black">
      {has && item.kind === 'video' && (
        <video src={item.url} className="h-full w-full object-cover" muted loop autoPlay playsInline />
      )}
      {has && item.kind === 'image' && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={item.url} alt="" className="h-full w-full object-cover" />
      )}
      {!has && (
        <p className="absolute inset-0 grid place-items-center px-3 text-center text-[11px] text-cream-500">
          Add a picture or video link
        </p>
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/75" />
      {item.overlay !== false && (
        <div className="absolute bottom-2 left-2 right-2">
          {item.title && <p className="line-clamp-2 text-[12px] font-bold leading-tight text-white">{item.title}</p>}
          {item.subtitle && <p className="mt-0.5 line-clamp-3 text-[9.5px] leading-snug text-white/80">{item.subtitle}</p>}
          {item.showCta !== false && (
            <span className="mt-1.5 inline-block max-w-full truncate rounded-full bg-cream-200 px-2 py-0.5 text-[9px] font-bold text-ink-900">
              {item.cta || 'Get started'}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
