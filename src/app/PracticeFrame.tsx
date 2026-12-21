import type { ReactNode } from 'react';

export type FrameArea = 'top' | 'message' | 'main' | 'panel';

/**
 * One frame for every practice screen, so the words and the board sit on the same spot in
 * Lessons, Endless and timed tests: a top line, a message line right above the words, the
 * words and board, and a side panel. The first two rows have fixed heights, so nothing that
 * appears in them pushes the words. Below lg there is no room for the words beside the panel, so
 * the panel goes under the board, or above it with `panelFirst`, for a panel to go through first; on the smallest windows the top line is two lines tall on every tab.
 */
export function PracticeFrame({ children, panelFirst = false }: { children: ReactNode; panelFirst?: boolean }) {
  return (
    <div
      data-frame
      className={`mx-auto grid max-w-[78.5rem] grid-cols-[minmax(0,1fr)_20rem] grid-rows-[2rem_2.5rem_auto] gap-x-10 [grid-template-areas:'top_panel'_'message_panel'_'main_panel'] max-lg:max-w-4xl max-lg:grid-cols-[minmax(0,1fr)] ${panelFirst ? PANEL_FIRST : PANEL_LAST}`}
    >
      {children}
    </div>
  );
}

// below lg only
const PANEL_LAST = "max-lg:grid-rows-[2rem_2.5rem_auto_auto] max-lg:[grid-template-areas:'top'_'message'_'main'_'panel'] max-[41rem]:grid-rows-[4rem_2.5rem_auto_auto]";
const PANEL_FIRST = "max-lg:grid-rows-[2rem_auto_auto] max-lg:[grid-template-areas:'top'_'panel'_'main']";

const SLOT_CLASS: Record<FrameArea, string> = {
  top: 'flex min-w-0 items-center motion-safe:animate-fade-in',
  message: 'flex h-10 min-w-0 items-center overflow-hidden',
  main: '@container min-w-0 space-y-10 pt-4',
  panel: 'min-w-0 motion-safe:animate-fade-in max-lg:mt-10',
};

export function FrameSlot({ area, children }: { area: FrameArea; children?: ReactNode }) {
  return (
    <div data-slot={area} style={{ gridArea: area }} className={SLOT_CLASS[area]}>
      {children}
    </div>
  );
}

/** A message for the message line: fades in, and text too long for one line is cut, whole on hover. */
export function FrameMessage({ text, className = '', children }: { text?: string; className?: string; children?: ReactNode }) {
  return (
    <div title={text} className={`min-w-0 flex-1 truncate motion-safe:animate-fade-in ${className}`}>
      {children ?? text}
    </div>
  );
}
