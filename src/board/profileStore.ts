import type { Repo } from '../db/repo';
import type { BoardProfile } from './profile';

export const PROFILE_KEY = 'boardProfile';

/** The saved board, or null when none is saved yet: setup comes first. */
export async function loadProfile(repo: Repo): Promise<BoardProfile | null> {
  return (await repo.getKv<BoardProfile>(PROFILE_KEY)) ?? null;
}

export function saveProfile(repo: Repo, p: BoardProfile): Promise<void> {
  return repo.setKv(PROFILE_KEY, p);
}
