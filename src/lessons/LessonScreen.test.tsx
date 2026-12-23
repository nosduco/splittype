import 'fake-indexeddb/auto';
import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { KeymapContext } from '../app/KeymapContext';
import { openRepo, type Repo } from '../db/repo';
import { DEFAULT_SETTINGS } from '../settings/settings';
import { cloneKeymap, fixtureDef, keymapValue, testBoard } from '../test/board';
import { buildBoard } from '../board/profile';
import { codeForChar } from '../test/strokes';
import { extraGroups, unlockGroups } from './curriculum';
import { LessonScreen, offText, slowDownText, STUCK_LINES, waitingText } from './LessonScreen';
import { addAttempt, type KeyStat } from '../stats/keystats';

const board = testBoard();
let dbn = 0;

function setup(repo: Repo, settings = DEFAULT_SETTINGS, paused = false, onSettings?: () => void) {
  return render(
    <KeymapContext.Provider value={keymapValue(board)}>
      <LessonScreen repo={repo} settings={settings} seed={3} paused={paused} onSettings={onSettings} />
    </KeymapContext.Provider>,
  );
}

const cursorChar = () => {
  const t = document.querySelector('[data-state="cursor"]')?.textContent ?? null;
  return t === ' ' ? ' ' : t;
};
/** Text on screen, and the render's passive effects (store subscriptions) flushed. */
async function ready() {
  await waitFor(() => expect(cursorChar()).not.toBeNull());
  await act(() => new Promise((r) => setTimeout(r, 0)));
}
function press(c: string) {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: c, code: codeForChar(c), cancelable: true }));
  });
}
async function finishLine(repo: Repo, wrongFirst = 0, slip: { want: string; hit: string; times: number } | null = null) {
  const before = (await repo.listLines()).length;
  let wrong = wrongFirst;
  let typed = 0;
  for (let i = 0; i < 400; i++) {
    const c = cursorChar();
    if (c === null) break;
    if (wrong > 0) {
      press(c === 'j' ? 'f' : 'j');
      wrong--;
    }
    // the letter after the cursor, pressed early, is a rollover and not a mix-up
    const after = document.querySelector('[data-state="cursor"]')?.nextElementSibling?.textContent;
    if (slip && slip.times > 0 && c === slip.want && after !== slip.hit) {
      press(slip.hit);
      slip.times--;
    }
    press(c);
    typed++;
    // a fresh line has no correct characters yet
    if (typed > 1 && document.querySelectorAll('[data-state="correct"]').length === 0) break;
  }
  await waitFor(async () => expect((await repo.listLines()).length).toBe(before + 1));
}

test('a board without the home row letters asks to set it up again instead of making a line', async () => {
  const repo = await openRepo(`lesson-nohome-${dbn++}`);
  // the fixture keymap with a, s and j typed by no key on any layer
  const keymap = cloneKeymap();
  keymap.layers = keymap.layers.map((layer) => layer.map((row) => row.map((code) => ([0x04, 0x16, 0x0d].includes(code) ? 0 : code))));
  const blank = buildBoard(keymap, fixtureDef);
  const onSetUp = vi.fn();
  render(
    <KeymapContext.Provider value={keymapValue(blank)}>
      <LessonScreen repo={repo} settings={DEFAULT_SETTINGS} seed={3} onSetUp={onSetUp} />
    </KeymapContext.Provider>,
  );
  await screen.findByText('Lessons start on the home row, and no key on your board types a, s or j. Set up your board again to fix it.');
  expect(document.body.textContent).not.toContain('undefined');
  expect(document.querySelector('[data-state="cursor"]')).toBeNull();
  screen.getByText('Set up again').click();
  expect(onSetUp).toHaveBeenCalled();
});

test('no loading text flashes while the lesson loads', async () => {
  const repo = await openRepo(`lesson-${dbn++}`);
  const { container } = setup(repo);
  expect(container.textContent).toBe('');
  await ready();
  expect(container.textContent).not.toBe('');
});

