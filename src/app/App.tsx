import { useEffect, useMemo, useState } from 'react';
import { openRepo, type DayRow, type Repo } from '../db/repo';
import { EndlessScreen } from '../endless/EndlessScreen';
import { LessonScreen } from '../lessons/LessonScreen';
import { SettingsScreen } from '../settings/SettingsScreen';
import { SetupScreen } from '../setup/SetupScreen';
import { StatsScreen } from '../stats/StatsScreen';
import type { Settings } from '../settings/settings';
import { DailyBar } from './DailyBar';
import { localDate } from './days';
import type { Catalog } from '../board/catalog';
import { KeymapProvider, useKeymap, type HidAccess } from './KeymapContext';
import { createSessionClock } from './session';

type Tab = 'endless' | 'lessons' | 'stats' | 'settings';
// Lessons first: they bring in a few keys at a time, which is how a new split board is learned
const TABS: { id: Tab; label: string }[] = [
  { id: 'lessons', label: 'Lessons' },
  { id: 'endless', label: 'Endless' },
  { id: 'stats', label: 'Stats' },
  { id: 'settings', label: 'Settings' },
];

const DAYS_REFRESH_MS = 15000;

function useDays(repo: Repo): DayRow[] {
  const [days, setDays] = useState<DayRow[]>([]);
  useEffect(() => {
    let live = true;
    const load = () => void repo.listDays().then((d) => live && setDays(d));
    load();
    const id = setInterval(load, DAYS_REFRESH_MS);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [repo]);
  return days;
}

export const LAYOUT_NOT_US = 'Keyboard layout is not US English: finger and hand coaching is off.';

const hhmm = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function KeymapLine() {
  const { source, readAt, error, hidAvailable, connect, profile } = useKeymap();
  const [busy, setBusy] = useState(false);
  const text =
    profile?.source === 'manual'
      ? `Board: ${profile.name}`
      : profile?.source === 'vial' || profile?.source === 'via'
        ? `Board: ${profile.name}${source === 'device' && readAt ? ` (read ${hhmm(readAt)})` : ''}`
        : source === 'snapshot'
      ? 'Keymap: bundled snapshot'
      : source === 'cached'
        ? `Keymap: cached from board (read ${readAt ? hhmm(readAt) : '?'})`
        : `Keymap: board (read ${readAt ? hhmm(readAt) : '?'})`;
  return (
    <span className="flex items-center gap-3 text-xs text-zinc-500">
      <span>{text}</span>
      {profile && !profile.layoutTrusted && <span className="text-amber-300">{LAYOUT_NOT_US}</span>}
      {error && <span className="text-rose-400">{error}</span>}
      {hidAvailable && (
        <button
          type="button"
          disabled={busy}
          className="rounded border border-zinc-800 px-2 py-0.5 text-zinc-300 hover:border-zinc-600 disabled:opacity-50"
          onClick={(e) => {
            e.currentTarget.blur();
            setBusy(true);
            void connect().finally(() => setBusy(false));
          }}
        >
          {busy ? 'Reading board' : 'Connect board'}
        </button>
      )}
    </span>
  );
}

function Shell({ repo, settings: initialSettings, tab: initialTab }: { repo: Repo; settings: Settings; tab: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [settings, setSettings] = useState(initialSettings);
  const session = useMemo(() => createSessionClock(), []);
  const days = useDays(repo);
  const { version, loaded, needsSetup, saveProfile, skipSetup, pendingSetup, closeSetup, pendingVia, closeVia, hidAvailable, connect, error, catalog, osLayoutTrusted } =
    useKeymap();
  const [settingUp, setSettingUp] = useState(false);
  if (!loaded) return <div className="min-h-screen bg-zinc-950" />;
  if (needsSetup || settingUp || pendingSetup || pendingVia) {
    const cancel = pendingVia ? closeVia : pendingSetup ? closeSetup : settingUp ? () => setSettingUp(false) : undefined;
    return (
      <div className="min-h-screen bg-zinc-950 px-8 py-6 text-zinc-200">
        <SetupScreen
          key={pendingVia ? 'via' : pendingSetup ? `vial:${pendingSetup.id}` : 'manual'}
          initial={pendingSetup ?? undefined}
          via={pendingVia ?? undefined}
          catalog={catalog}
          osLayoutTrusted={osLayoutTrusted}
          onDone={(p) => {
            void saveProfile(p);
            setSettingUp(false);
          }}
          onSkip={() => {
            void skipSetup();
            setSettingUp(false);
          }}
          onCancel={cancel}
          onConnect={hidAvailable ? () => void connect() : undefined}
          connectError={error}
        />
      </div>
    );
  }
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-200">
      <header className="flex items-center gap-6 border-b border-zinc-900 px-8 py-3">
        <span className="font-mono text-zinc-100">splittype</span>
        <nav className="flex gap-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={(e) => {
                setTab(t.id);
                void repo.setKv('tab', t.id);
                e.currentTarget.blur();
              }}
              aria-current={tab === t.id ? 'page' : undefined}
              className={`rounded px-3 py-1 text-sm ${tab === t.id ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'}`}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-6">
          <DailyBar days={days} targetMin={settings.dailyTargetMin} today={localDate(Date.now())} />
          <KeymapLine />
        </div>
      </header>
      {!repo.persistent && (
        <div className="bg-amber-950/60 px-8 py-1 text-xs text-amber-200">
          Storage unavailable: progress from this visit will not be saved.
        </div>
      )}
      <main className="px-8 py-6">
        {tab === 'endless' && <EndlessScreen key={version} repo={repo} settings={settings} session={session} onSettings={setSettings} />}
        {tab === 'lessons' && <LessonScreen key={version} repo={repo} settings={settings} session={session} />}
        {tab === 'stats' && <StatsScreen key={version} repo={repo} targetMin={settings.dailyTargetMin} />}
        {tab === 'settings' && <SettingsScreen repo={repo} settings={settings} onChange={setSettings} onSetUpAgain={() => setSettingUp(true)} />}
      </main>
    </div>
  );
}

export function App({ dbName, hid, catalog }: { dbName?: string; hid?: HidAccess; catalog?: Catalog } = {}) {
  const [ready, setReady] = useState<{ repo: Repo; settings: Settings; tab: Tab } | null>(null);
  useEffect(() => {
    void openRepo(dbName).then(async (repo) => {
      const saved = await repo.getKv<string>('tab');
      const tab = TABS.find((t) => t.id === saved)?.id ?? TABS[0].id;
      setReady({ repo, settings: await repo.loadSettings(), tab });
    });
  }, [dbName]);
  if (!ready) return <div className="min-h-screen bg-zinc-950" />;
  return (
    <KeymapProvider repo={ready.repo} hid={hid} catalog={catalog}>
      <Shell repo={ready.repo} settings={ready.settings} tab={ready.tab} />
    </KeymapProvider>
  );
}
