import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { BoardProfile, ProfileKey } from '../board/profile';
import { generateShape, SHAPES } from '../board/shapes';
import { pressOrder } from './order';
import { SETTLE_MS } from './recorder';
import { deadCatalog, fixtureCatalog } from '../test/catalog';
import { CatalogError, type Catalog } from '../board/catalog';
import { profileFromQmk, QmkError } from '../board/qmk';
import { BOARD_LOST } from '../board/webhid';
import type { ViaDevice, ViaMatch } from '../board/via';
import { cloneKeymap, fixtureKeymap } from '../test/board';
import { NO_MATCH } from './BoardSearch';
import { CHANGE_SHAPE, CHECK_TEXT, LAYOUT_WARNING, PANEL_PRESS, PRESS_INSTEAD, REPICK, SetupScreen, SHAPE_PROMPT, SPACE_HINT, SPACE_PROMPT, TYPES_NOTHING } from './SetupScreen';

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
const TO_SHAPES = 'Not listed? Pick a shape instead.';

/** Lets the catalog's promises settle under fake timers. */
const flush = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });

function startSmall() {
  fireEvent.click(screen.getByText(TO_SHAPES));
  fireEvent.click(screen.getByLabelText('Columns, no number row'));
  fireEvent.change(screen.getByLabelText('Columns per hand'), { target: { value: '5' } });
  fireEvent.change(screen.getByLabelText('Thumb keys per hand'), { target: { value: '1' } });
  fireEvent.click(screen.getByText('Next'));
  fireEvent.click(screen.getByText(PRESS_INSTEAD));
}

/** The keys of startSmall() in the order setup lights them. */
const smallOrder = () => pressOrder(generateShape({ kind: 'columns', columns: 5, numberRow: false, extraBottomRow: false, thumbs: 1 }));

const skip = (n: number) => {
  for (let i = 0; i < n; i++) fireEvent.click(screen.getByText('Skip: this key types nothing'));
};

test('changing the shape redraws the picture', () => {
  const { container } = render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
  fireEvent.click(screen.getByText(TO_SHAPES));
  fireEvent.click(screen.getByLabelText('Columns, no number row'));
  fireEvent.change(screen.getByLabelText('Columns per hand'), { target: { value: '6' } });
  const six = container.querySelectorAll('[data-key-id]').length;
  fireEvent.change(screen.getByLabelText('Columns per hand'), { target: { value: '5' } });
  expect(container.querySelectorAll('[data-key-id]').length).toBe(six - 6);
});