test('wrong key does not advance and shows its label', async () => {
  const repo = await openRepo(`lesson-${dbn++}`);
  setup(repo);
  await ready();
  const c = cursorChar()!;
  press(c === 'j' ? 'f' : 'j');
  expect(cursorChar()).toBe(c);
  expect(screen.getByTestId('error-label').textContent).not.toBe('');
});

test('finishing a line saves a LineRow, first of the day is cold', async () => {
  const repo = await openRepo(`lesson-${dbn++}`);
  setup(repo);
  await ready();
  await finishLine(repo);
  await ready();
  await finishLine(repo);
  const lines = await repo.listLines();
  expect(lines.map((l) => l.cold)).toEqual([false, true]);
});

test('low accuracy shows the slow-down cue', async () => {
  const repo = await openRepo(`lesson-${dbn++}`);
  setup(repo, { ...DEFAULT_SETTINGS, restartWordOnError: false });
  await ready();
  await finishLine(repo, 8);
  await waitFor(() => expect(document.querySelector('[data-slot="message"]')?.textContent).toMatch(/Slow down/));
});

test('key strip shows locked / learning per lesson key', async () => {
  const repo = await openRepo(`lesson-${dbn++}`);
  const { container } = setup(repo);
  await ready();
  expect(container.querySelector('[data-slot="panel"] [data-strip-key="a"]')?.getAttribute('data-status')).toBe('learning');
  expect(container.querySelector('[data-slot="panel"] [data-strip-key="g"]')?.getAttribute('data-status')).toBe('locked');
});

test('the focus line sits in the top line', async () => {
  const repo = await openRepo(`lesson-${dbn++}`);
  const { container } = setup(repo);
  await ready();
  expect(container.querySelector('[data-slot="top"]')?.textContent).toContain('Focus:');
});

test('the words and board sit in the main slot', async () => {
  const repo = await openRepo(`lesson-${dbn++}`);
  const { container } = setup(repo);
  await ready();
  expect(container.querySelector('[data-slot="main"] [data-state="cursor"]')).toBeTruthy();
  expect(container.querySelector('[data-slot="main"] svg[aria-label="keyboard"]')).toBeTruthy();
});

// Final review item 7: the n-gram stage reads a bounded window of strokes once, not the whole log per line.
test('n-gram stage loads recent strokes once, not after every line', async () => {
  const repo = await openRepo(`lesson-${dbn++}`);
  await repo.setKv('lessonProgress', { groupIndex: 12, stage: 'ngrams' });
  const spy = vi.spyOn(repo, 'listStrokes');
  setup(repo);
  await ready();
  await finishLine(repo);
  await ready();
  await finishLine(repo);
  expect(spy).toHaveBeenCalledTimes(1);
  expect(typeof spy.mock.calls[0][0]).toBe('number');
});

test('a mistake mid-word sends the cursor back to the start of the word (default on)', async () => {
  const repo = await openRepo(`lesson-${dbn++}`);
  setup(repo);
  await ready();
  const first = cursorChar()!;
  press(first);
  press(cursorChar()!);
  const c = cursorChar()!;
  press(c === 'j' ? 'f' : 'j');
  expect(cursorChar()).toBe(first);
});

test('with restart turned off the cursor stays on the missed letter', async () => {
  const repo = await openRepo(`lesson-${dbn++}`);
  setup(repo, { ...DEFAULT_SETTINGS, restartWordOnError: false });
  await ready();
  press(cursorChar()!);
  press(cursorChar()!);
  const c = cursorChar()!;
  press(c === 'j' ? 'f' : 'j');
  expect(cursorChar()).toBe(c);
});

test('a pair that keeps slipping becomes a contrast drill in the next line', async () => {
  const repo = await openRepo(`lesson-${dbn++}`);
  setup(repo, { ...DEFAULT_SETTINGS, restartWordOnError: false });
  await ready();
  expect(screen.queryByText(/Drill/)).toBeNull();
  await finishLine(repo, 0, { want: 'a', hit: 's', times: 2 });
  await waitFor(() => expect(screen.getByText(/Drill/).textContent).toMatch(/a \/ s/));
});

