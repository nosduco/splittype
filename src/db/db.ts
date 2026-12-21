import Dexie, { type Table } from 'dexie';
import type { KeyStat } from '../stats/keystats';
import type { DayTotals } from '../stats/totals';
import type { ChunkRow, LineRow, StrokeRow, TestRow } from './repo';

export class SplitDB extends Dexie {
  kv!: Table<{ key: string; value: unknown }, string>;
  strokes!: Table<StrokeRow, number>;
  keyStats!: Table<KeyStat, string>;
  chunks!: Table<ChunkRow, number>;
  lines!: Table<LineRow, number>;
  days!: Table<{ date: string; activeMs: number }, string>;
  tests!: Table<TestRow, number>;
  /** Counted from `strokes` when Stats opens; never exported, since a file's keystrokes give them again. */
  totals!: Table<DayTotals, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      kv: 'key',
      strokes: '++id, t, sessionId',
      keyStats: 'char',
      chunks: '++id, endedAt, sessionId',
      lines: '++id, endedAt, sessionId',
      days: 'date',
    });
    // version 2 only adds a table: existing data is kept as it is
    this.version(2).stores({ tests: '++id, endedAt' });
    this.version(3).stores({ totals: 'date' });
  }
}