test('pressing each lit key builds a profile', () => {
  const onDone = vi.fn();
  render(<SetupScreen catalog={fixtureCatalog()} onDone={onDone} />);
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
  render(<SetupScreen catalog={fixtureCatalog()} onDone={onDone} />);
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

test('a search with no match says so and points at the shapes', async () => {
  render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
  await flush();
  fireEvent.change(screen.getByLabelText('Find your board'), { target: { value: 'glove80' } });
  expect(screen.getByText(NO_MATCH)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Find your board'), { target: { value: 'lily' } });
  expect(screen.queryByText(NO_MATCH)).toBeNull();
  fireEvent.change(screen.getByLabelText('Find your board'), { target: { value: '' } });
  expect(screen.queryByText(NO_MATCH)).toBeNull();
});

test('missing letters are listed', () => {
  render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
  startSmall();
  for (const c of LETTERS.filter((l) => l !== 'q' && l !== 'x')) hit(codeOf(c));
  hit('Space');
  hit('ShiftLeft');
  skip(6);
  expect(screen.getByText('Not found: q, x. Those letters will not be highlighted or coached.')).toBeTruthy();
});

test('on a Vial board clicking a key cycles its finger and Looks right saves', () => {
  const onDone = vi.fn();
  const initial: BoardProfile = {
    id: 'vial-aa',
    name: 'Crkbd',
    source: 'vial',
    keys: [{ id: '1,1', hand: 'L', row: 'home', col: 1, finger: 'pinky', inner: false, cx: 1, cy: 1, w: 1, h: 1, rotation: 0, layers: [0x04] }],
    encoders: [],
    layoutTrusted: true,
  };
  const { container } = render(<SetupScreen catalog={fixtureCatalog()} initial={initial} onDone={onDone} />);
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
  const { unmount } = render(<SetupScreen catalog={fixtureCatalog()} onDone={onDone} />);
  startSmall();
  hit('KeyA');
  hit('KeyB');
  unmount();
  expect(onDone).not.toHaveBeenCalled();
});

test('Space, Tab and Backspace have their default prevented during the pass', () => {
  render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
  startSmall();
  for (const code of ['Space', 'Tab', 'Backspace']) {
    const e = new KeyboardEvent('keydown', { code, key: code, cancelable: true });
    act(() => {
      window.dispatchEvent(e);
    });
    expect(e.defaultPrevented).toBe(true);
  }
});

test('setup opens on the first screen with Connect, and shows why a read failed', () => {
  const onConnect = vi.fn();
  render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} onConnect={onConnect} connectError="Lost the connection to the board." />);
  expect(screen.getByText('For Vial and VIA boards. Chrome lists your keyboards: pick yours.')).toBeTruthy();
  expect(screen.queryByLabelText('Columns, no number row')).toBeNull();
  fireEvent.click(screen.getByText('Connect your board'));
  expect(onConnect).toHaveBeenCalled();
  expect(screen.getByText('Lost the connection to the board.')).toBeTruthy();
});

test('without WebHID the first screen says so', () => {
  render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
  expect(screen.getByText('Reading your board automatically needs Chrome or Edge. You can still find it below.')).toBeTruthy();
  expect(screen.queryByText('Connect your board')).toBeNull();
});

const search = (text: string) => fireEvent.change(screen.getByLabelText('Find your board'), { target: { value: text } });
const results = (container: HTMLElement) => [...container.querySelectorAll('[data-board-path]')].map((el) => el.getAttribute('data-board-path'));

test('searching corne lists the Corne first', async () => {
  const { container } = render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
  await flush();
  search('corne');
  expect(results(container)[0]).toMatch(/^crkbd\//);
});

test('typing before the list arrives shows results once it does', async () => {
  let arrive: (l: string[]) => void = () => {};
  const slow: Catalog = { ...fixtureCatalog(), list: () => new Promise((r) => (arrive = r)) };
  const { container } = render(<SetupScreen catalog={slow} onDone={() => {}} />);
  search('lily58');
  expect(screen.getByText('Loading boards...')).toBeTruthy();
  arrive(['lily58/rev1', 'crkbd/rev1']);
  await flush();
  expect(results(container)).toEqual(['lily58/rev1']);
  expect(screen.queryByText('Loading boards...')).toBeNull();
});

async function pickCorne(container: HTMLElement) {
  await flush();
  search('crkbd');
  fireEvent.click(container.querySelector('[data-board-path="crkbd/rev1"]')!);
  await flush();
}

test('a catalog board starts the press pass on its real picture', async () => {
  const { container } = render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
  await pickCorne(container);
  fireEvent.click(screen.getByText(PRESS_INSTEAD));
  expect(screen.getByText('Press the lit key (1 of 42)')).toBeTruthy();
  expect(container.querySelectorAll('[data-key-id]')).toHaveLength(42);
  const layout = screen.getByLabelText('Layout') as HTMLSelectElement;
  expect([...layout.options].map((o) => o.value).sort()).toEqual(['LAYOUT_split_3x5_3', 'LAYOUT_split_3x6_3']);
  skip(2);
  fireEvent.change(layout, { target: { value: 'LAYOUT_split_3x5_3' } });
  expect(screen.getByText('Press the lit key (1 of 36)')).toBeTruthy();
});

test('a finished catalog board keeps its catalog entry', async () => {
  const onDone = vi.fn();
  const { container } = render(<SetupScreen catalog={fixtureCatalog()} onDone={onDone} />);
  await pickCorne(container);
  fireEvent.click(screen.getByText(PRESS_INSTEAD));
  skip(42);
  fireEvent.click(screen.getByText('Looks right'));
  const p: BoardProfile = onDone.mock.calls[0][0];
  expect(p.source).toBe('manual');
  expect(p.name).toBe('Corne');
  expect(p.catalog).toEqual({ path: 'crkbd/rev1', layout: 'LAYOUT_split_3x6_3' });
  expect(p.keys).toHaveLength(42);
});

test('an unreachable catalog offers shapes', async () => {
  render(<SetupScreen catalog={deadCatalog()} onDone={() => {}} />);
  await flush();
  expect(screen.getByText('Could not reach the QMK catalog. Pick a shape instead.')).toBeTruthy();
  fireEvent.click(screen.getByText(TO_SHAPES));
  expect(screen.getByLabelText('Columns, no number row')).toBeTruthy();
});

test('a board that cannot be fetched or read says so', async () => {
  for (const [err, text] of [
    [new QmkError(), "This board's layout could not be read. Pick a shape instead."],
    [new CatalogError(), 'Could not reach the QMK catalog. Pick a shape instead.'],
  ] as const) {
    const broken: Catalog = { ...fixtureCatalog(), board: () => Promise.reject(err) };
    const { container, unmount } = render(<SetupScreen catalog={broken} onDone={() => {}} />);
    await pickCorne(container);
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText(/Press the lit key/)).toBeNull();
    unmount();
  }
});

test('the shape step goes back to the first screen', () => {
  render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
  fireEvent.click(screen.getByText(TO_SHAPES));
  fireEvent.click(screen.getByText('Back'));
  expect(screen.getByLabelText('Find your board')).toBeTruthy();
});

test('Skip calls onSkip', () => {
  const onSkip = vi.fn();
  render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} onSkip={onSkip} />);
  fireEvent.click(screen.getByText('Skip: use a standard keyboard'));
  expect(onSkip).toHaveBeenCalled();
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
  render(<SetupScreen catalog={fixtureCatalog()} initial={initial} onDone={onDone} />);
  expect(screen.getByText('Check the fingers. Click a key to change its finger.')).toBeTruthy();
  fireEvent.click(screen.getByText('Looks right'));
  expect(onDone).toHaveBeenCalledWith(initial);
});

