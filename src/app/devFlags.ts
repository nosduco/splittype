/** The database `?fresh` uses, so a fresh start never touches the normal one. */
export const FRESH_DB = 'splittype-fresh';

/**
 * Dev-only switches from the URL. `fresh`: start with empty app data on every load.
 * `via`: treat any connected board as VIA, to test that path on a Vial board.
 */
export function devFlags(search: string, dev: boolean): { fresh: boolean; via: boolean } {
  if (!dev) return { fresh: false, via: false };
  const params = new URLSearchParams(search);
  return { fresh: params.has('fresh'), via: params.has('via') };
}