test('a new board recomputes lesson progress from key stats', async () => {
  const repo = await openRepo(`lesson-${dbn++}`);
  await repo.setKv('lessonProgress', { groupIndex: 5, stage: 'letters', profileId: 'another-board' });
  const fast = (char: string) => {
    let st: KeyStat = { char, samples: [] };
    for (let i = 0; i < 25; i++) st = addAttempt(st, { t: i, correct: true, latencyMs: 150 });
    return st;
  };
  await repo.saveKeyStats([...'asdfjkl;'].map(fast));
  const { container } = setup(repo);
  await waitFor(() => expect(container.querySelector('[data-strip-key="g"]')?.getAttribute('data-status')).toBe('learning'));
  expect(container.querySelector('[data-strip-key="t"]')?.getAttribute('data-status')).toBe('locked');
  await waitFor(async () =>
    expect(await repo.getKv('lessonProgress')).toEqual({ groupIndex: 1, stage: 'letters', profileId: 'lotus58' }),
  );
});

test('progress saved before boards had ids belongs to the Lotus and is recomputed on another board', async () => {
  const repo = await openRepo(`lesson-${dbn++}`);
  await repo.setKv('lessonProgress', { groupIndex: 5, stage: 'letters' });
  const { container } = render(
    <KeymapContext.Provider value={{ ...keymapValue(), profile: { ...keymapValue().profile!, id: 'manual-x', source: 'manual' } }}>
      <LessonScreen repo={repo} settings={DEFAULT_SETTINGS} seed={1} />
    </KeymapContext.Provider>,
  );
  await waitFor(() => expect(container.querySelector('[data-strip-key="a"]')?.getAttribute('data-status')).toBe('learning'));
  expect(container.querySelector('[data-strip-key="g"]')?.getAttribute('data-status')).toBe('locked');
  await waitFor(async () => expect(await repo.getKv('lessonProgress')).toEqual({ groupIndex: 0, stage: 'letters', profileId: 'manual-x' }));
});

test('a paused lesson ignores keys', async () => {
  const repo = await openRepo(`lesson-paused-${dbn++}`);
  const { rerender } = setup(repo, DEFAULT_SETTINGS, true);
  await ready();
  const first = cursorChar()!;
  press(first);
  expect(document.querySelectorAll('[data-state="correct"]').length).toBe(0);
  rerender(
    <KeymapContext.Provider value={keymapValue(board)}>
      <LessonScreen repo={repo} settings={DEFAULT_SETTINGS} seed={3} paused={false} />
    </KeymapContext.Provider>,
  );
  press(first);
  expect(document.querySelectorAll('[data-state="correct"]').length).toBe(1);
});

const message = () => document.querySelector('[data-slot="message"]')?.textContent ?? '';
/** Saved progress on this board, with every key up to and including that group already fast and clean. */
async function learnedThrough(repo: Repo, groupIndex: number) {
  await repo.setKv('lessonProgress', { groupIndex, stage: 'letters', profileId: 'lotus58' });
  const known = unlockGroups(board).slice(0, groupIndex + 1).flat();
  await repo.saveKeyStats(
    known.map((char) => {
      let st: KeyStat = { char, samples: [] };
      for (let i = 0; i < 30; i++) st = addAttempt(st, { t: i, correct: true, latencyMs: 150 });
      return st;
    }),
  );
}

test('unlocking keys names them above the next line, for that line only', async () => {
  const repo = await openRepo(`lesson-${dbn++}`);
  await learnedThrough(repo, 0);
  const { container } = setup(repo);
  await ready();
  expect(message()).toBe('');
  await finishLine(repo);
  await ready();
  expect(container.querySelector('[data-strip-key="g"]')?.getAttribute('data-status')).toBe('learning');
  expect(message()).toBe('Unlocked g h');
  await finishLine(repo);
  await ready();
  expect(message()).toBe('');
});