test('a key whose release went elsewhere does not block the pass', () => {
  const onDone = vi.fn();
  render(<SetupScreen catalog={fixtureCatalog()} onDone={onDone} />);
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
  render(<SetupScreen catalog={fixtureCatalog()} initial={initial} onDone={() => {}} />);
  expect(screen.getByText('Check the fingers. Click a key to change its finger.')).toBeTruthy();
  expect(screen.queryByText(/Not found/)).toBeNull();
});

test('clicking the lit key skips it', () => {
  const { container } = render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
  startSmall();
  fireEvent.click(container.querySelector(`[data-key-id="${smallOrder()[0].id}"]`)!);
  expect(screen.getByText('Press the lit key (2 of 32)')).toBeTruthy();
});

test('clicking a key that is not lit does nothing', () => {
  const { container } = render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
  startSmall();
  fireEvent.click(container.querySelector(`[data-key-id="${smallOrder()[1].id}"]`)!);
  expect(screen.getByText('Press the lit key (1 of 32)')).toBeTruthy();
});

test('the press step explains silent keys', () => {
  render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
  startSmall();
  expect(screen.getByText('Layer, Fn and lighting keys send nothing to the computer. Click the lit key to skip it.')).toBeTruthy();
});

test('thumb keys are named in the prompt', () => {
  render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
  startSmall();
  expect(screen.queryByText(/thumb: key/)).toBeNull();
  skip(15);
  expect(screen.getByText('Left thumb: key 1 of 1, outside to inside')).toBeTruthy();
});

const LOTUS_CANDIDATES = ['tweetydabird/chameleon', 'tweetydabird/lbs4', 'tweetydabird/lbs6', 'tweetydabird/lotus58'];
const viaLotus = (over: Partial<ViaDevice> = {}): ViaDevice => ({
  vendorId: 0xfeed,
  productId: 0x23b0,
  productName: 'Lotus 58 Glow VIAL',
  readKeymap: async () => fixtureKeymap,
  ...over,
});
const renderVia = (match: ViaMatch, device = viaLotus(), onDone = vi.fn()) => ({
  onDone,
  ...render(<SetupScreen catalog={fixtureCatalog()} via={{ device, trusted: true, match }} onDone={onDone} />),
});
const emptyKeymap = () => {
  const empty = cloneKeymap();
  empty.layers = empty.layers.map((l) => l.map((row) => row.map(() => 0)));
  return empty;
};
const pickLotus = async (container: HTMLElement) => {
  fireEvent.click(container.querySelector('[data-board-path="tweetydabird/lotus58"]')!);
  await flush();
};

