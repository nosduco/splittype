import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { localDate, isFirstOfDay } from '../app/days';
import { FatigueBanner, useFatigueNotice } from '../app/FatigueBanner';
import { createSessionClock, type SessionClock } from '../app/session';
import { useKeymap } from '../app/KeymapContext';
import { FrameSlot, PracticeFrame } from '../app/PracticeFrame';
import { BoardView } from '../board/BoardView';
import { locateStroke, resolveChar } from '../board/keymap';
import { useHesitation } from '../board/useHesitation';
import { statusMap, useKeyStats } from '../stats/useKeyStats';
import { createEndlessSource, type EndlessOptions } from '../content/endlessgen';
import { toRow, type SourceFactory } from './strokeRow';
import { MissedQueue } from '../content/missed';
import { mulberry32 } from '../content/rng';
import type { ChunkRow, Repo, TestRow } from '../db/repo';
import type { Settings, TestMode } from '../settings/settings';
import { fatigued, sessionErrorRates } from '../stats/fatigue';
import { chunkStats } from '../stats/wpm';
import { createEngine, type StrokeResult } from '../typing/engine';
import { keyHeat } from '../stats/aggregate';
import { useKeyCapture } from '../typing/input';
import { TextView } from '../typing/TextView';
import type { Stroke } from '../typing/types';
import { ChunkPanel } from './ChunkPanel';
import { ContentRow } from './ContentRow';
import { ModeRow } from './ModeRow';
import { bestFor, modeLabel, sameMode } from './timed';
import { TimedPanel } from './TimedPanel';
import { TimedRun } from './TimedRun';


const defaultFactory: SourceFactory = (opts) => createEndlessSource(opts, mulberry32(Date.now() >>> 0));
const LOOKAHEAD = 40;
const BATCH = 60;
const MISSED_DELAY_WORDS = 30;
const FATIGUE_K = 2;

/** The Endless tab: the mode row, then plain endless or a time or words test. */
export function EndlessScreen({
  repo,
  settings,
  sourceFactory = defaultFactory,
  session: sessionProp,
  onSettings,
}: {
  repo: Repo;
  settings: Settings;
  sourceFactory?: SourceFactory;
  session?: SessionClock;
  onSettings?(s: Settings): void;
}) {
  const session = useMemo(() => sessionProp ?? createSessionClock(), [sessionProp]);
  const [mode, setMode] = useState<TestMode | null>(settings.practiceMode);
  const [content, setContent] = useState<EndlessOptions>(settings.endless);
  // a new number remounts the test run: Tab, or choosing the current mode again
  const [run, setRun] = useState(0);
  const [tests, setTests] = useState<TestRow[]>([]);

  useEffect(() => {
    void repo.listTests().then((loaded) =>
      setTests((prev) => [...prev, ...loaded.filter((l) => !prev.some((p) => p.endedAt === l.endedAt && p.mode === l.mode && p.n === l.n))]),
    );
  }, [repo]);

  function save(next: Settings) {
    void repo.saveSettings(next);
    onSettings?.(next);
  }

  function choose(m: TestMode | null) {
    setRun((r) => r + 1);
    if (sameMode(m, mode)) return;
    setMode(m);
    save({ ...settings, practiceMode: m, endless: content });
  }

  // a new mix of text restarts the run, so a test never mixes two kinds of text
  function toggle(k: keyof EndlessOptions) {
    const next = { ...content, [k]: !content[k] };
    setContent(next);
    setRun((r) => r + 1);
    save({ ...settings, practiceMode: mode, endless: next });
  }

  const runSettings = { ...settings, endless: content };
  const contentKey = JSON.stringify(content);

  // the mode row is always the first child, so it stays mounted while runs swap beside it
  return (
    <PracticeFrame>
      <FrameSlot area="top">
        <div className="@container w-full">
          <div className="flex flex-wrap items-center justify-between gap-y-1">
            <ModeRow mode={mode} onChoose={choose} />
            <ContentRow value={content} onToggle={toggle} />
          </div>
        </div>
      </FrameSlot>
      {mode === null ? (
        <EndlessRun key={contentKey} repo={repo} settings={runSettings} sourceFactory={sourceFactory} session={session} />
      ) : (
        <>
          <TimedRun
            key={`${modeLabel(mode)}:${contentKey}:${run}`}
            repo={repo}
            settings={runSettings}
            mode={mode}
            sourceFactory={sourceFactory}
            session={session}
            best={bestFor(tests, mode, settings.targetAccuracy, content)}
            onRestart={() => setRun((r) => r + 1)}
            onSaved={(row) => setTests((t) => [row, ...t])}
          />
          <FrameSlot area="panel">
            <TimedPanel tests={tests} minAccuracy={settings.targetAccuracy} />
          </FrameSlot>
        </>
      )}
    </PracticeFrame>
  );
}