test('an unlock shows in place of the slow-down cue', async () => {
  const repo = await openRepo(`lesson-${dbn++}`);
  await learnedThrough(repo, 0);
  // keys that were learned before stay learned through a few slips, though the line itself is under target
  await repo.setKv('everGraduated', unlockGroups(board)[0]);
  setup(repo, { ...DEFAULT_SETTINGS, restartWordOnError: false });
  await ready();
  await finishLine(repo, 4);
  expect((await repo.listLines())[0].accuracy).toBeLessThan(DEFAULT_SETTINGS.targetAccuracy);
  await ready();
  expect(message()).toBe('Unlocked g h');
});

test('the last keys lead to the shift stage without an unlock notice', async () => {
  const repo = await openRepo(`lesson-${dbn++}`);
  await learnedThrough(repo, unlockGroups(board).length - 1);
  const { container } = setup(repo);
  await ready();
  await finishLine(repo);
  await ready();
  expect(container.querySelector('[data-slot="top"]')?.textContent).toContain('stage: shift');
  expect(message()).toBe('');
});

/** Lit keys on the board, by what is written on them. */
const lit = () => [...document.querySelectorAll('[data-highlight]')].map((g) => g.textContent);

test('Space lights up in the first lesson, then only after a pause', async () => {
  const first = await openRepo(`lesson-${dbn++}`);
  const { unmount } = setup(first);
  await ready();
  while (cursorChar() !== ' ') press(cursorChar()!);
  expect(lit()).toEqual(['Space']);
  unmount();

  const later = await openRepo(`lesson-${dbn++}`);
  await learnedThrough(later, 0);
  await later.setKv('everGraduated', unlockGroups(board)[0]);
  setup(later, { ...DEFAULT_SETTINGS, hintDelayMs: 100 });
  await ready();
  while (cursorChar() !== ' ') press(cursorChar()!);
  expect(lit()).toEqual([]);
  await waitFor(() => expect(lit()).toEqual(['Space']));
});

test('Space after the last word is not a mistake on the next line', async () => {
  const repo = await openRepo(`lesson-${dbn++}`);
  setup(repo);
  await ready();
  await finishLine(repo);
  await ready();
  press(' ');
  expect(screen.getByTestId('error-label').textContent).toBe('');
  await finishLine(repo);
  expect((await repo.listLines()).map((l) => l.accuracy)).toEqual([1, 1]);
});

test('a mark the computer has elsewhere is left out of the lessons, and the lesson says so', async () => {
  const swedish = { ...board, off: new Set([';', ':']) };
  render(
    <KeymapContext.Provider value={keymapValue(swedish)}>
      <LessonScreen repo={await openRepo(`lesson-off-${dbn++}`)} settings={DEFAULT_SETTINGS} seed={3} />
    </KeymapContext.Provider>,
  );
  await ready();
  expect(document.querySelector('[data-strip-key=";"]')).toBeNull();
  expect(document.querySelector('[data-strip-key="l"]')).not.toBeNull();
  expect(screen.getByText(offText([';']))).toBeTruthy();
});

test('offText fits a mark on another key and one the computer waits to combine', () => {
  expect(offText([';'])).toBe('Your computer types ; another way, so lessons leave it out.');
  expect(offText([';', "'"])).toBe("Your computer types ; ' another way, so lessons leave them out.");
});

test('waitingText names the key and what it is short of', () => {
  expect(waitingText('New keys', 'a', { wpm: 28.9, accuracy: 0.97 }, 35, 0.95)).toBe('New keys wait until a reaches 35 wpm. It is at 28 now.');
  expect(waitingText('Capitals', 'a', { wpm: 50, accuracy: 0.946 }, 35, 0.95)).toBe('Capitals wait until a reaches 95% accuracy. It is at 94% now.');
  // 80% of a 36 wpm target
  expect(waitingText('New keys', 'a', { wpm: 27, accuracy: 0.97 }, 28.8, 0.9)).toBe('New keys wait until a reaches 29 wpm. It is at 27 now.');
});