test('choosing the board reads its keys', async () => {
  const { container, onDone } = renderVia({ kind: 'choose', candidates: LOTUS_CANDIDATES });
  expect(screen.getByText('Which one is yours?')).toBeTruthy();
  await pickLotus(container);
  expect(screen.getByText('Check the fingers. Click a key to change its finger.')).toBeTruthy();
  expect(screen.getByText('Wrong board? Find it again')).toBeTruthy();
  fireEvent.click(screen.getByText('Looks right'));
  const p: BoardProfile = onDone.mock.calls[0][0];
  expect(p.source).toBe('via');
  expect(p.via?.path).toBe('tweetydabird/lotus58');
  expect(p.via?.rows).toBe(10);
  expect(p.keys.find((k) => k.id === '2,1')!.layers).toEqual(fixtureKeymap.layers.map((l) => l[2][1]));
});

test('a match of one board reads it straight away', async () => {
  const board = await fixtureCatalog().board('tweetydabird/lotus58');
  renderVia({ kind: 'board', board });
  await flush();
  expect(screen.getByText('Check the fingers. Click a key to change its finger.')).toBeTruthy();
});

test('a mismatch offers another board', async () => {
  const { container } = renderVia({ kind: 'choose', candidates: LOTUS_CANDIDATES }, viaLotus({ readKeymap: async () => emptyKeymap() }));
  await pickLotus(container);
  expect(screen.getByText('The keys read from your board do not match this layout.')).toBeTruthy();
  fireEvent.click(screen.getByText('Pick a different board'));
  expect(screen.getByText('Find your board in the list and splittype reads its keys.')).toBeTruthy();
  expect((screen.getByLabelText('Find your board') as HTMLInputElement).value).toBe('Lotus 58 Glow VIAL');
});

test('pressing the keys instead of a mismatched read', async () => {
  const { container, onDone } = renderVia({ kind: 'choose', candidates: LOTUS_CANDIDATES }, viaLotus({ readKeymap: async () => emptyKeymap() }));
  await pickLotus(container);
  fireEvent.click(screen.getByText('Press the keys instead'));
  expect(screen.getByText('Press the lit key (1 of 60)')).toBeTruthy();
  skip(60);
  fireEvent.click(screen.getByText('Looks right'));
  const p: BoardProfile = onDone.mock.calls[0][0];
  expect(p.source).toBe('manual');
  expect(p.catalog?.path).toBe('tweetydabird/lotus58');
});

test('Wrong board? Find it again', async () => {
  const { container } = renderVia({ kind: 'choose', candidates: LOTUS_CANDIDATES });
  await pickLotus(container);
  fireEvent.click(screen.getByText('Wrong board? Find it again'));
  expect((screen.getByLabelText('Find your board') as HTMLInputElement).value).toBe('Lotus 58 Glow VIAL');
});

test('search for a VIA board', async () => {
  const { container } = renderVia({ kind: 'search', query: 'Lotus 58 Glow VIAL' });
  expect(screen.getByText('Find your board in the list and splittype reads its keys.')).toBeTruthy();
  await flush();
  expect(results(container)[0]).toBe('tweetydabird/lotus58');
  await pickLotus(container);
  expect(screen.getByText('Check the fingers. Click a key to change its finger.')).toBeTruthy();
});

test('an unplugged board while choosing', async () => {
  const { container, onDone } = renderVia(
    { kind: 'choose', candidates: LOTUS_CANDIDATES },
    viaLotus({ readKeymap: () => Promise.reject(new Error(BOARD_LOST)) }),
  );
  await pickLotus(container);
  expect(screen.getByText(BOARD_LOST)).toBeTruthy();
  fireEvent.click(screen.getByText(TO_SHAPES));
  expect(screen.getByLabelText('Columns, no number row')).toBeTruthy();
  expect(onDone).not.toHaveBeenCalled();
});

test('a board in the list that cannot be fetched says so', async () => {
  const { container } = renderVia({ kind: 'choose', candidates: LOTUS_CANDIDATES });
  fireEvent.click(container.querySelector('[data-board-path="tweetydabird/chameleon"]')!);
  await flush();
  expect(screen.getByText('Could not reach the QMK catalog to draw this board. Pick a shape instead.')).toBeTruthy();
});

