import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { localDate } from '../app/days';
import type { SessionClock } from '../app/session';
import { useKeymap } from '../app/KeymapContext';
import { FrameSlot } from '../app/PracticeFrame';
import { BoardView } from '../board/BoardView';
import { locateStroke, resolveChar } from '../board/keymap';
import { useHesitation } from '../board/useHesitation';
import type { Repo, TestRow } from '../db/repo';
import type { Settings, TestMode } from '../settings/settings';
import { keyHeat } from '../stats/aggregate';
import { statusMap, useKeyStats } from '../stats/useKeyStats';
import { activeMs } from '../stats/wpm';
import { createEngine, type StrokeResult } from '../typing/engine';
import { useKeyCapture } from '../typing/input';
import { TextView } from '../typing/TextView';
import type { Stroke } from '../typing/types';
import { LabelCounts } from './ChunkPanel';
import { toRow, type SourceFactory } from './strokeRow';
import { contentLabel, modeLabel, testResult } from './timed';

export const NEW_BEST = (label: string) => `New best for ${label}`;
export const BEST_LINE = (label: string, wpm: number, pct: number) => `Best for ${label}: ${wpm.toFixed(0)} wpm at ${pct}%+ accuracy`;
export const BEST_FLOOR = (pct: number) => `Bests count at ${pct}% accuracy or better.`;
export const NEXT_HINT = 'Tab: next test';

const BATCH = 60;
const LOOKAHEAD = 40;
const TICK_MS = 200;

type Phase = 'ready' | 'running' | 'done';

/**
 * One time or words test. The parent remounts it for every new run. Leaving while it runs drops the
 * run: its keystrokes and minutes are kept, no result is saved.
 */
