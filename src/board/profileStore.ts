import type { CachedKeymap } from '../app/KeymapContext';
import type { Repo } from '../db/repo';
import type { KeymapData } from './keymap';
import type { VialDefinition } from './kle';
import { lotusProfile, type BoardProfile } from './profile';

export const PROFILE_KEY = 'boardProfile';

/**
 * The saved board. Someone who used the app before profiles existed (a cached keymap, or any
 * practice history) gets the Lotus profile it was built for, with no setup screen. Otherwise null:
 * a new user sets up their board first.
 */
export async function loadProfile(repo: Repo, snapshot: KeymapData, def: VialDefinition): Promise<BoardProfile | null> {
  const stored = await repo.getKv<BoardProfile>(PROFILE_KEY);
  if (stored) return stored;
  const cached = await repo.getKv<CachedKeymap>('keymap');
  if (!cached && !(await repo.hasHistory())) return null;
  const profile = lotusProfile(cached?.data ?? snapshot, def);
  await saveProfile(repo, profile);
  return profile;
}

export function saveProfile(repo: Repo, p: BoardProfile): Promise<void> {
  return repo.setKv(PROFILE_KEY, p);
}
