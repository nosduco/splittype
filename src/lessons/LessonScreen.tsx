import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { isFirstOfDay, localDate } from '../app/days';
import { FatigueBanner, useFatigueNotice } from '../app/FatigueBanner';
import { FrameMessage, FrameSlot, PracticeFrame } from '../app/PracticeFrame';
import { createSessionClock, type SessionClock } from '../app/session';
import { useKeymap } from '../app/KeymapContext';
import { BoardView } from '../board/BoardView';
import { FingerKey } from '../board/FingerKey';
import { locateStroke, resolveChar } from '../board/keymap';
import { useHesitation } from '../board/useHesitation';
import { generateLessonLine } from '../content/lessongen';
import { MissedQueue } from '../content/missed';
import { mulberry32 } from '../content/rng';
import type { Repo } from '../db/repo';
import { toRow } from '../endless/strokeRow';
import type { Settings } from '../settings/settings';
import { fatigued } from '../stats/fatigue';
import { graduationLines, isGraduated, keyAccuracy, keyStatus, keyWpm, MIN_ATTEMPTS, type KeyStatus } from '../stats/keystats';
import { ngramLatencies, slowestNgrams } from '../stats/ngrams';
import { useKeyStats } from '../stats/useKeyStats';
import { activeMs } from '../stats/wpm';
import { createEngine } from '../typing/engine';
import { keyHeat } from '../stats/aggregate';
import { useKeyCapture } from '../typing/input';
import { TextView, WordsSpace } from '../typing/TextView';
import type { Stroke } from '../typing/types';
import {
  advance,
  focusKey,
  INITIAL_PROGRESS,
  LESSON_KEYS,
  lessonKeys,
  lessonGroups,
  progressFromStats,
  slippedKeys,
  spaceStatus,
  unlockedKeys,
  type LessonProgress,
} from './curriculum';
import { confusionDrill, slipsFromResults, type Slip } from './drill';

/** The first keys every lesson needs: without them there is no line to type. */
const HOME_LETTERS = ['a', 's', 'd', 'f', 'j', 'k', 'l'];

