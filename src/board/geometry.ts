export type Hand = 'L' | 'R';
export type Finger = 'pinky' | 'ring' | 'middle' | 'index' | 'thumb';
export type RowName = 'number' | 'top' | 'home' | 'bottom' | 'thumb';

export interface KeyPos {
  id: string;
  matrixRow: number;
  matrixCol: number;
  hand: Hand;
  row: RowName;
  /** Physical column: 0 = outer, 6 = the inner [ / ] keys and the top-inner key. */
  col: number;
  finger: Finger;
}

const ROWS: RowName[] = ['number', 'top', 'home', 'bottom'];

function fingerForCol(col: number): Finger {
  if (col <= 1) return 'pinky';
  if (col === 2) return 'ring';
  if (col === 3) return 'middle';
  return 'index';
}

export function posInfo(matrixRow: number, matrixCol: number): KeyPos {
  const hand: Hand = matrixRow < 5 ? 'L' : 'R';
  const r = matrixRow % 5;
  const base = { id: `${matrixRow},${matrixCol}`, matrixRow, matrixCol, hand };
  if (r < 4) {
    return { ...base, row: ROWS[r], col: matrixCol, finger: fingerForCol(matrixCol) };
  }
  if (matrixCol === 0) return { ...base, row: 'number', col: 6, finger: 'index' };
  if (matrixCol === 5) return { ...base, row: 'home', col: 6, finger: 'index' };
  return { ...base, row: 'thumb', col: matrixCol, finger: 'thumb' };
}
