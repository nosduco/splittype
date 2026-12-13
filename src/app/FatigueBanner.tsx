import { useState } from 'react';
import { FATIGUE_MESSAGE } from '../stats/fatigue';

/** Shows when `fatigued` is true; dismissing hides it until `trigger` moves on. */
export function FatigueBanner({ fatigued, trigger }: { fatigued: boolean; trigger: number }) {
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  if (!fatigued || dismissedAt === trigger) return null;
  return (
    <div className="flex items-center gap-4 rounded border border-amber-900 bg-amber-950/40 px-4 py-2 text-sm text-amber-200">
      <span>{FATIGUE_MESSAGE}</span>
      <button
        type="button"
        className="ml-auto text-xs text-amber-400 hover:text-amber-200"
        onClick={(e) => {
          setDismissedAt(trigger);
          e.currentTarget.blur();
        }}
      >
        Dismiss
      </button>
    </div>
  );
}
