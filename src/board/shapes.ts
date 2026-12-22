import type { Finger, Hand, RowName } from './geometry';
import type { ProfileKey, ShapeKind, ShapeParams } from './profile';

/** The four shapes offered at setup. Names are examples that help people recognize their board. */
export const SHAPES: Record<ShapeKind, { title: string; examples: string; defaults: ShapeParams }> = {
  'row-split': {
    title: 'Regular keyboard, cut in half',
    examples: 'Kinesis Freestyle, Keychron Q11, Dygma Raise',
    defaults: { kind: 'row-split', columns: 6, numberRow: true, extraBottomRow: false, thumbs: 1 },
  },
  'columns-number': {
    title: 'Columns + number row',
    examples: 'Lily58, Sofle, Lotus 58, Iris, ZSA Voyager',
    defaults: { kind: 'columns-number', columns: 6, numberRow: true, extraBottomRow: false, thumbs: 4 },
  },
  columns: {
    title: 'Columns, no number row',
    examples: 'Corne, Sweep',
    defaults: { kind: 'columns', columns: 6, numberRow: false, extraBottomRow: false, thumbs: 3 },
  },
  'thumb-cluster': {
    title: 'Big thumb clusters',
    examples: 'Moonlander, Ergodox, Glove80, Advantage 360',
    defaults: { kind: 'thumb-cluster', columns: 7, numberRow: true, extraBottomRow: true, thumbs: 6 },
  },
};

/** Fingers by column from the outer edge. A 6th column goes to the pinky, a 7th to the index. */
const FINGERS: Record<5 | 6 | 7, Finger[]> = {
  5: ['pinky', 'ring', 'middle', 'index', 'index'],
  6: ['pinky', 'pinky', 'ring', 'middle', 'index', 'index'],
  7: ['pinky', 'pinky', 'ring', 'middle', 'index', 'index', 'index'],
};

/** The column finger rule for any column count: extra outer columns are pinky, fewer drop the outer ones. */
export function fingersFor(columns: number): Finger[] {
  if (columns === 5 || columns === 6 || columns === 7) return FINGERS[columns];
  if (columns < 5) return FINGERS[5].slice(5 - Math.max(0, columns));
  return [...new Array<Finger>(columns - 7).fill('pinky'), ...FINGERS[7]];
}

/** Cosmetic column stagger in key units, by finger: the middle finger sits highest. */
const COLUMN_DROP: Record<Finger, number> = { pinky: 0.35, ring: 0.12, middle: 0, index: 0.18, thumb: 0 };
/** Row stagger of a regular keyboard, in key units. */
const ROW_SHIFT: Partial<Record<RowName, number>> = { number: 0, top: 0.5, home: 0.75, bottom: 1.25 };
const GAP = 2;

export function generateShape(p: ShapeParams): ProfileKey[] {
  const rowSplit = p.kind === 'row-split';
  const columns = rowSplit ? 6 : p.columns;
  const fingers = FINGERS[columns];
  const indexHome = fingers.indexOf('index');
  const rows: RowName[] = [
    ...(p.numberRow ? (['number'] as RowName[]) : []),
    'top',
    'home',
    'bottom',
    ...(!rowSplit && p.extraBottomRow ? (['extra'] as RowName[]) : []),
  ];
  const halfWidth = columns + (rowSplit ? 1.25 : 0);
  const rightOrigin = halfWidth + GAP;
  const keys: ProfileKey[] = [];

  const place = (hand: Hand, x: number, y: number): [number, number] => {
    // the right half mirrors the left: its outer column is furthest right
    const cx = hand === 'L' ? x + 0.5 : rightOrigin + (halfWidth - x) - 0.5;
    return [cx, y + 0.5];
  };
  // a regular keyboard's rows step to the right on both halves, so its right half is no mirror image
  const rowStart = (hand: Hand, row: RowName) => {
    const shift = ROW_SHIFT[row] ?? 0;
    return hand === 'L' ? shift : halfWidth - columns - shift;
  };

  for (const hand of ['L', 'R'] as Hand[]) {
    rows.forEach((row, r) => {
      for (let col = 0; col < columns; col++) {
        const finger = fingers[col];
        const x = rowSplit ? col + rowStart(hand, row) : col;
        const y = rowSplit ? r : r + COLUMN_DROP[finger];
        const [cx, cy] = place(hand, x, y);
        keys.push({ id: `${hand}:${row}:${col}`, hand, row, col, finger, inner: col > indexHome, cx, cy, w: 1, h: 1, rotation: 0, layers: [] });
      }
    });
    const cluster = p.kind === 'thumb-cluster';
    // one curved row moving inward, ending by the inner edge so the gap between halves stays clear
    const start = Math.max(0, Math.min(indexHome - 1, columns - p.thumbs));
    for (let i = 0; i < p.thumbs; i++) {
      // big thumb clusters: rows of three under the index columns
      const step = cluster ? i % 3 : i;
      const col = cluster ? indexHome - 1 + step : start + step;
      const x = col + (rowSplit ? 0.5 : 0);
      const y = rows.length + 0.3 + (cluster ? Math.floor(i / 3) : 0) + step * 0.15;
      const [cx, cy] = place(hand, x, y);
      const rotation = rowSplit ? 0 : (hand === 'L' ? 1 : -1) * step * 8;
      keys.push({ id: `${hand}:thumb:${i}`, hand, row: 'thumb', col, finger: 'thumb', inner: false, cx, cy, w: 1, h: 1, rotation, layers: [] });
    }
  }
  return keys;
}
