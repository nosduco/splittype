import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
import { keepData } from './keepData';
import { ScreenBoundary } from './ScreenBoundary';
import { SettingsCog } from './SettingsCog';
import { TopBar } from './TopBar';
import { AboutPage } from './AboutPage';
import { HelpButton } from './HelpButton';
import { GitHubLink } from './GitHubLink';
import { Footer } from './Footer';
import { homeIndexKeys } from '../lessons/curriculum';
import { WelcomeCard } from './WelcomeCard';
import { useAboutRoute } from './route';

type Tab = 'endless' | 'lessons' | 'stats' | 'settings';
// Lessons first: they bring in a few keys at a time, which is how a new split board is learned
const TABS: { id: Tab; label: string }[] = [
  { id: 'lessons', label: 'Lessons' },
  { id: 'endless', label: 'Typing' },
  { id: 'stats', label: 'Stats' },
  { id: 'settings', label: 'Settings' },
];
// Settings opens from the cog at the right of the header
const NAV_TABS = TABS.filter((t) => t.id !== 'settings');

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

function Shell({
  repo,
  settings: initialSettings,
  tab: initialTab,
  onImported,
  imported,
  welcomed: initialWelcomed,
}: {
  repo: Repo;
  settings: Settings;
  tab: Tab;
  onImported(): void;
  imported: boolean;
  welcomed: boolean;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [settings, setSettings] = useState(initialSettings);
  const [welcomed, setWelcomed] = useState(initialWelcomed);
  const session = useMemo(() => createSessionClock(), []);
  const days = useDays(repo);
  const { board, version, loaded, needsSetup, saveProfile, skipSetup, pendingSetup, closeSetup, pendingVia, closeVia, hidAvailable, connect, error, catalog, osLayoutTrusted } =
    useKeymap();
  const [settingUp, setSettingUp] = useState(false);
  const [firstStep, setFirstStep] = useState(true);
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  const { about, openAbout, openPrivacy, leaveAbout } = useAboutRoute();
  // the highlight slides to the active tab; Settings lives on the cog and the About page on ?, so no highlight there
  useLayoutEffect(() => {
    const el = about ? null : tabRefs.current[tab];
    setPill(el ? { left: el.offsetLeft, width: el.offsetWidth } : null);
  }, [tab, about, loaded, needsSetup, settingUp, pendingSetup, pendingVia]);
  // once there is a board there is practice to lose
  useEffect(() => {
    if (loaded && !needsSetup) keepData();
  }, [loaded, needsSetup]);
  const open = (t: Tab) => {
    leaveAbout();
    setTab(t);
    void repo.setKv('tab', t);
  };
  if (!loaded) return <div className="min-h-screen bg-zinc-950" />;
  if (needsSetup || settingUp || pendingSetup || pendingVia) {
    // later steps hold keys already set, which opening the page would lose
    const canLeave = (needsSetup && firstStep) || about;
    const cancel = pendingVia ? closeVia : pendingSetup ? closeSetup : settingUp ? () => setSettingUp(false) : undefined;
    return (
      <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-200">
        {/* no tabs until there is a board to practice on */}
        <TopBar>
          {canLeave && <HelpButton current={about} onOpen={openAbout} />}
          <GitHubLink />
        </TopBar>
        <main className="flex-1 px-8 py-6 max-sm:px-4">
          {about ? (
            <AboutPage onSetUp={leaveAbout} />
          ) : (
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
              // with a board already set up, Skip would replace it without asking: Cancel is the way out
              onSkip={
                needsSetup
                  ? () => {
                      void skipSetup();
                      setSettingUp(false);
                    }
                  : undefined
              }
              onCancel={cancel}
              onConnect={hidAvailable ? () => void connect({ inSetup: true }) : undefined}
              connectError={error}
              onAbout={needsSetup ? openAbout : undefined}
              onFirstStep={setFirstStep}
            />
          )}
        </main>
        <Footer onPrivacy={canLeave ? openPrivacy : undefined} />
      </div>
    );
  }
  // the one-time card over the first lesson; everything behind it waits
  const welcome = tab === 'lessons' && !about && !welcomed;
  const markWelcomed = () => {
    setWelcomed(true);
    void repo.setKv('welcomed', true);
  };
  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-200">
      <TopBar
        inert={welcome}
        nav={
          <nav className="relative flex gap-1 max-[50rem]:order-last max-[50rem]:w-full">
            {pill && (
              <span
                aria-hidden="true"
                className="absolute inset-y-0 rounded bg-zinc-800 motion-safe:transition-all motion-safe:duration-150"
                style={{ left: pill.left, width: pill.width }}
              />
            )}
            {NAV_TABS.map((t) => (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[t.id] = el;
                }}
                type="button"
                onClick={(e) => {
                  open(t.id);
                  e.currentTarget.blur();
                }}
                aria-current={tab === t.id && !about ? 'page' : undefined}
                className={`relative rounded px-3 py-1 text-sm ${tab === t.id && !about ? 'text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'}`}
              >
                {t.label}
              </button>
            ))}
          </nav>
        }
      >
        <DailyBar days={days} targetMin={settings.dailyTargetMin} today={localDate(Date.now())} />
        <div className="flex items-center gap-1.5">
          <HelpButton current={about} onOpen={openAbout} />
          <SettingsCog current={tab === 'settings' && !about} onOpen={() => open('settings')} />
        </div>
        <GitHubLink />
      </TopBar>
      {!repo.persistent && (
        <div className="bg-amber-950/60 px-8 py-1 max-sm:px-4 text-xs text-amber-200">
          Storage unavailable: progress from this visit will not be saved.
        </div>
      )}
      <main inert={welcome} className="flex-1 px-8 py-6 max-sm:px-4">
        <ScreenBoundary resetKey={`${about}:${tab}:${version}`}>
          {about ? (
            <AboutPage />
          ) : (
            <>
              {tab === 'endless' && <EndlessScreen key={version} repo={repo} settings={settings} session={session} onSettings={setSettings} />}
              {tab === 'lessons' && <LessonScreen key={version} repo={repo} settings={settings} session={session} paused={welcome} onSetUp={() => setSettingUp(true)} onSettings={() => open('settings')} />}
              {tab === 'stats' && <StatsScreen key={version} repo={repo} targetMin={settings.dailyTargetMin} />}
              {tab === 'settings' && <SettingsScreen repo={repo} settings={settings} onChange={setSettings} onSetUpAgain={() => setSettingUp(true)} onImported={onImported} imported={imported} />}
            </>
          )}
        </ScreenBoundary>
      </main>
      <Footer inert={welcome} onPrivacy={openPrivacy} />
      {welcome && (
        <WelcomeCard
          settings={settings}
          homeKeys={homeIndexKeys(board)}
          onClose={markWelcomed}
          onOpenAll={() => {
            const next = { ...settings, openAllKeys: true };
            setSettings(next);
            void repo.saveSettings(next);
            markWelcomed();
          }}
          onAbout={() => {
            markWelcomed();
            openAbout();
          }}
        />
      )}
    </div>
  );
}

