import type { EndlessOptions } from '../content/endlessgen';

export interface Settings {
  targetWpm: number;
  targetAccuracy: number;
  chunkWords: number;
  idleMs: number;
  hintDelayMs: number;
  dailyTargetMin: number;
  boardVisible: boolean;
  heatmap: 'off' | 'errors' | 'speed';
  endless: EndlessOptions;
}

export const DEFAULT_SETTINGS: Settings = {
  targetWpm: 35,
  targetAccuracy: 0.95,
  chunkWords: 100,
  idleMs: 5000,
  hintDelayMs: 1500,
  dailyTargetMin: 20,
  boardVisible: true,
  heatmap: 'off',
  endless: { capitals: false, punctuation: false, numbers: false, code: false },
};

export function mergeSettings(stored: Partial<Settings> | undefined): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    endless: { ...DEFAULT_SETTINGS.endless, ...stored?.endless },
  };
}