export function TimedRun({
  repo,
  settings,
  mode,
  sourceFactory,
  session,
  best,
  onRestart,
  onSaved,
}: {
  repo: Repo;
  settings: Settings;
  mode: TestMode;
  sourceFactory: SourceFactory;
  session: SessionClock;
  /** The best for this mode before this run. */
  best: TestRow | null;
  onRestart(): void;
  onSaved(row: TestRow): void;
}) {
  const { board } = useKeymap();
  const { idleMs } = settings;
  const sourceRef = useRef<{ next(n: number): string[] } | null>(null);
  const engine = useMemo(() => {
    const src = sourceFactory(settings.endless);
    sourceRef.current = src;
    return createEngine(board, 'free', src.next(mode.kind === 'words' ? mode.n : BATCH), { strictShift: false, idleMs });
  }, [board, settings.endless, idleMs, sourceFactory, mode.kind, mode.n]);
  const view = useSyncExternalStore(engine.subscribe, engine.view);
  const keyStats = useKeyStats(repo, settings);
  const statuses = useMemo(
    () => statusMap(keyStats.stats, settings, null, keyStats.everGraduated),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [keyStats.version, settings.targetWpm, settings.targetAccuracy],
  );

  const [phase, setPhase] = useState<Phase>('ready');
  // the phase as keystroke handlers see it, without waiting for a render; 'dropped' after leaving mid-run
  const phaseRef = useRef<Phase | 'dropped'>('ready');
  const startT = useRef<number | null>(null);
  const [now, setNow] = useState(0);
  const timers = useRef<{ end: ReturnType<typeof setTimeout> | null; tick: ReturnType<typeof setInterval> | null }>({ end: null, tick: null });
  const [result, setResult] = useState<TestRow | null>(null);
  // The best is read when the run ends, just before this result is handed up: the stored tests may
  // still be loading when the run mounts, and after onSaved the parent's best is this very row.
  const latestBest = useRef(best);
  latestBest.current = best;
  const [bestBefore, setBestBefore] = useState<TestRow | null>(null);
  const logged = useRef({ word: -1, n: 0 });
  const restart = useRef(onRestart);
  restart.current = onRestart;

  function logResults(results: StrokeResult[], wordIdx: number, target: string, keepPending: boolean) {
    const skip = logged.current.word === wordIdx ? logged.current.n : 0;
    for (const r of results.slice(skip)) repo.strokeWriter.push(toRow(r, target, 'free', session.at(r.stroke.t)));
    logged.current = keepPending ? { word: wordIdx, n: results.length } : { word: -1, n: 0 };
  }

  function logPending() {
    const v = engine.view();
    logResults(engine.pending(), v.wordIndex, v.words[v.wordIndex] ?? '', true);
  }

  function stopTimers() {
    if (timers.current.end) clearTimeout(timers.current.end);
    if (timers.current.tick) clearInterval(timers.current.tick);
    timers.current = { end: null, tick: null };
  }

  function finish() {
    if (phaseRef.current !== 'running' || startT.current === null) return;
    phaseRef.current = 'done';
    stopTimers();
    const v = engine.view();
    const pendingResults = engine.pending();
    const pending = pendingResults.length ? { target: v.words[v.wordIndex] ?? '', buffer: v.buffer, results: pendingResults } : null;
    const lastT = [...v.committed.flatMap((w) => w.results), ...pendingResults].reduce((m, r) => Math.max(m, r.stroke.t), startT.current);
    const durationMs = mode.kind === 'time' ? mode.n * 1000 : lastT - startT.current;
    const stats = testResult({ committed: v.committed, pending, durationMs, board, idleMs });
    logPending();
    if (pendingResults.length) setTimeout(() => keyStats.record(pendingResults, 'free'), 0);
    const row: TestRow = { ...stats, mode: mode.kind, n: mode.n, sessionId: session.current(), content: settings.endless };
    void repo.addDayTime(localDate(stats.endedAt || Date.now()), stats.activeMs);
    void repo.addTest(row);
    void repo.strokeWriter.flush();
    setBestBefore(latestBest.current);
    setResult(row);
    setPhase('done');
    onSaved(row);
  }

  // leaving mid-run (unmount or closing the page) keeps the keystrokes and minutes, not a result
  useEffect(() => {
    const drop = () => {
      stopTimers();
      if (phaseRef.current !== 'running') return;
      phaseRef.current = 'dropped';
      logPending();
      const v = engine.view();
      const times = [...v.committed.flatMap((w) => w.results), ...engine.pending()].map((r) => r.stroke.t);
      const active = activeMs(times, idleMs);
      if (active > 0) void repo.addDayTime(localDate(times[times.length - 1]), active);
      void repo.strokeWriter.flush();
    };
    window.addEventListener('pagehide', drop);
    return () => {
      window.removeEventListener('pagehide', drop);
      drop();
    };
    // drop reads the current engine through its closure; re-run only when the engine changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, repo]);

  // Tab starts another run in every phase; Shift+Tab is left to the browser, to reach the tabs
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || e.shiftKey) return;
      e.preventDefault();
      restart.current();
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, []);

  function onStroke(stroke: Stroke) {
    if (phaseRef.current !== 'ready' && phaseRef.current !== 'running') return;
    if (
      stroke.kind === 'char' &&
      stroke.ch !== engine.nextChar() &&
      locateStroke(board, stroke.code, stroke.shiftSide !== 'none') === null
    ) {
      return;
    }
    if (phaseRef.current === 'ready' && stroke.kind !== 'char') return;
    const before = engine.view().committed.length;
    const r = engine.apply(stroke);
    if (!r) return;
    if (phaseRef.current === 'ready') {
      phaseRef.current = 'running';
      startT.current = stroke.t;
      setPhase('running');
      setNow(stroke.t);
      timers.current.tick = setInterval(() => setNow(Date.now()), TICK_MS);
      if (mode.kind === 'time') timers.current.end = setTimeout(finish, mode.n * 1000 - (Date.now() - stroke.t));
    }
    const v = engine.view();
    if (v.committed.length > before) {
      const w = v.committed[v.committed.length - 1];
      logResults(w.results, v.committed.length - 1, w.target, false);
      setTimeout(() => keyStats.record(w.results, 'free'), 0);
    }
    if (mode.kind === 'words') {
      const lastDone = v.wordIndex === mode.n - 1 && v.buffer === v.words[mode.n - 1];
      if (v.committed.length >= mode.n || lastDone) finish();
    } else if (v.words.length - v.wordIndex < LOOKAHEAD) {
      engine.append(sourceRef.current!.next(BATCH));
    }
  }

  // capture stays on after the end: onStroke ignores the keys, and the page must not scroll or search
  useKeyCapture(onStroke, true);

  const heatmap = useMemo(
    () => (settings.heatmap === 'off' ? null : keyHeat(keyStats.stats, board, settings.heatmap)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings.heatmap, keyStats.version, board],
  );
  const hesitating = useHesitation(view.lastResult?.stroke.t ?? null, settings.hintDelayMs);
  const nextChar = phase === 'done' ? null : engine.nextChar();
  const nextRoute = useMemo(() => (nextChar === null ? null : resolveChar(board, nextChar)), [board, nextChar]);

  const progress =
    mode.kind === 'time'
      ? String(startT.current === null ? mode.n : Math.max(0, Math.ceil((mode.n * 1000 - (now - startT.current)) / 1000)))
      : `${view.committed.length} / ${mode.n}`;

  return (
    <>
      <FrameSlot area="message">
        {!result && (
          <div data-testid="test-progress" className="font-mono text-2xl text-amber-300">
            {progress}
          </div>
        )}
      </FrameSlot>
      <FrameSlot area="main">
        {result ? (
          <ResultCard row={result} best={bestBefore} label={modeLabel(mode) + contentLabel(settings.endless)} floor={settings.targetAccuracy} />
        ) : (
          <TextView view={view} mode="free" />
        )}
        <BoardView
          board={board}
          next={nextRoute}
          statuses={statuses}
          hesitating={hesitating}
          visible={settings.boardVisible}
          heatmap={heatmap}
        />
      </FrameSlot>
    </>
  );
}

function ResultCard({ row, best, label, floor }: { row: TestRow; best: TestRow | null; label: string; floor: number }) {
  const pct = Math.round(floor * 100);
  const bestText =
    row.accuracy >= floor && (!best || row.netWpm > best.netWpm)
      ? NEW_BEST(label)
      : best
        ? BEST_LINE(label, best.netWpm, pct)
        : BEST_FLOOR(pct);
  return (
    <section data-testid="test-result" className="space-y-3 rounded-lg border border-zinc-800 p-6">
      <div className="text-5xl text-zinc-100">
        {row.netWpm.toFixed(0)} <span className="text-lg text-zinc-500">wpm</span>
      </div>
      <div className="flex gap-6 text-zinc-300">
        <span>{(row.accuracy * 100).toFixed(1)}% accuracy</span>
        <span>raw {row.rawWpm.toFixed(0)}</span>
        <span>{(row.durationMs / 1000).toFixed(1)} s</span>
      </div>
      <LabelCounts s={row} />
      {row.worstKeys.length > 0 && <div className="text-sm text-zinc-400">Worst keys: {row.worstKeys.join(', ')}</div>}
      <div className="text-amber-300">{bestText}</div>
      <div className="text-xs text-zinc-500">{NEXT_HINT}</div>
    </section>
  );
}
