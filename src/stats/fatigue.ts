export const FATIGUE_MESSAGE = 'Errors are climbing. Stopping now keeps tired reps out of your hands.';

/**
 * Recent error rate clearly above the best earlier in the session, and above `allowance`
 * (the error rate the accuracy target allows), so a perfect earlier sample cannot trigger it alone.
 */
export function fatigued(errorRates: number[], k: number, allowance = 0): boolean {
  if (errorRates.length < k + 1) return false;
  const best = Math.min(...errorRates.slice(0, -k));
  const recentRates = errorRates.slice(-k);
  const recent = recentRates.reduce((a, b) => a + b, 0) / recentRates.length;
  return recent > allowance && recent >= 1.5 * best && recent >= best + 0.02;
}

/** Error rates of the session's full chunks, oldest first. Partial chunks are too short to compare. */
export function sessionErrorRates(
  chunksNewestFirst: { sessionId: string; accuracy: number; partial: boolean }[],
  sessionId: string,
): number[] {
  return chunksNewestFirst
    .filter((c) => c.sessionId === sessionId && !c.partial)
    .map((c) => 1 - c.accuracy)
    .reverse();
}
