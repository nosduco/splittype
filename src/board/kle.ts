export interface VialDefinition {
  name?: string;
  matrix: { rows: number; cols: number };
  /** Labels are optional in a Vial definition: no labels, no layout options. */
  layouts: { labels?: (string | string[])[]; keymap: unknown[][] };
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

/** Rotates a point about (ox, oy) by `deg` degrees, clockwise on screen (y grows downward). */
export function rotate(x: number, y: number, ox: number, oy: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  const dx = x - ox;
  const dy = y - oy;
  return [ox + dx * Math.cos(a) - dy * Math.sin(a), oy + dx * Math.sin(a) + dy * Math.cos(a)];
}

/** A key or encoder point as drawn, before layout options are applied. */
interface Drawn {
  encoder: boolean;
  a: number;
  b: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
  rotation: number;
  /** [group, choice] for keys that belong to a layout option. */
  option: [number, number] | null;
  /** Top-left of the drawn shape's bounding box, rotation included. */
  left: number;
  top: number;
}

/**
 * Keys in a chosen layout option are drawn somewhere else in the definition (often off to the side).
 * Like Vial and VIA, move them so the option's top-left lines up with option 0's top-left.
 */
export function parseKle(def: VialDefinition, layoutOptions: number): { keys: PhysicalKey[]; encoders: Encoder[] } {
  const choices = decodeLayoutOptions(def.layouts.labels ?? [], layoutOptions);
  const drawn: Drawn[] = [];
  const cur = { x: 0, y: 0, w: 1, h: 1, r: 0, rx: 0, ry: 0, d: false };

  for (const row of def.layouts.keymap) {
    // KLE allows a metadata object (name, author) before the first row
    if (!Array.isArray(row)) continue;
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
      if (!cur.d) {
        const labels = String(item).split('\n');
        let [cx, cy] = [cur.x + cur.w / 2, cur.y + cur.h / 2];
        const corners: [number, number][] = [
          [cur.x, cur.y],
          [cur.x + cur.w, cur.y],
          [cur.x, cur.y + cur.h],
          [cur.x + cur.w, cur.y + cur.h],
        ].map(([x, y]) => (cur.r ? rotate(x, y, cur.rx, cur.ry, cur.r) : [x, y]));
        if (cur.r) [cx, cy] = rotate(cx, cy, cur.rx, cur.ry, cur.r);
        const [a, b] = labels[0].split(',').map(Number);
        const opt = labels[3] ? (labels[3].split(',').map(Number) as [number, number]) : null;
        drawn.push({
          encoder: labels[9] === 'e',
          a,
          b,
          cx,
          cy,
          w: cur.w,
          h: cur.h,
          rotation: cur.r,
          option: opt,
          left: Math.min(...corners.map((c) => c[0])),
          top: Math.min(...corners.map((c) => c[1])),
        });
      }
      cur.x += cur.w;
      cur.w = 1;
      cur.h = 1;
      cur.d = false;
    }
    cur.y += 1;
    cur.x = cur.rx;
  }

  const corner = new Map<string, { left: number; top: number }>();
  for (const d of drawn) {
    if (!d.option) continue;
    const k = d.option.join(',');
    const c = corner.get(k) ?? { left: Infinity, top: Infinity };
    corner.set(k, { left: Math.min(c.left, d.left), top: Math.min(c.top, d.top) });
  }
  const shift = (opt: [number, number] | null): [number, number] => {
    if (!opt || opt[1] === 0) return [0, 0];
    const base = corner.get(`${opt[0]},0`);
    const mine = corner.get(opt.join(','));
    return base && mine ? [base.left - mine.left, base.top - mine.top] : [0, 0];
  };

  const keys: PhysicalKey[] = [];
  const encoderPoints = new Map<number, [number, number][]>();
  for (const d of drawn) {
    if (!optionMatches(d.option, choices)) continue;
    const [dx, dy] = shift(d.option);
    const [cx, cy] = [d.cx + dx, d.cy + dy];
    if (d.encoder) {
      const pts = encoderPoints.get(d.a) ?? [];
      pts.push([cx, cy]);
      encoderPoints.set(d.a, pts);
    } else {
      keys.push({ id: `${d.a},${d.b}`, cx, cy, w: d.w, h: d.h, rotation: d.rotation });
    }
  }

  const encoders: Encoder[] = [...encoderPoints.entries()].map(([index, pts]) => ({
    index,
    cx: pts.reduce((s, p) => s + p[0], 0) / pts.length,
    cy: pts.reduce((s, p) => s + p[1], 0) / pts.length,
  }));
  return { keys, encoders };
}

/** A group the labels do not describe shows its option 0. */
function optionMatches(option: [number, number] | null, choices: number[]): boolean {
  if (!option) return true;
  const [group, choice] = option;
  return (choices[group] ?? 0) === choice;
}
