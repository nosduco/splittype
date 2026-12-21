import 'fake-indexeddb/auto';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../settings/settings';
import Dexie from 'dexie';
import { openRepo, type ChunkRow, type Repo, type StrokeRow, type TestRow } from './repo';
import { parseExport } from './importData';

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
  async function source(): Promise<Repo> {
    const src = await openRepo(`import-src-${n++}`);
    await src.saveSettings({ ...DEFAULT_SETTINGS, dailyTargetMin: 45 });
    await src.addDayTime('2026-12-01', 60000);
    return src;
  }
  const dataOf = async (r: Repo) => parseExport(JSON.stringify(await r.exportAll()))!;

  test('importAll replaces every table', async () => {
    const repo = await fresh();
    await repo.saveSettings({ ...DEFAULT_SETTINGS, dailyTargetMin: 30 });
    await repo.addDayTime('2026-11-01', 1000);
    repo.strokeWriter.push(row());
    await repo.strokeWriter.flush();
    await repo.importAll(await dataOf(await source()));
    expect((await repo.loadSettings()).dailyTargetMin).toBe(45);
    expect(await repo.listDays()).toEqual([{ date: '2026-12-01', activeMs: 60000 }]);
    expect(await repo.listStrokes()).toEqual([]);
  });

  test('keystrokes waiting in the writer do not land after an import', async () => {
    const repo = await fresh();
    const data = await dataOf(await source());
    repo.strokeWriter.push(row());
    await repo.importAll(data);
    await repo.strokeWriter.flush();
    expect(await repo.listStrokes()).toEqual([]);
  });

  test('a large import in the memory fallback replaces everything', async () => {
    const data = await dataOf(await source());
    const many = Array.from({ length: 300000 }, (_, i) => ({ ...row(), id: i + 1 }));
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new Error('IndexedDB unavailable');
    });
    const repo = await fresh();
    await repo.importAll({ ...data, strokes: many });
    expect((await repo.listStrokes()).length).toBe(300000);
    expect((await repo.loadSettings()).dailyTargetMin).toBe(45);
  });

  test('a failed import leaves the data as it was', async () => {
    const repo = await fresh();
    await repo.saveSettings({ ...DEFAULT_SETTINGS, dailyTargetMin: 30 });
    repo.strokeWriter.push(row());
    await repo.strokeWriter.flush();
    const data = await dataOf(await source());
    const dup = { ...row(), id: 7 };
    await expect(repo.importAll({ ...data, strokes: [dup, dup] })).rejects.toThrow();
    expect((await repo.loadSettings()).dailyTargetMin).toBe(30);
    expect(await repo.listStrokes()).toHaveLength(1);
  });

  test('the memory repo imports too', async () => {
    const data = await dataOf(await source());
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new Error('IndexedDB unavailable');
    });
    const repo = await fresh();
    expect(repo.persistent).toBe(false);
    await repo.saveSettings({ ...DEFAULT_SETTINGS, dailyTargetMin: 30 });
    repo.strokeWriter.push(row());
    await repo.importAll(data);
    await repo.strokeWriter.flush();
    expect((await repo.loadSettings()).dailyTargetMin).toBe(45);
    expect(await repo.listDays()).toEqual([{ date: '2026-12-01', activeMs: 60000 }]);
    expect(await repo.listStrokes()).toEqual([]);
  });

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
    expect(Object.keys(await repo.exportAll()).sort()).toEqual(['chunks', 'days', 'keyStats', 'kv', 'lines', 'strokes', 'tests']);
  });

  const attempts = async (r: Repo) => (await r.loadTotals()).reduce((n, d) => n + (d.chars.t?.attempts ?? 0), 0);
  const practice = async (r: Repo, strokes: number) => {
    for (let i = 0; i < strokes; i++) r.strokeWriter.push(row());
    await r.strokeWriter.flush();
  };

  test('daily totals count every keystroke once, however often they are read', async () => {
    const repo = await fresh();
    expect(await repo.loadTotals()).toEqual([]);
    await practice(repo, 3);
    expect(await attempts(repo)).toBe(3);
    expect(await attempts(repo)).toBe(3);
    await practice(repo, 2);
    expect(await attempts(repo)).toBe(5);
  });

  test('two tabs opening Stats at once do not count a keystroke twice', async () => {
    const name = `test-tabs-${n++}`;
    const [one, two] = [await openRepo(name), await openRepo(name)];
    await practice(one, 4);
    await Promise.all([one.loadTotals(), two.loadTotals()]);
    expect(await attempts(two)).toBe(4);
  });

  test('keystrokes already counted are not read again', async () => {
    const name = `test-reread-${n++}`;
    const repo = await openRepo(name);
    await practice(repo, 3);
    await repo.loadTotals();
    const raw = new Dexie(name);
    await raw.open();
    await raw.table('strokes').clear();
    raw.close();
    expect(await attempts(repo)).toBe(3);
  });

  test('an import counts the totals again from its own keystrokes', async () => {
    const src = await fresh();
    await practice(src, 2);
    await src.loadTotals();
    const data = await dataOf(src);
    const repo = await fresh();
    await practice(repo, 7);
    await repo.loadTotals();
    await repo.importAll(data);
    expect(await attempts(repo)).toBe(2);
    await practice(repo, 1);
    expect(await attempts(repo)).toBe(3);
  });

  test('the memory repo has daily totals too', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new Error('IndexedDB unavailable');
    });
    const repo = await fresh();
    await practice(repo, 3);
    expect(repo.persistent).toBe(false);
    expect(await attempts(repo)).toBe(3);
  });

  test('a version 2 database keeps its keystrokes and counts them', async () => {
    const name = `test-v2-${n++}`;
    const old = new Dexie(name);
    old.version(1).stores({ kv: 'key', strokes: '++id, t, sessionId', keyStats: 'char', chunks: '++id, endedAt, sessionId', lines: '++id, endedAt, sessionId', days: 'date' });
    old.version(2).stores({ tests: '++id, endedAt' });
    await old.table('strokes').bulkAdd([row(), row()]);
    old.close();
    const repo = await openRepo(name);
    expect(repo.persistent).toBe(true);
    expect(await repo.listStrokes()).toHaveLength(2);
    expect(await attempts(repo)).toBe(2);
  });

  test('tests are saved and listed newest first', async () => {
    const repo = await fresh();
    await repo.addTest(testRow(1));
    await repo.addTest(testRow(2));
    expect((await repo.listTests()).map((t) => t.endedAt)).toEqual([2, 1]);
    expect(await repo.listTests(1)).toHaveLength(1);
  });

  test('the memory repo keeps tests too', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new Error('IndexedDB unavailable');
    });
    const repo = await fresh();
    await repo.addTest(testRow(1));
    await repo.addTest(testRow(3));
    expect((await repo.listTests()).map((t) => t.endedAt)).toEqual([3, 1]);
    expect((await repo.exportAll()).tests).toHaveLength(2);
  });

  test('a version 1 database opens with its data and gains the tests table', async () => {
    const name = `test-v1-${n++}`;
    const old = new Dexie(name);
    old.version(1).stores({
      kv: 'key',
      strokes: '++id, t, sessionId',
      keyStats: 'char',
      chunks: '++id, endedAt, sessionId',
      lines: '++id, endedAt, sessionId',
      days: 'date',
    });
    await old.table('chunks').add({ endedAt: 5, sessionId: 's1' } as unknown as ChunkRow);
    old.close();
    const repo = await openRepo(name);
    expect(repo.persistent).toBe(true);
    expect((await repo.listChunks()).map((c) => c.endedAt)).toEqual([5]);
    await repo.addTest(testRow(7));
    expect(await repo.listTests()).toHaveLength(1);
  });
});

function testRow(endedAt: number): TestRow {
  return {
    mode: 'time',
    n: 30,
    netWpm: 50,
    rawWpm: 52,
    accuracy: 0.97,
    labels: {},
    sameHandShift: 0,
    drift: 0,
    worstKeys: [],
    worstFinger: null,
    durationMs: 30000,
    activeMs: 29000,
    endedAt,
    sessionId: 's1',
  };
}
