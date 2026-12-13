export const SESSION_GAP_MS = 30 * 60000;

export interface SessionClock {
  /** The session a stroke at time t belongs to. Starts a new one after a long gap. */
  at(t: number): string;
  current(): string;
  onChange(fn: (id: string) => void): () => void;
}

export function createSessionClock(newId: () => string = () => crypto.randomUUID(), gapMs = SESSION_GAP_MS): SessionClock {
  let id = newId();
  let last: number | null = null;
  const listeners = new Set<(id: string) => void>();
  return {
    at(t) {
      if (last !== null && t - last > gapMs) {
        id = newId();
        for (const fn of listeners) fn(id);
      }
      last = t;
      return id;
    },
    current: () => id,
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