test('a wrong catalog pick goes back to the board list', async () => {
  const { container } = render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} onSkip={() => {}} />);
  await pickCorne(container);
  fireEvent.click(screen.getByText(PRESS_INSTEAD));
  skip(3);
  fireEvent.click(screen.getByText('Pick a different board'));
  expect(screen.getByLabelText('Find your board')).toBeTruthy();
  expect(screen.getByText('Skip: use a standard keyboard')).toBeTruthy();
});

test('pressing instead of a VIA read can go back to the board choice', async () => {
  const { container } = renderVia({ kind: 'choose', candidates: LOTUS_CANDIDATES }, viaLotus({ readKeymap: async () => emptyKeymap() }));
  await pickLotus(container);
  fireEvent.click(screen.getByText('Press the keys instead'));
  fireEvent.click(screen.getByText('Pick a different board'));
  expect(screen.getByText('Which one is yours?')).toBeTruthy();
});

/** A catalog whose board answers arrive when the test says. */
function slowBoards() {
  const base = fixtureCatalog();
  const waiting = new Map<string, () => void>();
  const catalog: Catalog = {
    ...base,
    board: (path) => new Promise((resolve, reject) => waiting.set(path, () => base.board(path).then(resolve, reject))),
  };
  return { catalog, answer: (path: string) => waiting.get(path)!() };
}

test('a board answer that arrives after leaving the list is ignored', async () => {
  const { catalog, answer } = slowBoards();
  const { container } = render(<SetupScreen catalog={catalog} onDone={() => {}} />);
  await flush();
  search('crkbd');
  fireEvent.click(container.querySelector('[data-board-path="crkbd/rev1"]')!);
  fireEvent.click(screen.getByText(TO_SHAPES));
  answer('crkbd/rev1');
  await flush();
  expect(screen.getByLabelText('Columns, no number row')).toBeTruthy();
  expect(screen.queryByText(/Press the lit key/)).toBeNull();
});

test('the last board clicked wins', async () => {
  const { catalog, answer } = slowBoards();
  const { container } = render(<SetupScreen catalog={catalog} onDone={() => {}} />);
  await flush();
  search('lotus58 crkbd');
  fireEvent.click(container.querySelector('[data-board-path="crkbd/rev1"]')!);
  fireEvent.click(container.querySelector('[data-board-path="tweetydabird/lotus58"]')!);
  answer('tweetydabird/lotus58');
  await flush();
  answer('crkbd/rev1');
  await flush();
  expect(container.querySelectorAll('[data-key-id]')).toHaveLength(60);
  expect(screen.getByText(SPACE_PROMPT)).toBeTruthy();
});

test('Back from the shapes returns to the VIA board choice', () => {
  renderVia({ kind: 'choose', candidates: LOTUS_CANDIDATES });
  fireEvent.click(screen.getByText(TO_SHAPES));
  fireEvent.click(screen.getByText('Back'));
  expect(screen.getByText('Which one is yours?')).toBeTruthy();
});

test('after a wrong pick, the shapes draw a shape, not the board', async () => {
  const { container } = render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
  await pickCorne(container);
  fireEvent.click(screen.getByText('Pick a different board'));
  fireEvent.click(screen.getByText(TO_SHAPES));
  fireEvent.click(screen.getByText('Next'));
  fireEvent.click(screen.getByText(PRESS_INSTEAD));
  expect(screen.getByText(`Press the lit key (1 of ${generateShape(SHAPES['columns-number'].defaults).length})`)).toBeTruthy();
});

test('pressing a shape can go back to change it, and starts over', () => {
  render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
  startSmall();
  const n = smallOrder().length;
  skip(3);
  expect(screen.getByText(`Press the lit key (4 of ${n})`)).toBeTruthy();
  fireEvent.click(screen.getByText('Change the shape'));
  expect((screen.getByLabelText('Columns per hand') as HTMLInputElement).value).toBe('5');
  fireEvent.click(screen.getByText('Next'));
  fireEvent.click(screen.getByText(PRESS_INSTEAD));
  expect(screen.getByText(`Press the lit key (1 of ${n})`)).toBeTruthy();
});

