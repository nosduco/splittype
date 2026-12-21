import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { KeymapContext } from '../app/KeymapContext';
import { openRepo, type Repo, type TestRow } from '../db/repo';
import { unlockGroups } from '../lessons/curriculum';
import { DEFAULT_SETTINGS, type Settings } from '../settings/settings';
import { keymapValue, testBoard } from '../test/board';
import { codeForChar } from '../test/strokes';
import { EndlessScreen } from './EndlessScreen';
import { BEST_LINE } from './TimedRun';
import type { SourceFactory } from './strokeRow';

const board = testBoard();
const settings = { ...DEFAULT_SETTINGS, chunkWords: 5 };
const theSource = () => ({ next: (n: number) => Array(n).fill('the') });
let dbn = 0;

function setup(repo: Repo, s: Settings = settings, onSettings?: (s: Settings) => void) {
  return render(
    <KeymapContext.Provider value={keymapValue(board)}>
      <EndlessScreen repo={repo} settings={s} sourceFactory={theSource} onSettings={onSettings} />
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
  await waitFor(() => expect(document.querySelector('[data-slot="message"]')?.textContent).toMatch(/Errors are climbing/));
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

const modeButton = (name: string) => screen.getByRole('button', { name });

test('endless is the default and keeps its chunk panel', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  setup(repo);
  expect(modeButton('endless').getAttribute('aria-pressed')).toBe('true');
  expect(modeButton('time 30').getAttribute('aria-pressed')).toBe('false');
  expect(screen.getByText('This chunk')).toBeTruthy();
});

test('choosing time 30 starts a test and remembers the mode', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  const onSettings = vi.fn();
  setup(repo, settings, onSettings);
  fireEvent.click(modeButton('time 30'));
  expect(screen.getByTestId('test-progress').textContent).toBe('30');
  expect(modeButton('time 30').getAttribute('aria-pressed')).toBe('true');
  expect(screen.queryByText('This chunk')).toBeNull();
  expect(onSettings).toHaveBeenCalledWith(expect.objectContaining({ practiceMode: { kind: 'time', n: 30 } }));
  await waitFor(async () => expect((await repo.loadSettings()).practiceMode).toEqual({ kind: 'time', n: 30 }));
});

const testRow = (netWpm: number, accuracy: number, endedAt: number): TestRow => ({
  mode: 'time', n: 30, netWpm, rawWpm: netWpm, accuracy, labels: {}, sameHandShift: 0, drift: 0, worstKeys: [], worstFinger: null,
  durationMs: 30000, activeMs: 30000, endedAt, sessionId: 's',
});

test('the panel lists bests and recent tests', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  await repo.addTest(testRow(50, 0.97, 1));
  await repo.addTest(testRow(70, 0.8, 2));
  setup(repo, { ...settings, practiceMode: { kind: 'time', n: 30 } });
  await waitFor(() => expect(screen.getAllByTestId('recent-row')).toHaveLength(2));
  const bests = screen.getAllByTestId('best-row');
  expect(bests).toHaveLength(1);
  expect(bests[0].textContent).toContain('time 30');
  expect(bests[0].textContent).toContain('50 wpm');
});

test('the panel says how to set a best when there is none', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  setup(repo, { ...settings, practiceMode: { kind: 'words', n: 25 } });
  expect(screen.getByText('No bests yet. A test at 95% accuracy or better sets one.')).toBeTruthy();
});

test('the first test after opening the tab compares with the stored best', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  await repo.addTest({ ...testRow(9999, 0.99, 1), mode: 'words', n: 25 });
  setup(repo, { ...settings, practiceMode: { kind: 'words', n: 25 } });
  await waitFor(() => expect(screen.getAllByTestId('best-row')).toHaveLength(1));
  press('the '.repeat(24) + 'the');
  expect(screen.getByText(BEST_LINE('words 25', 9999, 95))).toBeTruthy();
});

const slot = (area: string) => document.querySelector(`[data-slot="${area}"]`);

test('the mode row stays put when the mode changes', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  setup(repo);
  const row = modeButton('endless').closest('[data-slot="top"]');
  expect(row).toBeTruthy();
  fireEvent.click(modeButton('time 15'));
  fireEvent.click(modeButton('endless'));
  expect(modeButton('endless').closest('[data-slot="top"]')).toBe(row);
});