/** Plain endless: an infinite stream with chunked stats. */
function EndlessRun({
  repo,
  settings,
  sourceFactory,
  session,
}: {
  repo: Repo;
  settings: Settings;
  sourceFactory: SourceFactory;
  session: SessionClock;
}) {
  const { board } = useKeymap();
  const { idleMs, chunkWords } = settings;
  const sourceRef = useRef<{ next(n: number): string[] } | null>(null);
  const engine = useMemo(() => {
    const src = sourceFactory(settings.endless);
    sourceRef.current = src;
    return createEngine(board, 'free', src.next(BATCH), { strictShift: false, idleMs });
  }, [board, settings.endless, idleMs, sourceFactory]);

  const view = useSyncExternalStore(engine.subscribe, engine.view);
  const keyStats = useKeyStats(repo, settings);
  const statuses = useMemo(
    () => statusMap(keyStats.stats, settings, board, keyStats.everGraduated),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [keyStats.version, settings.targetWpm, settings.targetAccuracy, board],
  );
  const [chunks, setChunks] = useState<ChunkRow[]>([]);
  const chunkStart = useRef(0);
  const prevT = useRef<number | null>(null);
  const lastChunkEnd = useRef<number | null>(null);
  const missed = useRef(new MissedQueue(MISSED_DELAY_WORDS));
  const mounted = useRef(true);
  // Strokes are logged when their word commits, so the log keeps final labels (transposition, skipped).
  const logged = useRef({ word: -1, n: 0 });

  function logResults(results: StrokeResult[], wordIdx: number, target: string, keepPending: boolean) {
    const skip = logged.current.word === wordIdx ? logged.current.n : 0;
    for (const r of results.slice(skip)) repo.strokeWriter.push(toRow(r, target, 'free', session.at(r.stroke.t)));
    logged.current = keepPending ? { word: wordIdx, n: results.length } : { word: -1, n: 0 };
  }

  function logPending() {
    const v = engine.view();
    logResults(engine.pending(), v.wordIndex, v.words[v.wordIndex] ?? '', true);
  }

  useEffect(() => {
    void repo.listChunks(50).then((loaded) => {
      lastChunkEnd.current = loaded[0]?.endedAt ?? lastChunkEnd.current;
      setChunks((prev) => [...prev, ...loaded.filter((l) => !prev.some((p) => p.id === l.id && l.id !== undefined))]);
    });
  }, [repo]);

  function closeChunk(partial: boolean) {
    const words = engine.view().committed.slice(chunkStart.current);
    if (!words.length) return;
    const startedAt = words[0].results[0]?.stroke.t ?? Date.now();
    const stats = chunkStats(words, board, idleMs, prevT.current, {
      partial,
      cold: isFirstOfDay(lastChunkEnd.current, startedAt),
    });
    chunkStart.current += words.length;
    const lastWord = words[words.length - 1];
    prevT.current = lastWord.results[lastWord.results.length - 1]?.stroke.t ?? prevT.current;
    lastChunkEnd.current = stats.endedAt;
    const row: ChunkRow = { ...stats, sessionId: session.current() };
    void repo.addChunk(row);
    void repo.addDayTime(localDate(stats.endedAt), stats.activeMs);
    if (mounted.current) setChunks((c) => [row, ...c]);
  }

  useEffect(() => {
    mounted.current = true;
    chunkStart.current = 0;
    prevT.current = null;
    const onHide = () => {
      logPending();
      closeChunk(true);
      void repo.strokeWriter.flush();
    };
    window.addEventListener('pagehide', onHide);
    return () => {
      mounted.current = false;
      window.removeEventListener('pagehide', onHide);
      logPending();
      closeChunk(true);
      void repo.strokeWriter.flush();
    };
    // closeChunk reads the current engine through its closure; re-run only when the engine changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, repo]);

  function nextWords(): string[] {
    const due = missed.current.due(engine.view().committed.length, () => true, 3);
    return [...due, ...sourceRef.current!.next(BATCH - due.length)];
  }

  function onStroke(stroke: Stroke) {
    if (
      stroke.kind === 'char' &&
      stroke.ch !== engine.nextChar() &&
      locateStroke(board, stroke.code, stroke.shiftSide !== 'none') === null
    ) {
      return;
    }
    const before = engine.view().committed.length;
    const r = engine.apply(stroke);
    if (!r) return;
    const v = engine.view();
    if (v.committed.length > before) {
      const w = v.committed[v.committed.length - 1];
      logResults(w.results, v.committed.length - 1, w.target, false);
      if (w.results.some((x) => !x.correct)) missed.current.push(w.target, v.committed.length);
      setTimeout(() => keyStats.record(w.results, 'free'), 0);
      if (v.committed.length - chunkStart.current >= chunkWords) closeChunk(false);
    }
    if (v.words.length - v.wordIndex < LOOKAHEAD) engine.append(nextWords());
  }

  useKeyCapture(onStroke, true);

  const committedCount = view.committed.length;
  const current = useMemo(
    () =>
      chunkStats(engine.view().committed.slice(chunkStart.current), board, idleMs, prevT.current, {
        partial: true,
        cold: false,
      }),
    // recompute when a word commits
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [committedCount, engine, board, idleMs],
  );

  const errorRates = sessionErrorRates(chunks, session.current());
  const tired = settings.fatigueWarning && fatigued(errorRates, FATIGUE_K, 1 - settings.targetAccuracy);
  const notice = useFatigueNotice(tired, errorRates.length);

  const heatmap = useMemo(
    () => (settings.heatmap === 'off' ? null : keyHeat(keyStats.stats, board, settings.heatmap)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings.heatmap, keyStats.version, board],
  );
  const hesitating = useHesitation(view.lastResult?.stroke.t ?? null, settings.hintDelayMs);
  const nextChar = engine.nextChar();
  const nextRoute = useMemo(() => (nextChar === null ? null : resolveChar(board, nextChar)), [board, nextChar]);

  return (
    <>
      <FrameSlot area="message">{notice.show && <FatigueBanner onDismiss={notice.dismiss} />}</FrameSlot>
      <FrameSlot area="main">
        <TextView view={view} mode="free" />
        <BoardView
          board={board}
          next={nextRoute}
          statuses={statuses}
          hesitating={hesitating}
          visible={settings.boardVisible}
          heatmap={heatmap}
        />
      </FrameSlot>
      <FrameSlot area="panel">
        <ChunkPanel
          current={current}
          progress={{ words: committedCount - chunkStart.current, of: chunkWords }}
          chunks={chunks}
        />
      </FrameSlot>
    </>
  );
}