export function App({ dbName, hid, catalog }: { dbName?: string; hid?: HidAccess; catalog?: Catalog } = {}) {
  // gen bumps after an import, so the board, settings and screens all load again from the new data
  const [ready, setReady] = useState<Loaded | null>(null);
  useEffect(() => {
    void openRepo(dbName).then(async (repo) => setReady(await load(repo, 0, false)));
  }, [dbName]);
  if (!ready) return <div className="min-h-screen bg-zinc-950" />;
  const reload = () => void load(ready.repo, ready.gen + 1, true).then(setReady);
  return (
    <KeymapProvider key={ready.gen} repo={ready.repo} hid={hid} catalog={catalog}>
      <Shell
        key={ready.gen}
        repo={ready.repo}
        settings={ready.settings}
        tab={ready.tab}
        onImported={reload}
        imported={ready.imported}
        welcomed={ready.welcomed}
      />
    </KeymapProvider>
  );
}

interface Loaded {
  repo: Repo;
  settings: Settings;
  tab: Tab;
  gen: number;
  imported: boolean;
  welcomed: boolean;
}

/** After an import the app opens on Settings, which says the import worked. */
async function load(repo: Repo, gen: number, imported: boolean): Promise<Loaded> {
  const saved = await repo.getKv<string>('tab');
  const tab = imported ? 'settings' : (TABS.find((t) => t.id === saved)?.id ?? TABS[0].id);
  const welcomed = (await repo.getKv<boolean>('welcomed')) === true;
  return { repo, settings: await repo.loadSettings(), tab, gen, imported, welcomed };
}
