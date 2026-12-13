export interface KeySample {
  t: number;
  correct: boolean;
  latencyMs: number | null;
}

export interface KeyStat {
  char: string;
  samples: KeySample[];
}

export type KeyStatus = 'locked' | 'learning' | 'graduated';
