import Dexie, { type Table } from 'dexie';
import type { KeyStat } from '../stats/keystats';
import type { ChunkRow, LineRow, StrokeRow } from './repo';

export class SplitDB extends Dexie {
  kv!: Table<{ key: string; value: unknown }, string>;
  strokes!: Table<StrokeRow, number>;
  keyStats!: Table<KeyStat, string>;
  chunks!: Table<ChunkRow, number>;
  lines!: Table<LineRow, number>;
  days!: Table<{ date: string; activeMs: number }, string>;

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
  }
}
