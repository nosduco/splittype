import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { localDate, isFirstOfDay } from '../app/days';
import { useKeymap } from '../app/KeymapContext';
import { BoardView } from '../board/BoardView';
import { locateStroke, resolveChar } from '../board/keymap';
import { useHesitation } from '../board/useHesitation';
import { addAttempt, attemptsFromResults, keyStatus, type KeyStat, type KeyStatus } from '../stats/keystats';
import { createEndlessSource, type EndlessOptions } from '../content/endlessgen';
import { MissedQueue } from '../content/missed';
import { mulberry32 } from '../content/rng';
import type { ChunkRow, Repo, StrokeRow } from '../db/repo';
import type { Settings } from '../settings/settings';
import { chunkStats } from '../stats/wpm';
import { createEngine, type StrokeResult } from '../typing/engine';
import { useKeyCapture } from '../typing/input';
import { TextView } from '../typing/TextView';
import type { Stroke } from '../typing/types';
import { ChunkPanel } from './ChunkPanel';

export type SourceFactory = (opts: EndlessOptions) => { next(n: number): string[] };

const defaultFactory: SourceFactory = (opts) => createEndlessSource(opts, mulberry32(Date.now() >>> 0));
const LOOKAHEAD = 40;
const BATCH = 60;
const MISSED_DELAY_WORDS = 30;

export function toRow(r: StrokeResult, target: string, mode: 'free' | 'stop', sessionId: string): StrokeRow {
  return {
    t: r.stroke.t,
    mode,
    sessionId,
    target,
    pos: r.pos,
    expected: r.expected,
    typed: r.stroke.ch,
    kind: r.stroke.kind,
    code: r.stroke.code,
    shiftSide: r.stroke.shiftSide,
    latencyMs: r.latencyMs,
    correct: r.correct,
    label: r.label,
    sameHandShift: r.sameHandShift,
    drift: r.drift,
  };
}

const SAVE_STATS_MS = 2000;

export function statusMap(stats: Map<string, KeyStat>, settings: Settings, unlocked: Set<string> | null = null) {
  const m = new Map<string, KeyStatus>();
  for (const char of stats.keys()) m.set(char, keyStatus(char, unlocked, stats, settings.targetWpm, settings.targetAccuracy));
  return m;
}

/** Applies a batch of results to key stats and saves the touched keys later, off the keydown path. */
export function useKeyStats(repo: Repo) {
  const stats = useRef(new Map<string, KeyStat>());
  const dirty = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [version, setVersion] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    void repo.loadKeyStats().then((m) => {
      for (const [k, v] of m) if (!stats.current.has(k)) stats.current.set(k, v);
      setLoaded(true);
      setVersion((v) => v + 1);
    });
  }, [repo]);

  const flush = () => {
    timer.current = null;
    const rows = [...dirty.current].map((k) => stats.current.get(k)!).filter(Boolean);
    dirty.current.clear();
    if (rows.length) void repo.saveKeyStats(rows);
  };

  useEffect(() => () => flush(), []); // eslint-disable-line react-hooks/exhaustive-deps

  function record(results: StrokeResult[], mode: 'free' | 'stop') {
    for (const { key, sample } of attemptsFromResults(results, mode)) {
      stats.current.set(key, addAttempt(stats.current.get(key) ?? { char: key, samples: [] }, sample));
      dirty.current.add(key);
    }
    if (!timer.current) timer.current = setTimeout(flush, SAVE_STATS_MS);
    setVersion((v) => v + 1);
  }

  return { stats: stats.current, record, version, loaded };
}

export function EndlessScreen({
  repo,
  settings,
  sourceFactory = defaultFactory,
  sessionId = 'default',
}: {
  repo: Repo;
  settings: Settings;
  sourceFactory?: SourceFactory;
  sessionId?: string;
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
  const keyStats = useKeyStats(repo);
  const statuses = useMemo(
    () => statusMap(keyStats.stats, settings),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [keyStats.version, settings.targetWpm, settings.targetAccuracy],
  );
  const [chunks, setChunks] = useState<ChunkRow[]>([]);
  const chunkStart = useRef(0);
  const prevT = useRef<number | null>(null);
  const lastChunkEnd = useRef<number | null>(null);
  const missed = useRef(new MissedQueue(MISSED_DELAY_WORDS));
  const mounted = useRef(true);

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
    const row: ChunkRow = { ...stats, sessionId };
    void repo.addChunk(row);
    void repo.addDayTime(localDate(stats.endedAt), stats.activeMs);
    if (mounted.current) setChunks((c) => [row, ...c]);
  }

  useEffect(() => {
    mounted.current = true;
    chunkStart.current = 0;
    prevT.current = null;
    const onHide = () => closeChunk(true);
    window.addEventListener('pagehide', onHide);
    return () => {
      mounted.current = false;
      window.removeEventListener('pagehide', onHide);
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
    repo.strokeWriter.push(toRow(r, v.words[r.wordIndex] ?? '', 'free', sessionId));
    if (v.committed.length > before) {
      const w = v.committed[v.committed.length - 1];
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

  const hesitating = useHesitation(view.lastResult?.stroke.t ?? null, settings.hintDelayMs);
  const nextChar = engine.nextChar();
  const nextRoute = useMemo(() => (nextChar === null ? null : resolveChar(board, nextChar)), [board, nextChar]);

  return (
    <div className="flex gap-10">
      <div className="flex-1 min-w-0 pt-6 space-y-10">
        <TextView view={view} mode="free" />
        <BoardView
          board={board}
          next={nextRoute}
          statuses={statuses}
          hesitating={hesitating}
          visible={settings.boardVisible}
          heatmap={null}
        />
      </div>
      <ChunkPanel
        current={current}
        progress={{ words: committedCount - chunkStart.current, of: chunkWords }}
        chunks={chunks}
      />
    </div>
  );
}
