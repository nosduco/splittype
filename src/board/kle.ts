export interface VialDefinition {
  matrix: { rows: number; cols: number };
  layouts: { labels: (string | string[])[]; keymap: unknown[][] };
}

export interface PhysicalKey {
  id: string;
  /** Centre point in key units. */
  cx: number;
  cy: number;
  w: number;
  h: number;
  /** Degrees, clockwise. */
  rotation: number;
}

export interface Encoder {
  index: number;
  cx: number;
  cy: number;
}

interface KleProps {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  r?: number;
  rx?: number;
  ry?: number;
  d?: boolean;
}

function optionBits(label: string | string[]): number {
  if (typeof label === 'string') return 1;
  const choices = label.length - 1;
  return Math.max(1, Math.ceil(Math.log2(choices)));
}

/** VIA packs layout options with the last option in the lowest bits. */
export function decodeLayoutOptions(labels: (string | string[])[], value: number): number[] {
  const out = new Array<number>(labels.length).fill(0);
  let shift = 0;
  for (let i = labels.length - 1; i >= 0; i--) {
    const bits = optionBits(labels[i]);
    out[i] = (value >> shift) & ((1 << bits) - 1);
    shift += bits;
  }
  return out;
}

function rotate(x: number, y: number, ox: number, oy: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  const dx = x - ox;
  const dy = y - oy;
  return [ox + dx * Math.cos(a) - dy * Math.sin(a), oy + dx * Math.sin(a) + dy * Math.cos(a)];
}

export function parseKle(def: VialDefinition, layoutOptions: number): { keys: PhysicalKey[]; encoders: Encoder[] } {
  const choices = decodeLayoutOptions(def.layouts.labels, layoutOptions);
  const keys: PhysicalKey[] = [];
  const encoderPoints = new Map<number, [number, number][]>();
  const cur = { x: 0, y: 0, w: 1, h: 1, r: 0, rx: 0, ry: 0, d: false };

  for (const row of def.layouts.keymap) {
    for (const item of row) {
      if (typeof item === 'object' && item !== null) {
        const p = item as KleProps;
        if (p.r !== undefined) cur.r = p.r;
        if (p.rx !== undefined) {
          cur.rx = p.rx;
          cur.x = cur.rx;
          cur.y = cur.ry;
        }
        if (p.ry !== undefined) {
          cur.ry = p.ry;
          cur.x = cur.rx;
          cur.y = cur.ry;
        }
        cur.x += p.x ?? 0;
        cur.y += p.y ?? 0;
        if (p.w !== undefined) cur.w = p.w;
        if (p.h !== undefined) cur.h = p.h;
        if (p.d) cur.d = true;
        continue;
      }
      const labels = String(item).split('\n');
      const visible = !cur.d && optionMatches(labels[3], choices);
      if (visible) {
        let [cx, cy] = [cur.x + cur.w / 2, cur.y + cur.h / 2];
        if (cur.r) [cx, cy] = rotate(cx, cy, cur.rx, cur.ry, cur.r);
        const [a, b] = labels[0].split(',').map(Number);
        if (labels[9] === 'e') {
          const pts = encoderPoints.get(a) ?? [];
          pts.push([cx, cy]);
          encoderPoints.set(a, pts);
        } else {
          keys.push({ id: `${a},${b}`, cx, cy, w: cur.w, h: cur.h, rotation: cur.r });
        }
      }
      cur.x += cur.w;
      cur.w = 1;
      cur.h = 1;
      cur.d = false;
    }
    cur.y += 1;
    cur.x = cur.rx;
  }

  const encoders: Encoder[] = [...encoderPoints.entries()].map(([index, pts]) => ({
    index,
    cx: pts.reduce((s, p) => s + p[0], 0) / pts.length,
    cy: pts.reduce((s, p) => s + p[1], 0) / pts.length,
  }));
  return { keys, encoders };
}

function optionMatches(label: string | undefined, choices: number[]): boolean {
  if (!label) return true;
  const [group, choice] = label.split(',').map(Number);
  return choices[group] === choice;
}
