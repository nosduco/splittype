import type { Finger } from './geometry';
import { keycodeLabel } from './keycodes';
import { charOfKey, charOfKeycode, shiftKeys, type Board, type BoardKey, type Route } from './keymap';
import { statKey, type KeyStatus } from '../stats/keystats';

const U = 54;
const PAD = 8;
/** A key no lesson has reached yet, so it does not look like one being taught. */
const LOCKED_OPACITY = 0.35;

export const FINGER_COLOR: Record<Finger, string> = {
  pinky: '#a78bfa',
  ring: '#38bdf8',
  middle: '#34d399',
  index: '#fbbf24',
  thumb: '#94a3b8',
};

function legendOf(key: BoardKey, layer = 0): string {
  const code = key.layers[layer];
  const ch = charOfKeycode(code);
  if (ch === ' ') return 'Space';
  if (ch) return ch.toUpperCase();
  return keycodeLabel(code);
}

/** Whether a key does something of its own on this layer. */
const actsOn = (key: BoardKey, layer: number) => layer > 0 && !['none', 'trans'].includes(key.layers[layer]?.kind ?? 'none');

function highlighted(board: Board, next: Route | null, statuses: Map<string, KeyStatus>, hesitating: boolean): Set<string> {
  const out = new Set<string>();
  if (!next) return out;
  // a symbol with no progress of its own goes by the character its key types without Shift
  const base = next.layer === 0 ? charOfKey(next.key) : null;
  const status = (next.ch === null ? undefined : statuses.get(statKey(next.ch))) ?? (base === null ? undefined : statuses.get(base));
  if (status === 'graduated' && !hesitating) return out;
  out.add(next.key.id);
  if (next.layerKey) out.add(next.layerKey.id);
  if (next.shift !== 'none') {
    for (const k of shiftKeys(board)) if (next.shift === 'any' || k.hand === next.shift) out.add(k.id);
  }
  return out;
}

export const LETTERS_HIDDEN = "Your computer's keyboard layout is not US English, so the board shows no letters. See Settings.";

export function BoardView({
  board,
  next,
  statuses,
  hesitating,
  visible,
  heatmap,
  onKeyClick,
  alsoLit,
}: {
  board: Board;
  next: Route | null;
  statuses: Map<string, KeyStatus>;
  hesitating: boolean;
  visible: boolean;
  heatmap: Map<string, number> | null;
  /** Setup: clicking a key edits it. */
  onKeyClick?: (id: string) => void;
  /** Setup: keys to light besides the next key, such as the keys a question is about. */
  alsoLit?: ReadonlySet<string>;
}) {
  if (!visible) return null;
  // With a non-US OS layout the app cannot tell which key types what: no hints, no legends.
  const lit = board.layoutTrusted ? highlighted(board, next, statuses, hesitating) : new Set<string>();
  if (board.layoutTrusted) for (const id of alsoLit ?? []) lit.add(id);
  // while the next character is on a layer, the board shows what holding the layer key does
  const layer = next && lit.has(next.key.id) ? next.layer : 0;
  const maxX = Math.max(...board.keys.map((k) => k.phys.cx + k.phys.w / 2)) + 0.3;
  const maxY = Math.max(...board.keys.map((k) => k.phys.cy + k.phys.h / 2)) + 0.4;
  const svg = (
    <svg
      viewBox={`${-PAD} ${-PAD} ${maxX * U + 2 * PAD} ${maxY * U + 2 * PAD}`}
      // on a window too short for the whole board it shrinks, against the left edge, so the thumb keys stay in view
      className="max-h-[max(14rem,calc(100svh-24rem))] w-full max-w-4xl select-none"
      preserveAspectRatio="xMinYMin meet"
      role="img"
      aria-label="keyboard"
    >
      {board.encoders.map((e) => (
        <circle key={e.index} cx={e.cx * U} cy={e.cy * U} r={U * 0.42} fill="none" stroke="#3f3f46" strokeWidth={2} />
      ))}
      {board.keys.map((key) => {
        const ch = charOfKey(key);
        const isLit = lit.has(key.id);
        const status = ch === null || ch === ' ' ? undefined : statuses.get(ch);
        // a learned key is blank until it lights up; the help is for finding the key, so it names it
        const onLayer = actsOn(key, layer);
        const hideLegend = !board.layoutTrusted || (!onLayer && ((ch !== null && board.off.has(ch)) || (status === 'graduated' && !isLit)));
        const typed = isLit && next?.key.id === key.id && next.ch !== ' ' ? next.ch : null;
        const legend = typed?.toUpperCase() ?? legendOf(key, onLayer ? layer : 0);
        const color = FINGER_COLOR[key.finger];
        const heat = heatmap?.get(key.id);
        const w = key.phys.w * U - 6;
        const h = key.phys.h * U - 6;
        return (
          <g
            key={key.id}
            data-key-id={key.id}
            data-highlight={isLit ? 'true' : undefined}
            data-legend-hidden={hideLegend ? 'true' : undefined}
            data-finger={key.finger}
            opacity={status === 'locked' && !isLit ? LOCKED_OPACITY : undefined}
            onClick={onKeyClick ? () => onKeyClick(key.id) : undefined}
            style={onKeyClick ? { cursor: 'pointer' } : undefined}
            transform={`translate(${key.phys.cx * U} ${key.phys.cy * U}) rotate(${key.phys.rotation})`}
          >
            <rect
              x={-w / 2}
              y={-h / 2}
              width={w}
              height={h}
              rx={7}
              fill={heat !== undefined ? `rgba(244, 63, 94, ${0.08 + heat * 0.8})` : color}
              fillOpacity={heat !== undefined ? 1 : isLit ? 0.55 : 0.12}
              stroke={isLit ? '#fafafa' : color}
              strokeOpacity={isLit ? 1 : 0.45}
              strokeWidth={isLit ? 2.5 : 1.25}
            />
            {!hideLegend && (
              <text
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={legend.length > 2 ? 11 : 16}
                fill={isLit ? '#fafafa' : '#d4d4d8'}
                fontFamily="ui-monospace, monospace"
                transform={`rotate(${-key.phys.rotation})`}
              >
                {legend}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
  if (board.layoutTrusted) return svg;
  // under the board, where nothing else sits on any screen, so the board does not move
  return (
    <div>
      {svg}
      <p className="mt-2 text-xs text-amber-300">{LETTERS_HIDDEN}</p>
    </div>
  );
}
