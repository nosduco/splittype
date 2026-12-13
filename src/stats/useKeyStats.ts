import { useEffect, useRef, useState } from 'react';
import type { Repo } from '../db/repo';
import type { Settings } from '../settings/settings';
import type { StrokeResult } from '../typing/engine';
import { addAttempt, attemptsFromResults, keyStatus, type KeyStat, type KeyStatus } from './keystats';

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

