import type { EndlessOptions } from '../content/endlessgen';
import type { Finger } from '../board/geometry';
import { mergeSettings, type Settings } from '../settings/settings';
import type { KeyStat } from '../stats/keystats';
import { addStrokes, type DayTotals } from '../stats/totals';
import type { ChunkStats } from '../stats/wpm';
import type { Label, ShiftSide, Stroke } from '../typing/types';
import { SplitDB } from './db';
import type { ExportData } from './importData';

export interface StrokeRow {
  id?: number;
  t: number;
  mode: 'free' | 'stop';
  sessionId: string;
  target: string;
  pos: number;
  expected: string | null;
  typed: string | null;
  kind: Stroke['kind'];
  code: string;
  shiftSide: ShiftSide;
  latencyMs: number | null;
  correct: boolean;
  label: Label | null;
  sameHandShift: boolean;
  drift: boolean;
}

export interface ChunkRow extends ChunkStats {
  id?: number;
  sessionId: string;
}

/** A finished time or words test from the Endless tab. */
export interface TestRow {
  id?: number;
  mode: 'time' | 'words';
  n: number;
  netWpm: number;
  rawWpm: number;
  accuracy: number;
  labels: Partial<Record<Label, number>>;
  sameHandShift: number;
  drift: number;
  worstKeys: string[];
  worstFinger: Finger | null;
  durationMs: number;
  activeMs: number;
  endedAt: number;
  sessionId: string;
  /** The content options the test ran with; missing on results saved before they were recorded (all off). */
  content?: EndlessOptions;
}

export interface LineRow {
  id?: number;
  sessionId: string;
  endedAt: number;
  accuracy: number;
  wpm: number;
  cold: boolean;
  stage: string;
  focus: string;
}

export interface DayRow {
  date: string;
  activeMs: number;
}

export interface Repo {
  getKv<T>(key: string): Promise<T | undefined>;
  setKv(key: string, v: unknown): Promise<void>;
  loadSettings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<void>;
  strokeWriter: { push(r: StrokeRow): void; flush(): Promise<void> };
  listStrokes(sinceT?: number): Promise<StrokeRow[]>;
  /** Counts per day, oldest first, up to the last keystroke written. Only keystrokes not counted before are read. */
  loadTotals(): Promise<DayTotals[]>;
  loadKeyStats(): Promise<Map<string, KeyStat>>;
  saveKeyStats(s: KeyStat[]): Promise<void>;
  addChunk(c: ChunkRow): Promise<void>;
  /** Newest first. */
  listChunks(limit?: number): Promise<ChunkRow[]>;
  addTest(t: TestRow): Promise<void>;
  /** Newest first. */
  listTests(limit?: number): Promise<TestRow[]>;
  addLine(l: LineRow): Promise<void>;
  /** Newest first. */
  listLines(limit?: number): Promise<LineRow[]>;
  addDayTime(date: string, ms: number): Promise<void>;
  listDays(): Promise<DayRow[]>;
  exportAll(): Promise<Record<string, unknown[]>>;
  /** Replaces every table with an export's rows, in one go. Keystrokes waiting to be written are written first, then replaced. */
  importAll(data: ExportData): Promise<void>;
  /** Any stroke or key stat saved: someone has practiced in this browser. */
  hasHistory(): Promise<boolean>;
  persistent: boolean;
}

const FLUSH_MS = 2000;