test('the countdown sits in the message line', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  setup(repo);
  fireEvent.click(modeButton('time 30'));
  expect(slot('message')?.querySelector('[data-testid="test-progress"]')).toBeTruthy();
});

test('the words and board sit in the main slot in every mode', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  setup(repo);
  for (const name of ['endless', 'time 15', 'words 25']) {
    fireEvent.click(modeButton(name));
    expect(slot('main')?.querySelector('[data-state="cursor"]')).toBeTruthy();
    expect(slot('main')?.querySelector('svg[aria-label="keyboard"]')).toBeTruthy();
  }
});

test('the chunk panel and the test panel sit in the side panel', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  setup(repo);
  expect(slot('panel')?.textContent).toContain('This chunk');
  fireEvent.click(modeButton('time 15'));
  expect(slot('panel')?.textContent).toContain('No bests yet.');
});

test('the content toggles save the option', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  const onSettings = vi.fn();
  setup(repo, settings, onSettings);
  fireEvent.click(modeButton('punctuation'));
  expect(modeButton('punctuation').getAttribute('aria-pressed')).toBe('true');
  expect(onSettings).toHaveBeenCalledWith(expect.objectContaining({ endless: expect.objectContaining({ punctuation: true }) }));
  await waitFor(async () => expect((await repo.loadSettings()).endless.punctuation).toBe(true));
});

test('the toggles sit in the top line after the modes', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  setup(repo);
  const top = slot('top')!;
  expect(top.contains(modeButton('endless'))).toBe(true);
  expect(top.contains(modeButton('caps'))).toBe(true);
  expect(modeButton('endless').compareDocumentPosition(modeButton('caps')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('a toggle restarts a running test', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  try {
    setup(repo);
    fireEvent.click(modeButton('time 30'));
    press('the ');
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByTestId('test-progress').textContent).not.toBe('30');
    fireEvent.click(modeButton('numbers'));
    expect(screen.getByTestId('test-progress').textContent).toBe('30');
  } finally {
    vi.useRealTimers();
  }
  expect(await repo.listTests()).toEqual([]);
  // the dropped run's keystrokes are kept
  await repo.strokeWriter.flush();
  expect((await repo.listStrokes()).length).toBeGreaterThanOrEqual(4);
});

test('endless rebuilds its text with the new options', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  const factory = vi.fn<SourceFactory>(theSource);
  render(
    <KeymapContext.Provider value={keymapValue(board)}>
      <EndlessScreen repo={repo} settings={settings} sourceFactory={factory} />
    </KeymapContext.Provider>,
  );
  fireEvent.click(modeButton('code'));
  expect(factory.mock.lastCall?.[0]).toEqual(expect.objectContaining({ code: true }));
});

test('bests are kept apart by content', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  await repo.addTest(testRow(50, 0.97, 1));
  await repo.addTest({ ...testRow(70, 0.97, 2), content: { capitals: false, punctuation: true, numbers: false, code: false } });
  setup(repo, { ...settings, practiceMode: { kind: 'time', n: 30 } });
  await waitFor(() => expect(screen.getAllByTestId('best-row')).toHaveLength(2));
  const labels = screen.getAllByTestId('best-row').map((r) => r.textContent);
  expect(labels.some((t) => t?.includes('time 30 + punctuation') && t.includes('70 wpm'))).toBe(true);
  expect(labels.some((t) => !t?.includes('+') && t?.includes('50 wpm'))).toBe(true);
});

test('once the home row is learned, Space lights only after a pause', async () => {
  const repo = await openRepo(`endless-${dbn++}`);
  await repo.setKv('everGraduated', unlockGroups(board)[0]);
  setup(repo, { ...settings, hintDelayMs: 300 });
  const lit = () => [...document.querySelectorAll('[data-highlight]')].map((g) => g.textContent);
  await waitFor(() => expect(lit()).toEqual(['T']));
  await act(() => new Promise((r) => setTimeout(r, 0)));
  press('the');
  expect(lit()).toEqual([]);
  await waitFor(() => expect(lit()).toEqual(['Space']));
});
