import { useEffect, useState } from 'react';

/** True once `delayMs` has passed since the last stroke without a new one. */
export function useHesitation(lastStrokeT: number | null, delayMs: number): boolean {
  const [hesitating, setHesitating] = useState(false);
  useEffect(() => {
    setHesitating(false);
    const id = setTimeout(() => setHesitating(true), delayMs);
    return () => clearTimeout(id);
  }, [lastStrokeT, delayMs]);
  return hesitating;
}
