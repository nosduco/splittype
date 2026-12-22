import { FINGER_COLOR } from './BoardView';
import type { Finger } from './geometry';

export const FINGER_NAMES: [Finger, string][] = [
  ['pinky', 'Pinky'],
  ['ring', 'Ring'],
  ['middle', 'Middle'],
  ['index', 'Index'],
  ['thumb', 'Thumb'],
];

export const FingerDot = ({ finger }: { finger: Finger }) => <span className="h-2 w-2 rounded-sm" style={{ background: FINGER_COLOR[finger] }} />;

/** Which color on the board is which finger. */
export function FingerKey() {
  return (
    <div aria-label="fingers" className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-400">
      {FINGER_NAMES.map(([finger, name]) => (
        <span key={finger} className="flex items-center gap-1.5">
          <FingerDot finger={finger} />
          {name}
        </span>
      ))}
    </div>
  );
}