/** The message after the wait, with every key fast except one. */
async function waitedOn(progress: { groupIndex: number }, ever: string[], slow: KeyStat) {
  const repo = await openRepo(`lesson-waited-${dbn++}`);
  const fast = (char: string): KeyStat => ({ char, samples: Array.from({ length: 30 }, (_, i) => ({ t: Date.now() - i, correct: true, latencyMs: 100 })) });
  await repo.saveKeyStats(unlockGroups(board).flat().map((k) => (k === slow.char ? slow : fast(k))));
  await repo.setKv('everGraduated', ever);
  await repo.setKv('lessonProgress', { ...progress, stage: 'letters', profileId: 'lotus58', waited: STUCK_LINES });
  setup(repo);
  await ready();
  return (document.body.textContent!.match(/(New keys|Capitals) wait until[^.]*\.[^.]*\./) ?? [''])[0];
}
const at = (char: string, latencyMs: number, wrong = 0): KeyStat => ({
  char,
  samples: Array.from({ length: 30 }, (_, i) => ({ t: Date.now() - i, correct: i >= wrong, latencyMs: i >= wrong ? latencyMs : null })),
});

test('with every key open, what waits is the capitals', async () => {
  const groups = unlockGroups(board);
  const rest = groups.flat().filter((k) => k !== 'q');
  expect(await waitedOn({ groupIndex: groups.length - 1 }, rest, at('q', 400))).toBe(
    'Capitals wait until q reaches 35 wpm. It is at 30 now.',
  );
});

test('a learned key that slipped is measured against the lower line that keeps it', async () => {
  const home = unlockGroups(board)[0];
  // 28 of 30 right is fine for a key learned before; 25 wpm is not
  expect(await waitedOn({ groupIndex: 0 }, home, at('a', 480, 2))).toBe('New keys wait until a reaches 28 wpm. It is at 25 now.');
});

test('after many lines without a new key, the lesson says which key holds it back and where the target is', async () => {
  const repo = await openRepo(`lesson-stuck-${dbn++}`);
  // every key accurate and at 30 wpm, and today's presses keep it there
  const slow = (char: string): KeyStat => ({
    char,
    samples: Array.from({ length: 30 }, (_, i) => ({ t: Date.now() - i, correct: true, latencyMs: 400 })),
  });
  await repo.saveKeyStats(unlockGroups(board)[0].map(slow));
  const onSettings = vi.fn();
  const now = vi.spyOn(Date, 'now');
  let t = Date.now();
  now.mockImplementation(() => (t += 400));
  try {
    // two lines short of the wait, from an earlier visit
    await repo.setKv('lessonProgress', { groupIndex: 0, stage: 'letters', profileId: 'lotus58', waited: STUCK_LINES - 2 });
    setup(repo, DEFAULT_SETTINGS, false, onSettings);
    await ready();
    await finishLine(repo);
    expect(screen.queryByText(/New keys wait/)).toBeNull();
    await finishLine(repo);
    expect(screen.getByText(/New keys wait until . reaches 35 wpm\. It is at \d+ now\./)).toBeTruthy();
    expect(await repo.getKv('lessonProgress')).toMatchObject({ groupIndex: 0, waited: STUCK_LINES });
    screen.getByRole('button', { name: 'Change the target' }).click();
    expect(onSettings).toHaveBeenCalledTimes(1);
  } finally {
    now.mockRestore();
  }
});

test('the slow-down cue never rounds up to the target', async () => {
  expect(slowDownText(0.9464)).toContain('94% accurate');
});

test('the panel says which color is which finger', async () => {
  setup(await openRepo(`lesson-fingers-${dbn++}`));
  await ready();
  const panel = document.querySelector('[data-slot="panel"]')!;
  expect(panel.querySelector('[aria-label="fingers"]')?.textContent).toBe('PinkyRingMiddleIndexThumb');
});

test('the key grid rounds down like the message, so 34.9 never reads as the 35 it needs', async () => {
  const repo = await openRepo(`lesson-floor-${dbn++}`);
  await repo.saveKeyStats([{ char: 'a', samples: Array.from({ length: 30 }, (_, i) => ({ t: i, correct: true, latencyMs: 12000 / 34.9 })) }]);
  setup(repo);
  await ready();
  expect(document.querySelector('[data-strip-key="a"]')?.textContent).toBe('a34');
});