/** "a", "a or s", "a, s or j". */
const orList = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}`);

export const noHomeText = (absent: string[]) =>
  `Lessons start on the home row, and no key on your board types ${orList(absent)}. Set up your board again to fix it.`;

/** Shown for the first line, when the computer types some punctuation from other keys. */
export const offText = (marks: string[]) => `Your computer types ${marks.join(' ')} another way, so lessons leave ${marks.length > 1 ? 'them' : 'it'} out.`;

/** Lines without a new key before the lesson says what it is waiting for. */
export const STUCK_LINES = 20;

/** Rounded down, so a number just short of the target never reads as the target. */
const pct = (x: number) => `${Math.floor(x * 100 + 1e-9)}%`;

const whole = (wpm: number) => Math.floor(wpm + 1e-9);

export const waitingText = (what: 'New keys' | 'Capitals', key: string, has: { wpm: number; accuracy: number }, needsWpm: number, needsAccuracy: number) =>
  has.accuracy < needsAccuracy - 1e-9
    ? `${what} wait until ${key} reaches ${pct(needsAccuracy)} accuracy. It is at ${pct(has.accuracy)} now.`
    : `${what} wait until ${key} reaches ${Math.ceil(needsWpm - 1e-9)} wpm. It is at ${whole(has.wpm)} now.`;

export const slowDownText = (accuracy: number) => `Slow down: last line was ${pct(accuracy)} accurate. Clean presses first, speed comes later.`;

export const ALL_OPEN = 'The home row is learned. Every key is open now.';

const MISSED_DELAY_LINES = 2;
const FATIGUE_K = 3;
const NGRAM_DRILLS = 3;
const NGRAM_WINDOW_MS = 30 * 86400000;

interface Loaded {
  progress: LessonProgress;
  lastLineEnd: number | null;
  /** The board the saved progress belongs to; null when nothing is saved yet. */
  owner: string | null;
  /** The way the keys opened when it was saved. */
  openAllKeys: boolean;
  /** Lines typed since the last new key, over all visits. */
  waited: number;
}

type SavedProgress = LessonProgress & { profileId?: string; openAllKeys?: boolean; waited?: number };

const STATUS_CLASS: Record<KeyStatus, string> = {
  locked: 'text-zinc-700 border-zinc-900',
  learning: 'text-zinc-200 border-zinc-700',
  graduated: 'text-emerald-300 border-emerald-800',
};

/** Names the keys that just unlocked. */
function UnlockedKeys({ keys }: { keys: string[] }) {
  return (
    <FrameMessage className="text-sm text-zinc-200">
      Unlocked
      {keys.map((k) => (
        <Fragment key={k}>
          {' '}
          <span className="ml-1 inline-block w-7 rounded border border-amber-400/60 text-center font-mono leading-6 text-amber-300">{k}</span>
        </Fragment>
      ))}
    </FrameMessage>
  );
}

export function LessonScreen({
  repo,
  settings,
  session: sessionProp,
  seed,
  paused = false,
  onSetUp,
  onSettings,
}: {
  repo: Repo;
  settings: Settings;
  session?: SessionClock;
  seed?: number;
  /** True while something sits over the lesson (the welcome card): keys are not taken. */
  paused?: boolean;
  /** Opens setup, for a board that cannot make a lesson. */
  onSetUp?(): void;
  /** Opens Settings, where the targets are. */
  onSettings?(): void;
}) {
  const { board, profile } = useKeymap();
  const profileId = profile?.id ?? 'standard';
  const session = useMemo(() => sessionProp ?? createSessionClock(), [sessionProp]);
  const [lineRates, setLineRates] = useState<{ sessionId: string; rate: number }[]>([]);
  const [ngrams, setNgrams] = useState<string[]>([]);
  const { targetWpm, targetAccuracy, idleMs, openAllKeys } = settings;
  const keyStats = useKeyStats(repo, settings);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [lineIndex, setLineIndex] = useState(0);
  const [slowDown, setSlowDown] = useState<number | null>(null);
  /** The keys the last line unlocked. */
  const [opened, setOpened] = useState<string[]>([]);
  const rng = useMemo(() => mulberry32(seed ?? Date.now() >>> 0), [seed]);
  const missed = useRef(new MissedQueue(MISSED_DELAY_LINES));
  const slips = useRef<Slip[]>([]);
  const groups = useMemo(() => lessonGroups(board, openAllKeys), [board, openAllKeys]);
  const absent = useMemo(() => {
    const typed = new Set(lessonKeys(board));
    return HOME_LETTERS.filter((c) => !typed.has(c));
  }, [board]);

  useEffect(() => {
    void Promise.all([repo.getKv<SavedProgress>('lessonProgress'), repo.listLines(1)]).then(([saved, lines]) =>
      setLoaded({
        progress: saved ? { groupIndex: saved.groupIndex, stage: saved.stage } : INITIAL_PROGRESS,
        lastLineEnd: lines[0]?.endedAt ?? null,
        // progress saved before boards had ids was made on a Lotus 58, the only board then
        owner: saved ? (saved.profileId ?? 'lotus58') : null,
        openAllKeys: saved?.openAllKeys ?? false,
        waited: saved?.waited ?? 0,
      }),
    );
  }, [repo]);

  const loadedAll = loaded !== null && keyStats.loaded;
  const foreign = loadedAll && loaded.owner !== null && (loaded.owner !== profileId || loaded.openAllKeys !== openAllKeys);
  const ready = loadedAll && !foreign && absent.length === 0;

  // Progress saved on another board, or with the keys opening another way: rebuild it from per-key stats, which belong to the letters.
  useEffect(() => {
    if (!foreign || !loaded) return;
    const progress = progressFromStats(groups, keyStats.stats, targetWpm, targetAccuracy, keyStats.everGraduated, loaded.progress);
    setLoaded({ ...loaded, progress, owner: profileId, openAllKeys, waited: 0 });
    void repo.setKv('lessonProgress', { ...progress, profileId, ...(openAllKeys && { openAllKeys }) } satisfies SavedProgress);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foreign]);
  const stage = loaded?.progress.stage;

  // Loaded once on entering the stage, from a bounded window, so a long log never stalls the next line.
  useEffect(() => {
    if (stage !== 'ngrams') return;
    let live = true;
    void repo.listStrokes(Date.now() - NGRAM_WINDOW_MS).then((rows) => {
      if (!live) return;
      const merged = new Map([...ngramLatencies(rows, 2), ...ngramLatencies(rows, 3)]);
      setNgrams(slowestNgrams(merged, board, NGRAM_DRILLS));
    });
    return () => {
      live = false;
    };
  }, [repo, board, stage]);

  const line = useMemo(() => {
    if (!ready) return null;
    const keys = unlockedKeys(groups, loaded.progress);
    const stats = keyStats.stats;
    const slipped = slippedKeys(keys, stats, targetWpm, targetAccuracy, keyStats.everGraduated);
    const focus = focusKey(keys, stats, targetWpm, targetAccuracy, board, keyStats.everGraduated, Date.now(), lineIndex % 2 === 0);
    const stage = slipped.length ? 'letters' : loaded.progress.stage;
    const allowed = new Set(keys);
    const due = missed.current.due(lineIndex, (w) => [...w.toLowerCase()].every((c) => allowed.has(c)), 3);
    const pinky = new Set(LESSON_KEYS.filter((k) => resolveChar(board, k)?.key.finger === 'pinky'));
    const contrast = confusionDrill(slips.current, lineIndex, keys);
    const words = generateLessonLine({ keys, focus, stage, missed: due, ngrams, rng, pinky, contrast });
    return { words, focus, stage, keys, contrast };
    // a new line only when the line index or progress changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, lineIndex, loaded?.progress, groups, board]);

  const engine = useMemo(
    () =>
      line
        ? createEngine(board, 'stop', line.words, {
            strictShift: line.stage === 'shift',
            idleMs,
            restartWordOnError: settings.restartWordOnError,
          })
        : createEngine(board, 'stop', [], { strictShift: false, idleMs }),
    [line, board, idleMs, settings.restartWordOnError],
  );
  const view = useSyncExternalStore(engine.subscribe, engine.view);

  function finishLine() {
    if (!line || !loaded) return;
    const words = engine.view().committed;
    const results = words.flatMap((w) => w.results);
    const chars = results.filter((r) => r.stroke.kind === 'char');
    keyStats.record(results, 'stop');
    slips.current = [...slips.current, ...slipsFromResults(results, lineIndex)].slice(-200);
    for (const w of words) if (w.results.some((r) => !r.correct)) missed.current.push(w.target, lineIndex);

    const times = results.map((r) => r.stroke.t);
    const active = activeMs(times, idleMs);
    const accuracy = chars.length ? chars.filter((r) => r.correct).length / chars.length : 1;
    const typedChars = line.words.join(' ').length;
    const wpm = active > 0 ? typedChars / 5 / (active / 60000) : 0;
    const endedAt = times[times.length - 1] ?? Date.now();
    const cold = isFirstOfDay(loaded.lastLineEnd, times[0] ?? endedAt);
    const sessionId = session.current();
    setLineRates((r) => [...r, { sessionId, rate: 1 - accuracy }]);
    void repo.addLine({ sessionId, endedAt, accuracy, wpm, cold, stage: line.stage, focus: line.focus });
    void repo.addDayTime(localDate(endedAt), active);

    const progress = advance(groups, loaded.progress, keyStats.stats, targetWpm, targetAccuracy, keyStats.everGraduated);
    const waited = progress === loaded.progress && progress.stage === 'letters' ? loaded.waited + 1 : 0;
    void repo.setKv('lessonProgress', { ...progress, profileId, ...(openAllKeys && { openAllKeys }), ...(waited && { waited }) } satisfies SavedProgress);

    setSlowDown(accuracy < targetAccuracy ? accuracy : null);
    setOpened(progress.groupIndex > loaded.progress.groupIndex ? groups[progress.groupIndex] : []);
    setLoaded({ progress, lastLineEnd: endedAt, owner: profileId, openAllKeys, waited });
    setLineIndex((i) => i + 1);
  }

  function onStroke(stroke: Stroke) {
    if (!line) return;
    if (
      stroke.kind === 'char' &&
      stroke.ch !== engine.nextChar() &&
      locateStroke(board, stroke.code, stroke.shiftSide !== 'none') === null
    ) {
      return;
    }
    const r = engine.apply(stroke);
    if (!r || r.stroke.kind !== 'char') return;
    repo.strokeWriter.push(toRow(r, line.words[r.wordIndex] ?? '', 'stop', session.at(r.stroke.t)));
    if (r.correct && engine.nextChar() === null) finishLine();
  }

  useKeyCapture(onStroke, ready && !paused);
  useEffect(() => () => void repo.strokeWriter.flush(), [repo]);

  const unlocked = useMemo(() => new Set(line?.keys ?? []), [line]);
  const statuses = useMemo(() => {
    const m = new Map<string, KeyStatus>([[' ', spaceStatus(board, keyStats.everGraduated)]]);
    for (const k of LESSON_KEYS) m.set(k, keyStatus(k, unlocked, keyStats.stats, targetWpm, targetAccuracy, keyStats.everGraduated));
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocked, keyStats.version, targetWpm, targetAccuracy, board]);

  const heatmap = useMemo(
    () => (settings.heatmap === 'off' ? null : keyHeat(keyStats.stats, board, settings.heatmap)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings.heatmap, keyStats.version, board],
  );
  const hesitating = useHesitation(view.lastResult?.stroke.t ?? null, settings.hintDelayMs);
  const nextChar = engine.nextChar();
  const nextRoute = useMemo(() => (nextChar === null ? null : resolveChar(board, nextChar)), [board, nextChar]);

  const sessionRates = lineRates.filter((l) => l.sessionId === session.current()).map((l) => l.rate);
  const tired = settings.fatigueWarning && fatigued(sessionRates, FATIGUE_K, 1 - targetAccuracy);
  const notice = useFatigueNotice(tired, sessionRates.length);

  /** The key the next unlock waits for most, once it has enough presses to say why. */
  function waitingFor(keys: string[]) {
    const short = keys.filter((k) => !isGraduated(keyStats.stats.get(k), targetWpm, targetAccuracy, keyStats.everGraduated.has(k)));
    if (!short.length) return null;
    const key = focusKey(short, keyStats.stats, targetWpm, targetAccuracy, board);
    const stat = keyStats.stats.get(key);
    if (!stat || stat.samples.length < MIN_ATTEMPTS) return null;
    const has = { wpm: keyWpm(stat) ?? 0, accuracy: keyAccuracy(stat) };
    const needs = graduationLines(targetWpm, targetAccuracy, keyStats.everGraduated.has(key));
    // the last keys to open are followed by the capitals
    const what = loaded!.progress.groupIndex < groups.length - 1 ? 'New keys' : 'Capitals';
    return { text: waitingText(what, key, has, needs.wpm, needs.accuracy), speed: has.accuracy >= needs.accuracy - 1e-9 };
  }

  if (absent.length) {
    return (
      <PracticeFrame>
        <FrameSlot area="main">
          <WordsSpace>
            <p className="text-amber-300">{noHomeText(absent)}</p>
            {onSetUp && (
              <button type="button" onClick={onSetUp} className="mt-4 rounded border border-zinc-700 px-3 py-1 text-sm text-zinc-200 hover:border-zinc-500">
                Set up again
              </button>
            )}
          </WordsSpace>
          <BoardView board={board} next={null} statuses={statuses} hesitating={false} visible={settings.boardVisible} heatmap={null} />
        </FrameSlot>
      </PracticeFrame>
    );
  }

  // a blank frame for the moment the lesson loads; a loading line would only flash
  if (!ready || !line) return null;

  const waiting = loaded.waited >= STUCK_LINES && loaded.progress.stage === 'letters' ? waitingFor(line.keys) : null;
  const offKeys = LESSON_KEYS.filter((k) => board.off.has(k));

  return (
    <PracticeFrame>
      <FrameSlot area="top">
        <div className="text-sm text-zinc-400">
          Focus: <span className="font-mono text-amber-300">{line.focus}</span>
          <span className="ml-4 text-dim">stage: {line.stage}</span>
          {line.contrast && (
            <span className="ml-4" title="These two keys keep standing in for each other, so this line puts them side by side">
              Drill:{' '}
              <span className="font-mono text-sky-300">
                {line.contrast[0]} / {line.contrast[1]}
              </span>
            </span>
          )}
        </div>
      </FrameSlot>
      <FrameSlot area="message">
        {opened.length > 0 ? (
          opened.length > 4 ? (
            <FrameMessage className="text-sm text-zinc-200" text={ALL_OPEN} />
          ) : (
            <UnlockedKeys keys={opened} />
          )
        ) : notice.show ? (
          <FatigueBanner onDismiss={notice.dismiss} />
        ) : slowDown !== null ? (
          <FrameMessage className="text-sm text-rose-300" text={slowDownText(slowDown)} />
        ) : waiting ? (
          <FrameMessage className="text-sm text-zinc-300">
            {waiting.text}{' '}
            {waiting.speed && onSettings && (
              <button type="button" onClick={onSettings} className="ml-2 text-zinc-200 underline hover:text-zinc-100">
                Change the target
              </button>
            )}
          </FrameMessage>
        ) : lineIndex === 0 && offKeys.length > 0 ? (
          <FrameMessage className="text-sm text-zinc-400" text={offText(offKeys)} />
        ) : null}
      </FrameSlot>
      <FrameSlot area="main">
        <TextView view={view} mode="stop" />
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
        <div className="flex flex-wrap gap-1.5" aria-label="lesson keys">
          {groups.flat().map((k) => {
            const st = keyStats.stats.get(k);
            const status = statuses.get(k) ?? 'locked';
            const wpm = st ? keyWpm(st) : null;
            return (
              <div
                key={k}
                data-strip-key={k}
                data-status={status}
                title={st ? `${wpm === null ? '-' : whole(wpm)} wpm, ${pct(keyAccuracy(st))}` : 'no data yet'}
                className={`w-9 rounded border px-1 py-0.5 text-center font-mono text-sm ${STATUS_CLASS[status]} ${
                  k === line.focus ? 'ring-1 ring-amber-400' : ''
                }`}
              >
                {k}
                <div className="h-3 text-[9px] leading-3 text-dim">{status === 'locked' || !wpm ? '' : whole(wpm)}</div>
              </div>
            );
          })}
        </div>
        {settings.boardVisible && (
          <div className="mt-4">
            <FingerKey />
          </div>
        )}
      </FrameSlot>
    </PracticeFrame>
  );
}
