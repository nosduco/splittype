import type { KeyStat } from '../stats/keystats';
import type { ChunkRow, DayRow, LineRow, StrokeRow, TestRow } from './repo';

/** Everything Export writes: one array of rows per table. */
export interface ExportData {
  kv: { key: string; value: unknown }[];
  strokes: StrokeRow[];
  keyStats: KeyStat[];
  chunks: ChunkRow[];
  lines: LineRow[];
  days: DayRow[];
  tests: TestRow[];
}

const isRow = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const rows = (x: unknown): x is Record<string, unknown>[] => Array.isArray(x) && x.every(isRow);
const keyed = (x: unknown, field: string): x is Record<string, unknown>[] => rows(x) && x.every((r) => typeof r[field] === 'string');

const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
const oneOf = (xs: readonly string[]) => (x: unknown) => typeof x === 'string' && xs.includes(x);
const isHand = oneOf(['L', 'R']);
const isRowName = oneOf(['number', 'top', 'home', 'bottom', 'extra', 'thumb']);
const isFinger = oneOf(['pinky', 'ring', 'middle', 'index', 'thumb']);

/** A key with everything the board picture and the coaching read from it. */
const isKey = (k: Record<string, unknown>) =>
  typeof k.id === 'string' &&
  isHand(k.hand) &&
  isRowName(k.row) &&
  isFinger(k.finger) &&
  typeof k.inner === 'boolean' &&
  [k.col, k.cx, k.cy, k.w, k.h, k.rotation].every(num) &&
  Array.isArray(k.layers) &&
  k.layers.every(num);

const isProfile = (v: unknown) =>
  isRow(v) &&
  typeof v.name === 'string' &&
  typeof v.layoutTrusted === 'boolean' &&
  (v.offChars === undefined || (Array.isArray(v.offChars) && v.offChars.every((c) => typeof c === 'string'))) &&
  rows(v.keys) &&
  v.keys.length > 0 &&
  v.keys.every(isKey) &&
  rows(v.encoders) &&
  v.encoders.every((e) => [e.index, e.cx, e.cy].every(num));

/** Per-key stats: the samples every key's speed and accuracy come from. */
const isKeyStat = (r: Record<string, unknown>) =>
  rows(r.samples) && r.samples.every((s) => num(s.t) && typeof s.correct === 'boolean' && (s.latencyMs === null || num(s.latencyMs)));

/** The kv entries the app reads at start, each with the shape it needs; a wrong one would leave the app blank. */
const KV_CHECKS: Record<string, (v: unknown) => boolean> = {
  boardProfile: isProfile,
  settings: isRow,
  lessonProgress: isRow,
  everGraduated: (v) => Array.isArray(v) && v.every((x) => typeof x === 'string'),
  tab: (v) => typeof v === 'string',
};

/**
 * A splittype export, or null for anything else. The table shape is the check: every table is an
 * array of rows, the tables keyed by a string carry it, per-key stats carry their samples, and the
 * stored entries the app reads at start have the shape it needs. `tests` is missing in exports made
 * before timed tests, and reads as none.
 */
export function parseExport(text: string): ExportData | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRow(data)) return null;
  const tests = data.tests ?? [];
  if (!keyed(data.kv, 'key') || !keyed(data.keyStats, 'char') || !keyed(data.days, 'date')) return null;
  if (!data.keyStats.every(isKeyStat)) return null;
  if (!rows(data.strokes) || !rows(data.chunks) || !rows(data.lines) || !rows(tests)) return null;
  if (!data.kv.every((r) => !Object.hasOwn(KV_CHECKS, r.key as string) || KV_CHECKS[r.key as string](r.value))) return null;
  return { ...(data as unknown as ExportData), tests: tests as unknown as TestRow[] };
}