test('closing the page right after a line keeps what the line taught', async () => {
  const name = `lesson-close-${dbn++}`;
  const repo = await openRepo(name);
  setup(repo);
  await ready();
  await finishLine(repo);
  expect((await repo.loadKeyStats()).size).toBe(0);
  window.dispatchEvent(new Event('pagehide'));
  // well inside the two seconds the save usually waits
  await waitFor(async () => expect((await repo.loadKeyStats()).size).toBeGreaterThan(0), { timeout: 500 });
});

describe('numbers and symbols', () => {
  const letters = unlockGroups(board).flat();
  const last = unlockGroups(board).length - 1;
  const fast = (char: string): KeyStat => ({ char, samples: Array.from({ length: 30 }, (_, i) => ({ t: Date.now() - i, correct: true, latencyMs: 100 })) });
  /** A lesson with the letters and capitals learned, plus `more`, at `progress`. */
  async function past(progress: object, more: string[] = [], stats: KeyStat[] = []) {
    const repo = await openRepo(`lesson-extras-${dbn++}`);
    const keys = [...letters, 'shift', ...more];
    await repo.saveKeyStats([...keys.map(fast), ...stats]);
    await repo.setKv('everGraduated', keys);
    await repo.setKv('lessonProgress', { groupIndex: last, profileId: 'lotus58', ...progress });
    const { container } = setup(repo);
    await ready();
    return { repo, container };
  }
  const strip = () => [...document.querySelectorAll<HTMLElement>('[data-strip-key]')];
  const open = () => strip().filter((k) => k.dataset.status !== 'locked').map((k) => k.dataset.stripKey);
  const message = () => document.querySelector('[data-slot="message"]')?.textContent;

  test('after the capitals the first two numbers open, and the panel shows the rest locked', async () => {
    const { repo } = await past({ stage: 'shift' });
    expect(strip()).toHaveLength(letters.length);
    await finishLine(repo);
    await waitFor(() => expect(open()).toEqual([...letters, '3', '8']));
    expect(message()).toBe('Unlocked 3 8');
    expect(strip().map((k) => k.dataset.stripKey).slice(letters.length)).toEqual([...'3847295610']);
    expect(document.body.textContent).toContain('stage: numbers');
    expect(await repo.getKv('lessonProgress')).toMatchObject({ stage: 'numbers', extraOpen: 1 });
  });

  test('someone who was on letter combinations goes to the first two numbers', async () => {
    const { repo } = await past({ stage: 'ngrams' });
    expect(open()).toEqual(letters);
    await finishLine(repo);
    await waitFor(() => expect(open()).toEqual([...letters, '3', '8']));
  });

  test('progress is kept over a reload', async () => {
    await past({ stage: 'symbols', extraOpen: 7 }, [...'3847295610()']);
    expect(open()).toEqual([...letters, ...'3847295610()-_']);
    expect(document.body.textContent).toContain('stage: symbols');
    // symbols show in the panel once they start
    expect(strip()).toHaveLength(letters.length + extraGroups(board).flatMap((g) => g.keys).length);
  });

  test('a number shows its accuracy in the panel, since that is what it needs', async () => {
    const samples = Array.from({ length: 30 }, (_, i) => ({ t: Date.now() - i, correct: i > 2, latencyMs: i > 2 ? 900 : null }));
    await past({ stage: 'numbers', extraOpen: 1 }, [], [{ char: '3', samples }]);
    expect(document.querySelector('[data-strip-key="3"]')?.textContent).toBe('390%');
  });

  test('after many lines without a new key, it says what the next ones wait for', async () => {
    const samples = Array.from({ length: 30 }, (_, i) => ({ t: Date.now() - i, correct: i > 2, latencyMs: i > 2 ? 900 : null }));
    await past({ stage: 'numbers', extraOpen: 1, waited: STUCK_LINES }, ['8'], [{ char: '3', samples }]);
    expect(message()).toBe('New keys wait until 3 reaches 95% accuracy. It is at 90% now. ');
    expect(screen.queryByRole('button', { name: 'Change the target' })).toBeNull();
  });
});
