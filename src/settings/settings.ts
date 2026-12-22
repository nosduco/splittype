import type { EndlessOptions } from '../content/endlessgen';

/** A bounded run in the Endless tab: a number of seconds or of words. */
export interface TestMode {
  kind: 'time' | 'words';
  n: number;
}

export interface Settings {
  targetWpm: number;
  targetAccuracy: number;
  chunkWords: number;
  idleMs: number;
  hintDelayMs: number;
  dailyTargetMin: number;
  boardVisible: boolean;
  /** Suggest stopping when errors climb above the session's best. Off unless turned on. */
  fatigueWarning: boolean;
  /** Lessons: a mistake sends the cursor back to the start of the word. */
  restartWordOnError: boolean;
  /** Lessons: every key opens once the home row is learned, for someone who already touch types. */
  openAllKeys: boolean;
  heatmap: 'off' | 'errors' | 'speed';
  endless: EndlessOptions;
  /** The Endless tab's mode: null is plain endless, else a time or words test. */
  practiceMode: TestMode | null;
}

export const DEFAULT_SETTINGS: Settings = {
  targetWpm: 35,
  targetAccuracy: 0.95,
  chunkWords: 100,
  idleMs: 5000,
  hintDelayMs: 1500,
  dailyTargetMin: 20,
  boardVisible: true,
  fatigueWarning: false,
  restartWordOnError: true,
  openAllKeys: false,
  heatmap: 'off',
  endless: { capitals: false, punctuation: false, numbers: false, code: false },
  practiceMode: null,
};

export function mergeSettings(stored: Partial<Settings> | undefined): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    endless: { ...DEFAULT_SETTINGS.endless, ...stored?.endless },
  };
}
