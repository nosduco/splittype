import { useEffect, useRef, useState } from 'react';
import type { Board } from '../board/keymap';
import type { Repo } from '../db/repo';
import { spaceStatus } from '../lessons/curriculum';
import type { Settings } from '../settings/settings';
import type { StrokeResult } from '../typing/engine';
import { addAttempt, attemptsFromResults, isGraduated, keyStatus, SHIFT_KEY, type KeyStat, type KeyStatus } from './keystats';

const SAVE_STATS_MS = 2000;
const EVER_KEY = 'everGraduated';

/** Key statuses for the Typing tab, where no key is locked. */
export function statusMap(
  stats: Map<string, KeyStat>,
  settings: Settings,
  board: Board,
  everGraduated: Set<string>,
) {
  const m = new Map<string, KeyStatus>([[' ', spaceStatus(board, everGraduated)]]);
  for (const char of stats.keys()) {
    m.set(char, keyStatus(char, null, stats, settings.targetWpm, settings.targetAccuracy, everGraduated));
  }
  return m;
}

/**
 * Per-key stats shared by both modes. Applies a batch of results, remembers which keys have ever
 * graduated (graduation sticks, see isGraduated), and saves both later, off the keydown path.
 */
export function useKeyStats(repo: Repo, settings: Settings) {
  const stats = useRef(new Map<string, KeyStat>());
  const ever = useRef(new Set<string>());
  const dirty = useRef(new Set<string>());
  const everDirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [version, setVersion] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    void Promise.all([repo.loadKeyStats(), repo.getKv<string[]>(EVER_KEY)]).then(([m, saved]) => {
      for (const [k, v] of m) if (!stats.current.has(k)) stats.current.set(k, v);
      for (const k of saved ?? []) ever.current.add(k);
      setLoaded(true);
      setVersion((v) => v + 1);
    });
  }, [repo]);

  const flush = () => {
    timer.current = null;
    const rows = [...dirty.current].map((k) => stats.current.get(k)!).filter(Boolean);
    dirty.current.clear();
    if (rows.length) void repo.saveKeyStats(rows);
    if (everDirty.current) {
      everDirty.current = false;
      void repo.setKv(EVER_KEY, [...ever.current]);
    }
  };

  // closing the page within the wait would lose the last line, so save then too
  useEffect(() => {
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function record(results: StrokeResult[], mode: 'free' | 'stop') {
    for (const { key, sample } of attemptsFromResults(results, mode)) {
      const stat = addAttempt(stats.current.get(key) ?? { char: key, samples: [] }, sample);
      stats.current.set(key, stat);
      dirty.current.add(key);
      // Shift graduates on accuracy alone
      if (!ever.current.has(key) && isGraduated(stat, key === SHIFT_KEY ? 0 : settings.targetWpm, settings.targetAccuracy)) {
        ever.current.add(key);
        everDirty.current = true;
      }
    }
    if (!timer.current) timer.current = setTimeout(flush, SAVE_STATS_MS);
    setVersion((v) => v + 1);
  }

  return { stats: stats.current, everGraduated: ever.current, record, version, loaded };
}