function createWriter(write: (rows: StrokeRow[]) => Promise<unknown>): Repo['strokeWriter'] {
  let buffer: StrokeRow[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = async () => {
    if (timer) clearTimeout(timer);
    timer = null;
    const rows = buffer;
    buffer = [];
    if (rows.length) await write(rows);
  };
  if (typeof window !== 'undefined') window.addEventListener('pagehide', () => void flush());
  return {
    push(r) {
      buffer.push(r);
      if (!timer) timer = setTimeout(() => void flush(), FLUSH_MS);
    },
    flush,
  };
}

function dexieRepo(db: SplitDB): Repo {
  const writer = createWriter((rows) => db.strokes.bulkAdd(rows));
  const getKv = async <T>(key: string) => (await db.kv.get(key))?.value as T | undefined;
  const setKv = async (key: string, value: unknown) => {
    await db.kv.put({ key, value });
  };
  return {
    persistent: true,
    getKv,
    setKv,
    loadSettings: async () => mergeSettings(await getKv<Partial<Settings>>('settings')),
    saveSettings: (s) => setKv('settings', s),
    strokeWriter: writer,
    listStrokes: (sinceT) => (sinceT === undefined ? db.strokes.toArray() : db.strokes.where('t').aboveOrEqual(sinceT).toArray()),
    // one transaction, so two tabs cannot count the same keystroke twice
    loadTotals: () =>
      db.transaction('rw', db.strokes, db.totals, async () => {
        const totals = await db.totals.toArray();
        const upTo = totals.reduce((n, d) => Math.max(n, d.upTo), 0);
        const rows = await db.strokes.where(':id').above(upTo).toArray();
        if (!rows.length) return totals;
        const next = addStrokes(totals, rows);
        const before = new Set(totals);
        await db.totals.bulkPut(next.filter((d) => !before.has(d)));
        return next;
      }),
    loadKeyStats: async () => new Map((await db.keyStats.toArray()).map((s) => [s.char, s])),
    saveKeyStats: async (s) => {
      await db.keyStats.bulkPut(s);
    },
    addChunk: async (c) => {
      await db.chunks.add(c);
    },
    listChunks: (limit) => {
      const q = db.chunks.orderBy('endedAt').reverse();
      return (limit ? q.limit(limit) : q).toArray();
    },
    addTest: async (t) => {
      await db.tests.add(t);
    },
    listTests: (limit) => {
      const q = db.tests.orderBy('endedAt').reverse();
      return (limit ? q.limit(limit) : q).toArray();
    },
    addLine: async (l) => {
      await db.lines.add(l);
    },
    listLines: (limit) => {
      const q = db.lines.orderBy('endedAt').reverse();
      return (limit ? q.limit(limit) : q).toArray();
    },
    addDayTime: (date, ms) =>
      db.transaction('rw', db.days, async () => {
        const prev = await db.days.get(date);
        await db.days.put({ date, activeMs: (prev?.activeMs ?? 0) + ms });
      }),
    listDays: () => db.days.orderBy('date').toArray(),
    hasHistory: async () => (await db.strokes.limit(1).count()) > 0 || (await db.keyStats.limit(1).count()) > 0,
    exportAll: async () => ({
      kv: await db.kv.toArray(),
      strokes: await db.strokes.toArray(),
      keyStats: await db.keyStats.toArray(),
      chunks: await db.chunks.toArray(),
      lines: await db.lines.toArray(),
      days: await db.days.toArray(),
      tests: await db.tests.toArray(),
    }),
    async importAll(data) {
      await writer.flush();
      const tables = [db.kv, db.strokes, db.keyStats, db.chunks, db.lines, db.days, db.tests, db.totals];
      await db.transaction('rw', tables, async () => {
        // the totals stay empty: the next Stats visit counts them from the file's keystrokes
        for (const t of tables) await t.clear();
        await db.kv.bulkAdd(data.kv);
        await db.strokes.bulkAdd(data.strokes);
        await db.keyStats.bulkAdd(data.keyStats);
        await db.chunks.bulkAdd(data.chunks);
        await db.lines.bulkAdd(data.lines);
        await db.days.bulkAdd(data.days);
        await db.tests.bulkAdd(data.tests);
      });
    },
  };
}

function memoryRepo(): Repo {
  const kv = new Map<string, unknown>();
  const strokes: StrokeRow[] = [];
  const keyStats = new Map<string, KeyStat>();
  const chunks: ChunkRow[] = [];
  const lines: LineRow[] = [];
  const tests: TestRow[] = [];
  const days = new Map<string, number>();
  const writer = createWriter(async (rows) => {
    for (const r of rows) strokes.push(r);
  });
  const newest = <T extends { endedAt: number }>(xs: T[], limit?: number) =>
    [...xs].sort((a, b) => b.endedAt - a.endedAt).slice(0, limit ?? xs.length);
  return {
    persistent: false,
    getKv: async <T>(key: string) => kv.get(key) as T | undefined,
    setKv: async (key, v) => {
      kv.set(key, v);
    },
    loadSettings: async () => mergeSettings(kv.get('settings') as Partial<Settings> | undefined),
    saveSettings: async (s) => {
      kv.set('settings', s);
    },
    strokeWriter: writer,
    listStrokes: async (sinceT) => strokes.filter((r) => sinceT === undefined || r.t >= sinceT),
    loadTotals: async () => addStrokes([], strokes),
    loadKeyStats: async () => new Map(keyStats),
    saveKeyStats: async (s) => s.forEach((k) => keyStats.set(k.char, k)),
    addChunk: async (c) => {
      chunks.push(c);
    },
    listChunks: async (limit) => newest(chunks, limit),
    addTest: async (t) => {
      tests.push(t);
    },
    listTests: async (limit) => newest(tests, limit),
    addLine: async (l) => {
      lines.push(l);
    },
    listLines: async (limit) => newest(lines, limit),
    addDayTime: async (date, ms) => {
      days.set(date, (days.get(date) ?? 0) + ms);
    },
    listDays: async () => [...days.entries()].sort().map(([date, activeMs]) => ({ date, activeMs })),
    hasHistory: async () => strokes.length > 0 || keyStats.size > 0,
    exportAll: async () => ({
      kv: [...kv.entries()].map(([key, value]) => ({ key, value })),
      strokes,
      keyStats: [...keyStats.values()],
      chunks,
      lines,
      days: [...days.entries()].map(([date, activeMs]) => ({ date, activeMs })),
      tests,
    }),
    async importAll(data) {
      await writer.flush();
      // element by element: spreading a big table into one call overflows the stack part way through
      const refill = <T>(xs: T[], rows: T[]) => {
        xs.length = 0;
        for (const r of rows) xs.push(r);
      };
      kv.clear();
      data.kv.forEach((r) => kv.set(r.key, r.value));
      refill(strokes, data.strokes);
      keyStats.clear();
      data.keyStats.forEach((k) => keyStats.set(k.char, k));
      refill(chunks, data.chunks);
      refill(lines, data.lines);
      refill(tests, data.tests);
      days.clear();
      data.days.forEach((d) => days.set(d.date, d.activeMs));
    },
  };
}

export async function openRepo(name = 'splittype'): Promise<Repo> {
  try {
    const db = new SplitDB(name);
    await db.open();
    return dexieRepo(db);
  } catch {
    return memoryRepo();
  }
}
