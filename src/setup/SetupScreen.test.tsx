import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { BoardProfile } from '../board/profile';
import { generateShape } from '../board/shapes';
import { pressOrder } from './order';
import { SETTLE_MS } from './recorder';
import { SetupScreen } from './SetupScreen';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');
const codeOf = (c: string) => (c === ' ' ? 'Space' : `Key${c.toUpperCase()}`);

function hit(code: string, key = code.startsWith('Key') ? code.slice(3).toLowerCase() : code) {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code, key, cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code, key, cancelable: true }));
  });
  act(() => {
    vi.advanceTimersByTime(SETTLE_MS + 60);
  });
}

/** Five columns, no number row, one thumb per hand: 32 keys. */
function startSmall() {
  fireEvent.click(screen.getByLabelText('Columns, no number row'));
  fireEvent.change(screen.getByLabelText('Columns per hand'), { target: { value: '5' } });
  fireEvent.change(screen.getByLabelText('Thumb keys per hand'), { target: { value: '1' } });
  fireEvent.click(screen.getByText('Next'));
}

/** The keys of startSmall() in the order setup lights them. */
const smallOrder = () => pressOrder(generateShape({ kind: 'columns', columns: 5, numberRow: false, extraBottomRow: false, thumbs: 1 }));

const skip = (n: number) => {
  for (let i = 0; i < n; i++) fireEvent.click(screen.getByText('Skip: this key types nothing'));
};

test('changing the shape redraws the picture', () => {
  const { container } = render(<SetupScreen onDone={() => {}} />);
  fireEvent.click(screen.getByLabelText('Columns, no number row'));
  fireEvent.change(screen.getByLabelText('Columns per hand'), { target: { value: '6' } });
  const six = container.querySelectorAll('[data-key-id]').length;
  fireEvent.change(screen.getByLabelText('Columns per hand'), { target: { value: '5' } });
  expect(container.querySelectorAll('[data-key-id]').length).toBe(six - 6);
});

test('pressing each lit key builds a profile', () => {
  const onDone = vi.fn();
  render(<SetupScreen onDone={onDone} />);
  startSmall();
  expect(screen.getByText('Press the lit key (1 of 32)')).toBeTruthy();
  const pool = [...LETTERS.map(codeOf), 'Space', 'ShiftLeft', 'Digit1', 'Digit2', 'Digit3'];
  hit('KeyQ');
  fireEvent.click(screen.getByText('Back'));
  expect(screen.getByText('Press the lit key (1 of 32)')).toBeTruthy();
  for (const code of pool) hit(code);
  skip(1);
  fireEvent.click(screen.getByText('Looks right'));
  const p: BoardProfile = onDone.mock.calls[0][0];
  const ordered = pressOrder(p.keys);
  expect(ordered[0].layers).toEqual([0x04]);
  expect(ordered[26].layers).toEqual([0x2c]);
  expect(ordered[27].layers).toEqual([0xe1]);
  expect(ordered[31].layers).toEqual([0]);
  expect(p.source).toBe('manual');
  expect(p.layoutTrusted).toBe(true);
  expect(p.shape?.columns).toBe(5);
});

test('a non-US layout warns and saves layoutTrusted false', () => {
  const onDone = vi.fn();
  render(<SetupScreen onDone={onDone} />);
  startSmall();
  hit('KeyZ', 'y');
  skip(31);
  expect(
    screen.getByText(
      "Your computer's keyboard layout is not US English. Typing practice works, but the app cannot tell which finger or hand slipped.",
    ),
  ).toBeTruthy();
  fireEvent.click(screen.getByText('Looks right'));
  expect(onDone.mock.calls[0][0].layoutTrusted).toBe(false);
});

test('missing letters are listed', () => {
  render(<SetupScreen onDone={() => {}} />);
  startSmall();
  for (const c of LETTERS.filter((l) => l !== 'q' && l !== 'x')) hit(codeOf(c));
  hit('Space');
  hit('ShiftLeft');
  skip(6);
  expect(screen.getByText('Not found: q, x. Those letters will not be highlighted or coached.')).toBeTruthy();
});

test('clicking a key cycles its finger and Looks right saves', () => {
  const onDone = vi.fn();
  const { container } = render(<SetupScreen onDone={onDone} />);
  startSmall();
  skip(32);
  const first = container.querySelector('[data-key-id]') as SVGGElement;
  const id = first.getAttribute('data-key-id')!;
  const before = first.getAttribute('data-finger');
  fireEvent.click(first);
  const after = container.querySelector(`[data-key-id="${id}"]`)!.getAttribute('data-finger');
  expect(after).not.toBe(before);
  fireEvent.click(screen.getByText('Looks right'));
  expect((onDone.mock.calls[0][0] as BoardProfile).keys.find((k) => k.id === id)!.finger).toBe(after);
});

test('leaving setup mid-pass saves nothing', () => {
  const onDone = vi.fn();
  const { unmount } = render(<SetupScreen onDone={onDone} />);
  startSmall();
  hit('KeyA');
  hit('KeyB');
  unmount();
  expect(onDone).not.toHaveBeenCalled();
});

