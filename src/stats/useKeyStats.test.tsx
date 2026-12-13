import 'fake-indexeddb/auto';
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, test } from 'vitest';
import { openRepo } from '../db/repo';
import { DEFAULT_SETTINGS } from '../settings/settings';
import { testBoard } from '../test/board';
import { ch } from '../test/strokes';
import { createEngine, type StrokeResult } from '../typing/engine';
import { useKeyStats } from './useKeyStats';

const board = testBoard();

test('a key that graduates is remembered and saved, from either mode', async () => {
  const repo = await openRepo('keystats-hook-0');
  const { result } = renderHook(() => useKeyStats(repo, DEFAULT_SETTINGS));
  await waitFor(() => expect(result.current.loaded).toBe(true));
  const e = createEngine(board, 'stop', Array(25).fill('a'), { strictShift: false, idleMs: 5000 });
  let t = 1000;
  const rs: StrokeResult[] = [];
  for (let i = 0; i < 25; i++) {
    rs.push(e.apply(ch('a', 'none', (t += 150)))!);
    if (i < 24) rs.push(e.apply(ch(' ', 'none', (t += 150)))!);
  }
  act(() => result.current.record(rs, 'stop'));
  expect(result.current.everGraduated.has('a')).toBe(true);
  // saved with the batched flush (every 2 s), not on the keystroke path
  await waitFor(async () => expect((await repo.getKv<string[]>('everGraduated')) ?? []).toContain('a'), { timeout: 3500 });
});

test('the graduated-before set loads from storage', async () => {
  const repo = await openRepo('keystats-hook-1');
  await repo.setKv('everGraduated', ['f', 'j']);
  const { result } = renderHook(() => useKeyStats(repo, DEFAULT_SETTINGS));
  await waitFor(() => expect(result.current.loaded).toBe(true));
  expect([...result.current.everGraduated].sort()).toEqual(['f', 'j']);
});
