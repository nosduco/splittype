import { useState } from 'react';
import { FATIGUE_MESSAGE } from '../stats/fatigue';

/** Shown while `fatigued` is true; dismissing hides it until `trigger` moves on. */
export function useFatigueNotice(fatigued: boolean, trigger: number): { show: boolean; dismiss(): void } {
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  return { show: fatigued && dismissedAt !== trigger, dismiss: () => setDismissedAt(trigger) };
}

/** The break warning, one line, for the message line above the words. */
export function FatigueBanner({ onDismiss }: { onDismiss(): void }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-4 rounded border border-amber-900 bg-amber-950/40 px-4 py-1.5 text-sm text-amber-200 motion-safe:animate-fade-in">
      <span className="truncate" title={FATIGUE_MESSAGE}>
        {FATIGUE_MESSAGE}
      </span>
      <button
        type="button"
        className="ml-auto shrink-0 text-xs text-amber-400 hover:text-amber-200"
        onClick={(e) => {
          e.currentTarget.blur();
          onDismiss();
        }}
      >
        Dismiss
      </button>
    </div>
  );
}