describe('guessed keys', () => {
  const corneKeys = async (layout = 'LAYOUT_split_3x6_3') => profileFromQmk(await fixtureCatalog().board('crkbd/rev1'), layout, null, true).keys;
  const leftInnerThumb = (keys: ProfileKey[]) => keys.filter((k) => k.hand === 'L' && k.row === 'thumb').sort((a, b) => b.cx - a.cx)[0];
  const clickKey = (container: HTMLElement, id: string) => fireEvent.click(container.querySelector(`[data-key-id="${id}"]`)!);

  test('the Space step lights the thumb keys and nothing else', async () => {
    const { container } = render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
    await pickCorne(container);
    const keys = await corneKeys();
    const lit = new Set([...container.querySelectorAll('[data-highlight="true"]')].map((g) => g.getAttribute('data-key-id')));
    expect(lit).toEqual(new Set(keys.filter((k) => k.row === 'thumb').map((k) => k.id)));
  });

  test('a catalog board asks for Space, then shows the guessed keys', async () => {
    const onDone = vi.fn();
    const { container } = render(<SetupScreen catalog={fixtureCatalog()} onDone={onDone} />);
    await pickCorne(container);
    expect(screen.getByText(SPACE_PROMPT)).toBeTruthy();
    expect(screen.getByText(SPACE_HINT)).toBeTruthy();
    const space = leftInnerThumb(await corneKeys());
    clickKey(container, space.id);
    fireEvent.click(screen.getByText('Looks right'));
    const p: BoardProfile = onDone.mock.calls[0][0];
    expect(new Set(p.keys.map((k) => k.layers[0]).filter((c) => c >= 0x04 && c <= 0x1d)).size).toBe(26);
    expect(p.keys.find((k) => k.id === space.id)!.layers).toEqual([0x2c]);
    expect(p.source).toBe('manual');
    expect(p.catalog?.path).toBe('crkbd/rev1');
    expect(p.layoutTrusted).toBe(true);
  });

  test('a shape asks for Space too', () => {
    render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
    fireEvent.click(screen.getByText(TO_SHAPES));
    fireEvent.click(screen.getByText('Next'));
    expect(screen.getByText(SPACE_PROMPT)).toBeTruthy();
    expect(screen.getByText(CHANGE_SHAPE)).toBeTruthy();
  });

  test('Press the keys instead runs the press pass', async () => {
    const { container } = render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
    await pickCorne(container);
    expect(screen.getByText(REPICK)).toBeTruthy();
    fireEvent.click(screen.getByText(PRESS_INSTEAD));
    expect(screen.getByText('Press the lit key (1 of 42)')).toBeTruthy();
  });

  test('changing the layout during the Space step asks again', async () => {
    const { container } = render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
    await pickCorne(container);
    fireEvent.change(screen.getByLabelText('Layout'), { target: { value: 'LAYOUT_split_3x5_3' } });
    expect(container.querySelectorAll('[data-key-id]')).toHaveLength(36);
    expect(screen.getByText(SPACE_PROMPT)).toBeTruthy();
  });

  test('a big board reaches the Space step', async () => {
    const { container } = render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
    await flush();
    search('ergodox_ez');
    fireEvent.click(container.querySelector('[data-board-path="ergodox_ez/base"]')!);
    await flush();
    expect(screen.getByText(SPACE_PROMPT)).toBeTruthy();
    expect(screen.getByText(PRESS_INSTEAD)).toBeTruthy();
  });

  test('a guessed board on a non-US computer layout warns', async () => {
    const onDone = vi.fn();
    const { container } = render(<SetupScreen catalog={fixtureCatalog()} onDone={onDone} osLayoutTrusted={async () => false} />);
    await pickCorne(container);
    expect(screen.getByText(LAYOUT_WARNING)).toBeTruthy();
    clickKey(container, leftInnerThumb(await corneKeys()).id);
    fireEvent.click(screen.getByText('Looks right'));
    expect(onDone.mock.calls[0][0].layoutTrusted).toBe(false);
  });
});


