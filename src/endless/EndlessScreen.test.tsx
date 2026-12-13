import 'fake-indexeddb/auto';
import { act, render, screen, waitFor } from '@testing-library/react';
import { expect, test } from 'vitest';
import { KeymapContext } from '../app/KeymapContext';
import { openRepo, type Repo } from '../db/repo';
import { DEFAULT_SETTINGS } from '../settings/settings';
import { keymapValue, testBoard } from '../test/board';
import { codeForChar } from '../test/strokes';
import { EndlessScreen } from './EndlessScreen';

const board = testBoard();
const settings = { ...DEFAULT_SETTINGS, chunkWords: 5 };
const theSource = () => ({ next: (n: number) => Array(n).fill('the') });
let dbn = 0;

function setup(repo: Repo, s = settings) {
  return render(
    <KeymapContext.Provider value={keymapValue(board)}>
      <EndlessScreen repo={repo} settings={s} sourceFactory={theSource} />
    </KeymapContext.Provider>,
  );
}

function press(text: string) {
  for (const c of text) {
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: c, code: codeForChar(c), cancelable: true }));
    });
  }
}

test('closes a chunk after N words and lists it', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  setup(repo);
  press('the the the the the ');
  await waitFor(() => expect(screen.getAllByTestId('chunk-row')).toHaveLength(1));
});

test('leaving mid-chunk saves a partial chunk', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  const { unmount } = setup(repo);
  press('the the ');
  unmount();
  await waitFor(async () => {
    const chunks = await repo.listChunks();
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ partial: true, words: 2 });
  });
});

test('a code the board cannot produce is ignored, not an error', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  setup(repo);
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'é', code: 'F13', cancelable: true }));
  });
  await repo.strokeWriter.flush();
  expect(await repo.listStrokes()).toHaveLength(0);
  expect(document.querySelector('[data-state="cursor"]')?.textContent).toBe('t');
});

test('fatigue warning is off by default', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  setup(repo);
  press('the the the the the ');
  press('the the the the the ');
  for (let i = 0; i < 10; i++) press('thw ');
  await waitFor(() => expect(screen.getAllByTestId('chunk-row')).toHaveLength(4));
  expect(screen.queryByText(/Errors are climbing/)).toBeNull();
});

test('climbing errors show a dismissible fatigue banner when turned on', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  setup(repo, { ...settings, fatigueWarning: true });
  press('the the the the the ');
  press('the the the the the ');
  // two sloppy chunks: one wrong letter in every word
  for (let i = 0; i < 10; i++) press('thw ');
  await waitFor(() => expect(screen.getByText(/Errors are climbing/)).toBeTruthy());
  act(() => screen.getByRole('button', { name: /dismiss/i }).click());
  expect(screen.queryByText(/Errors are climbing/)).toBeNull();
});

// Final review item 3: the log keeps the labels the word ends with, not the provisional ones.
test('the stroke log stores final labels: transposition and skipped', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  setup(repo);
  press('teh te ');
  await repo.strokeWriter.flush();
  const rows = (await repo.listStrokes()).filter((r) => r.kind === 'char' && r.expected !== ' ');
  expect(rows.map((r) => r.label)).toEqual([null, 'transposition', 'transposition', null, 'skipped']);
});

test('strokes of an unfinished word are logged when leaving', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  const { unmount } = setup(repo);
  press('the th');
  unmount();
  await waitFor(async () => expect((await repo.listStrokes()).length).toBe(6));
});
