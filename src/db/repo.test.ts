import 'fake-indexeddb/auto';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../settings/settings';
import { openRepo, type StrokeRow } from './repo';

let n = 0;
const fresh = () => openRepo(`test-${n++}`);
const row = (): StrokeRow => ({
  t: Date.now(),
  mode: 'free',
  sessionId: 's1',
  target: 'the',
  pos: 0,
  expected: 't',
  typed: 't',
  kind: 'char',
  code: 'KeyT',
  shiftSide: 'none',
  latencyMs: 120,
  correct: true,
  label: null,
  sameHandShift: false,
  drift: false,
});

afterEach(() => vi.restoreAllMocks());

describe('repo', () => {
  test('settings default and round trip', async () => {
    const repo = await fresh();
    expect(await repo.loadSettings()).toEqual(DEFAULT_SETTINGS);
    await repo.saveSettings({ ...DEFAULT_SETTINGS, chunkWords: 50 });
    expect((await repo.loadSettings()).chunkWords).toBe(50);
  });

  test('stroke writer batches until flush', async () => {
    const repo = await fresh();
    repo.strokeWriter.push(row());
    repo.strokeWriter.push(row());
    repo.strokeWriter.push(row());
    await repo.strokeWriter.flush();
    expect(await repo.listStrokes()).toHaveLength(3);
  });

  test('day time accumulates', async () => {
    const repo = await fresh();
    await repo.addDayTime('2026-12-12', 1000);
    await repo.addDayTime('2026-12-12', 500);
    expect(await repo.listDays()).toEqual([{ date: '2026-12-12', activeMs: 1500 }]);
  });

  test('falls back to memory when IndexedDB is missing', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new Error('IndexedDB unavailable');
    });
    const repo = await fresh();
    expect(repo.persistent).toBe(false);
    await repo.saveSettings({ ...DEFAULT_SETTINGS, chunkWords: 25 });
    expect((await repo.loadSettings()).chunkWords).toBe(25);
  });

  test('export covers every table', async () => {
    const repo = await fresh();
    expect(Object.keys(await repo.exportAll()).sort()).toEqual(['chunks', 'days', 'keyStats', 'kv', 'lines', 'strokes']);
  });
});