describe('the check panel', () => {
  const corneKeys = async () => profileFromQmk(await fixtureCatalog().board('crkbd/rev1'), 'LAYOUT_split_3x6_3', null, true).keys;
  /** A guessed Corne at the check step; returns the key at left home col 1 (guessed a). */
  async function guessedCorne(onDone = vi.fn()) {
    const utils = render(<SetupScreen catalog={fixtureCatalog()} onDone={onDone} />);
    await pickCorne(utils.container);
    const keys = await corneKeys();
    const space = keys.filter((k) => k.hand === 'L' && k.row === 'thumb').sort((a, b) => b.cx - a.cx)[0];
    fireEvent.click(utils.container.querySelector(`[data-key-id="${space.id}"]`)!);
    const target = keys.find((k) => k.hand === 'L' && k.row === 'home' && k.col === 1)!;
    const select = () => fireEvent.click(utils.container.querySelector(`[data-key-id="${target.id}"]`)!);
    const saved = () => {
      fireEvent.click(screen.getByText('Looks right'));
      return (onDone.mock.calls[0][0] as BoardProfile).keys.find((k) => k.id === target.id)!;
    };
    return { ...utils, select, saved };
  }

  test('clicking a key and pressing sets what it types', async () => {
    const { select, saved } = await guessedCorne();
    expect(screen.getByText(CHECK_TEXT)).toBeTruthy();
    select();
    expect(screen.getByText(PANEL_PRESS)).toBeTruthy();
    hit('KeyQ');
    expect(screen.queryByText(PANEL_PRESS)).toBeNull();
    expect(saved().layers).toEqual([0x14]);
  });

  test('a guessed board with a letter missing makes pressing the keys the main button', async () => {
    const { select } = await guessedCorne();
    const filled = (text: string) => screen.getByText(text).className.includes('bg-amber-400');
    expect([filled('Looks right'), filled(PRESS_INSTEAD)]).toEqual([true, false]);
    select();
    fireEvent.click(screen.getByText(TYPES_NOTHING));
    expect([filled('Looks right'), filled(PRESS_INSTEAD)]).toEqual([false, true]);
    expect(screen.getByText('Not found: a. Press the keys instead to place every key, or click a key to fix it.')).toBeTruthy();
  });

  test('Types nothing clears a key', async () => {
    const { select, saved } = await guessedCorne();
    select();
    fireEvent.click(screen.getByText(TYPES_NOTHING));
    expect(saved().layers).toEqual([0]);
  });

  test('a layer key in the panel changes nothing', async () => {
    const { select, saved } = await guessedCorne();
    select();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByText(PANEL_PRESS)).toBeTruthy();
    fireEvent.click(screen.getByText('Done'));
    expect(screen.queryByText(PANEL_PRESS)).toBeNull();
    expect(saved().layers).toEqual([0x04]);
  });

  test('the finger buttons change the finger', async () => {
    const { select, saved } = await guessedCorne();
    select();
    fireEvent.click(screen.getByRole('button', { name: 'Thumb' }));
    expect(saved().finger).toBe('thumb');
  });

  test('a non-US key in the panel shows the layout warning', async () => {
    const { select } = await guessedCorne();
    select();
    hit('KeyQ', 'a');
    expect(screen.getByText(LAYOUT_WARNING)).toBeTruthy();
  });

  test('the check step keeps the ways back', async () => {
    const { unmount } = await guessedCorne();
    expect(screen.getByText(REPICK)).toBeTruthy();
    expect(screen.getByText(PRESS_INSTEAD)).toBeTruthy();
    unmount();
    const { container } = render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
    fireEvent.click(screen.getByText(TO_SHAPES));
    fireEvent.click(screen.getByText('Next'));
    fireEvent.click(container.querySelector('[data-key-id]')!);
    expect(screen.getByText(CHECK_TEXT)).toBeTruthy();
    expect(screen.getByText(CHANGE_SHAPE)).toBeTruthy();
    expect(screen.getByText(PRESS_INSTEAD)).toBeTruthy();
  });
});


