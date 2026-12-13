export const FATIGUE_MESSAGE = 'Errors are climbing. Stopping now keeps tired reps out of your hands.';

/** Recent error rate clearly above the best earlier in the session. */
export function fatigued(errorRates: number[], k: number): boolean {
  if (errorRates.length < k + 1) return false;
  const best = Math.min(...errorRates.slice(0, -k));
  const recentRates = errorRates.slice(-k);
  const recent = recentRates.reduce((a, b) => a + b, 0) / recentRates.length;
  return recent >= 1.5 * best && recent >= best + 0.02;
}