test('Space, Tab and Backspace have their default prevented during the pass', () => {
  render(<SetupScreen onDone={() => {}} />);
  startSmall();
  for (const code of ['Space', 'Tab', 'Backspace']) {
    const e = new KeyboardEvent('keydown', { code, key: code, cancelable: true });
    act(() => {
      window.dispatchEvent(e);
    });
    expect(e.defaultPrevented).toBe(true);
  }
});

test('the shape step offers Connect board for Vial boards and shows why a read failed', () => {
  const onConnect = vi.fn();
  render(<SetupScreen onDone={() => {}} onConnect={onConnect} connectError="This board uses VIA, not Vial. Set it up by shape instead." />);
  fireEvent.click(screen.getByText('Connect board'));
  expect(onConnect).toHaveBeenCalled();
  expect(screen.getByText('This board uses VIA, not Vial. Set it up by shape instead.')).toBeTruthy();
});

test('a board read over Vial starts at the fingers step', () => {
  const onDone = vi.fn();
  const initial: BoardProfile = {
    id: 'vial-aa',
    name: 'Crkbd',
    source: 'vial',
    keys: [{ id: '1,1', hand: 'L', row: 'home', col: 1, finger: 'pinky', inner: false, cx: 1, cy: 1, w: 1, h: 1, rotation: 0, layers: [0x04] }],
    encoders: [],
    layoutTrusted: true,
  };
  render(<SetupScreen initial={initial} onDone={onDone} />);
  expect(screen.getByText('Check the fingers. Click a key to change its finger.')).toBeTruthy();
  fireEvent.click(screen.getByText('Looks right'));
  expect(onDone).toHaveBeenCalledWith(initial);
});

test('a key whose release went elsewhere does not block the pass', () => {
  const onDone = vi.fn();
  render(<SetupScreen onDone={onDone} />);
  startSmall();
  // Super opens an OS overlay and its keyup never reaches the page
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'MetaLeft', key: 'Meta', cancelable: true }));
  });
  act(() => {
    window.dispatchEvent(new Event('blur'));
  });
  hit('KeyA');
  expect(screen.getByText('Press the lit key (2 of 32)')).toBeTruthy();
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ControlLeft', key: 'Control', cancelable: true }));
  });
  fireEvent.click(screen.getByText('Skip: this key types nothing'));
  hit('KeyB');
  expect(screen.getByText('Press the lit key (4 of 32)')).toBeTruthy();
  skip(29);
  fireEvent.click(screen.getByText('Looks right'));
  const ordered = pressOrder((onDone.mock.calls[0][0] as BoardProfile).keys);
  expect(ordered.slice(0, 3).map((k) => k.layers)).toEqual([[0x04], [0], [0x05]]);
});

test('mod-tap and layer-tap keys from a Vial board are not reported missing', () => {
  const hidOf = (c: string) => 0x04 + c.charCodeAt(0) - 97;
  const codes = [
    0x2104, // LCTL_T(KC_A)
    ...'bcdefghijklmnopqrstuvwxy'.split('').map(hidOf),
    0x221d, // LSFT_T(KC_Z)
    0x412c, // LT(1, KC_SPC)
  ];
  const initial: BoardProfile = {
    id: 'vial-hrm',
    name: 'Home row mods',
    source: 'vial',
    keys: codes.map((kc, i) => ({
      id: `0,${i}`,
      hand: i < 14 ? 'L' : 'R',
      row: 'home',
      col: i % 6,
      finger: 'index',
      inner: false,
      cx: i,
      cy: 1,
      w: 1,
      h: 1,
      rotation: 0,
      layers: [kc],
    })),
    encoders: [],
    layoutTrusted: true,
  };
  render(<SetupScreen initial={initial} onDone={() => {}} />);
  expect(screen.getByText('Check the fingers. Click a key to change its finger.')).toBeTruthy();
  expect(screen.queryByText(/Not found/)).toBeNull();
});

test('clicking the lit key skips it', () => {
  const { container } = render(<SetupScreen onDone={() => {}} />);
  startSmall();
  fireEvent.click(container.querySelector(`[data-key-id="${smallOrder()[0].id}"]`)!);
  expect(screen.getByText('Press the lit key (2 of 32)')).toBeTruthy();
});

test('clicking a key that is not lit does nothing', () => {
  const { container } = render(<SetupScreen onDone={() => {}} />);
  startSmall();
  fireEvent.click(container.querySelector(`[data-key-id="${smallOrder()[1].id}"]`)!);
  expect(screen.getByText('Press the lit key (1 of 32)')).toBeTruthy();
});

test('the press step explains silent keys', () => {
  render(<SetupScreen onDone={() => {}} />);
  startSmall();
  expect(screen.getByText('Layer, Fn and lighting keys send nothing to the computer. Click the lit key to skip it.')).toBeTruthy();
});

test('thumb keys are named in the prompt', () => {
  render(<SetupScreen onDone={() => {}} />);
  startSmall();
  expect(screen.queryByText(/thumb: key/)).toBeNull();
  skip(15);
  expect(screen.getByText('Left thumb: key 1 of 1, outside to inside')).toBeTruthy();
});