test('a press that types nothing leaves the selected key alone', async () => {
  const onDone = vi.fn();
  const { container } = render(<SetupScreen catalog={fixtureCatalog()} onDone={onDone} />);
  await pickCorne(container);
  const keys = profileFromQmk(await fixtureCatalog().board('crkbd/rev1'), 'LAYOUT_split_3x6_3', null, true).keys;
  const space = keys.filter((k) => k.hand === 'L' && k.row === 'thumb').sort((a, b) => b.cx - a.cx)[0];
  fireEvent.click(container.querySelector(`[data-key-id="${space.id}"]`)!);
  const target = keys.find((k) => k.hand === 'L' && k.row === 'home' && k.col === 1)!;
  fireEvent.click(container.querySelector(`[data-key-id="${target.id}"]`)!);
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ControlLeft', key: 'Control', cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', key: 'r', ctrlKey: true, cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyR', key: 'r', cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ControlLeft', key: 'Control', cancelable: true }));
  });
  act(() => {
    vi.advanceTimersByTime(SETTLE_MS + 60);
  });
  expect(screen.getByText(PANEL_PRESS)).toBeTruthy();
  fireEvent.click(screen.getByText('Done'));
  fireEvent.click(screen.getByText('Looks right'));
  expect((onDone.mock.calls[0][0] as BoardProfile).keys.find((k) => k.id === target.id)!.layers).toEqual([0x04]);
});

test('after a full press pass the check step does not offer pressing again', () => {
  render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
  startSmall();
  skip(32);
  expect(screen.getByText(CHECK_TEXT)).toBeTruthy();
  expect(screen.queryByText(PRESS_INSTEAD)).toBeNull();
  expect(screen.getByText(CHANGE_SHAPE)).toBeTruthy();
});

describe('the steps that draw the board use the practice frame', () => {
  const inSlot = (area: string, el: Element) => !!document.querySelector(`[data-frame] > [data-slot="${area}"]`)?.contains(el);
  const keyboard = () => screen.getByRole('img', { name: 'keyboard' });
  const inWords = (el: Element) => !!document.querySelector('[data-words-space]')?.contains(el);

  test('the instruction takes the place of the words and the board is under it', () => {
    render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
    expect(document.querySelector('[data-frame]')).toBeNull();
    fireEvent.click(screen.getByText(TO_SHAPES));
    expect(inSlot('top', screen.getByRole('heading', { name: 'Set up your board' }))).toBe(true);
    expect(inSlot('main', keyboard())).toBe(true);
    expect(inWords(screen.getByText(SHAPE_PROMPT))).toBe(true);
    expect(inSlot('panel', screen.getByRole('radio', { name: 'Columns + number row' }))).toBe(true);
    fireEvent.click(screen.getByText('Next'));
    expect(inSlot('main', keyboard())).toBe(true);
    expect(inWords(screen.getByText(SPACE_PROMPT))).toBe(true);
    fireEvent.click(screen.getByText(PRESS_INSTEAD));
    expect(inWords(screen.getByText(/^Press the lit key/))).toBe(true);
  });

  test('the side panel names the board and how to change it', () => {
    render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
    fireEvent.click(screen.getByText(TO_SHAPES));
    fireEvent.click(screen.getByText('Next'));
    expect(inSlot('panel', screen.getByText('Columns + number row'))).toBe(true);
    expect(inSlot('panel', screen.getByText(CHANGE_SHAPE))).toBe(true);
  });

  test('the finger names sit above the board, and become buttons for the key being fixed', () => {
    const { container } = render(<SetupScreen catalog={fixtureCatalog()} onDone={() => {}} />);
    fireEvent.click(screen.getByText(TO_SHAPES));
    fireEvent.click(screen.getByText('Next'));
    const names = () => [...screen.getByLabelText('fingers').children].map((el) => el.textContent);
    expect(names()).toEqual(['Pinky', 'Ring', 'Middle', 'Index', 'Thumb']);
    expect(screen.queryByRole('button', { name: 'Pinky' })).toBeNull();
    fireEvent.click(container.querySelector('[data-highlight="true"]')!);
    fireEvent.click(container.querySelector('[data-key-id]')!);
    // the instruction changes in place: one thing to do at a time
    expect(inWords(screen.getByText(PANEL_PRESS))).toBe(true);
    expect(screen.queryByText(CHECK_TEXT)).toBeNull();
    expect(names()).toEqual(['Pinky', 'Ring', 'Middle', 'Index', 'Thumb']);
    expect(screen.getByRole('button', { name: 'Pinky' }).getAttribute('aria-pressed')).toBe('true');
  });
});
