import 'fake-indexeddb/auto';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { KeymapContext } from '../app/KeymapContext';
import { createSessionClock } from '../app/session';
import { openRepo, type Repo, type TestRow } from '../db/repo';
import { DEFAULT_SETTINGS, type TestMode } from '../settings/settings';
import { keymapValue, testBoard } from '../test/board';
import { codeForChar } from '../test/strokes';
import { BEST_LINE, NEW_BEST, NEXT_HINT, TimedRun } from './TimedRun';

const board = testBoard();
const theSource = () => ({ next: (n: number) => Array(n).fill('the') });
let dbn = 0;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

function renderRun(repo: Repo, mode: TestMode, opts: { best?: TestRow | null; onRestart?: () => void; onSaved?: (r: TestRow) => void } = {}) {
  return render(
    <KeymapContext.Provider value={keymapValue(board)}>
      <TimedRun
        repo={repo}
        settings={DEFAULT_SETTINGS}
        mode={mode}
        sourceFactory={theSource}
        session={createSessionClock()}
        best={opts.best ?? null}
        onRestart={opts.onRestart ?? (() => {})}
        onSaved={opts.onSaved ?? (() => {})}
      />
    </KeymapContext.Provider>,
  );
}

function type(text: string) {
  for (const c of text) {
    act(() => {
      vi.advanceTimersByTime(200);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: c, code: codeForChar(c), cancelable: true }));
    });
  }
}

function tab() {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', cancelable: true }));
  });
}

const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

const progress = () => screen.getByTestId('test-progress').textContent;

test('a time test ends when the time is up and saves one result', async () => {
  const repo = await openRepo(`timed-${dbn++}`);
  const onSaved = vi.fn();
  renderRun(repo, { kind: 'time', n: 15 }, { onSaved });
  expect(progress()).toBe('15');
  type('the the ');
  advance(15000);
  expect(screen.getByTestId('test-result')).toBeTruthy();
  expect(screen.getByText(NEXT_HINT)).toBeTruthy();
  expect(onSaved).toHaveBeenCalledTimes(1);
  await vi.waitFor(async () => expect(await repo.listTests()).toHaveLength(1));
  expect((await repo.listTests())[0]).toMatchObject({ mode: 'time', n: 15, durationMs: 15000 });
});

test('the result takes the same space as the words, so the board stays put', async () => {
  const repo = await openRepo(`timed-${dbn++}`);
  renderRun(repo, { kind: 'time', n: 15 });
  type('the the ');
  advance(15000);
  const result = screen.getByTestId('test-result');
  expect(result.closest('[data-words-space]')).toBeTruthy();
  // the best sits on the message line, where the countdown was
  expect(document.querySelector('[data-slot=message]')?.textContent).toContain(NEW_BEST('time 15'));
});

test('the seconds count down from the first key', async () => {
  const repo = await openRepo(`timed-${dbn++}`);
  renderRun(repo, { kind: 'time', n: 15 });
  type('t');
  advance(4100);
  expect(progress()).toBe('11');
});

test('a words test ends on the last word typed correctly', async () => {
  const repo = await openRepo(`timed-${dbn++}`);
  renderRun(repo, { kind: 'words', n: 25 });
  expect(progress()).toBe('0 / 25');
  type('the '.repeat(24) + 'the');
  expect(screen.getByTestId('test-result')).toBeTruthy();
  await vi.waitFor(async () => expect(await repo.listTests()).toHaveLength(1));
  expect((await repo.listTests())[0]).toMatchObject({ mode: 'words', n: 25 });
});

test('keys after the end are ignored', async () => {
  const repo = await openRepo(`timed-${dbn++}`);
  renderRun(repo, { kind: 'time', n: 15 });
  type('the ');
  advance(15000);
  await repo.strokeWriter.flush();
  const before = (await repo.listStrokes()).length;
  type('the');
  await repo.strokeWriter.flush();
  expect((await repo.listStrokes()).length).toBe(before);
});

test('Tab restarts at any time', async () => {
  const repo = await openRepo(`timed-${dbn++}`);
  const onRestart = vi.fn();
  renderRun(repo, { kind: 'time', n: 15 }, { onRestart });
  tab();
  type('t');
  tab();
  advance(15000);
  tab();
  expect(onRestart).toHaveBeenCalledTimes(3);
});

test('leaving mid-test saves no result and the timer does not fire', async () => {
  const repo = await openRepo(`timed-${dbn++}`);
  const onSaved = vi.fn();
  const { unmount } = renderRun(repo, { kind: 'time', n: 15 }, { onSaved });
  type('the ');
  unmount();
  advance(20000);
  expect(onSaved).not.toHaveBeenCalled();
  await repo.strokeWriter.flush();
  expect(await repo.listTests()).toHaveLength(0);
  expect(await repo.listStrokes()).toHaveLength(4);
  await vi.waitFor(async () => expect((await repo.listDays())[0]?.activeMs).toBeGreaterThan(0));
});

test('Shift+Tab leaves the test for the tabs instead of restarting it', async () => {
  const repo = await openRepo(`timed-${dbn++}`);
  const onRestart = vi.fn();
  renderRun(repo, { kind: 'time', n: 15 }, { onRestart });
  const e = new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', shiftKey: true, cancelable: true });
  act(() => {
    window.dispatchEvent(e);
  });
  expect(onRestart).not.toHaveBeenCalled();
  expect(e.defaultPrevented).toBe(false);
});

test('Tab before the first key saves nothing', async () => {
  const repo = await openRepo(`timed-${dbn++}`);
  const { unmount } = renderRun(repo, { kind: 'time', n: 15 });
  tab();
  unmount();
  await repo.strokeWriter.flush();
  expect(await repo.listTests()).toHaveLength(0);
  expect(await repo.listDays()).toHaveLength(0);
  expect(await repo.listStrokes()).toHaveLength(0);
});

test('the card names a new best, or the best to beat', async () => {
  const repo = await openRepo(`timed-${dbn++}`);
  const first = renderRun(repo, { kind: 'time', n: 15 });
  type('the the ');
  advance(15000);
  expect(screen.getByText(NEW_BEST('time 15'))).toBeTruthy();
  first.unmount();
  const best = { ...(await repo.listTests())[0], netWpm: 999, accuracy: 0.99 };
  renderRun(repo, { kind: 'time', n: 15 }, { best });
  type('the ');
  advance(15000);
  expect(screen.getByText(BEST_LINE('time 15', 999, 95))).toBeTruthy();
});

test('keys after the end do not reach the page', async () => {
  const repo = await openRepo(`timed-${dbn++}`);
  renderRun(repo, { kind: 'time', n: 15 });
  type('the ');
  advance(15000);
  const space = new KeyboardEvent('keydown', { key: ' ', code: 'Space', cancelable: true });
  act(() => {
    window.dispatchEvent(space);
  });
  expect(space.defaultPrevented).toBe(true);
});
