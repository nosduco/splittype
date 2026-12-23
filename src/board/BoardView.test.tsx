import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import type { KeyStatus } from '../stats/keystats';
import { testBoard } from '../test/board';
import { BoardView, LETTERS_HIDDEN } from './BoardView';
import { resolveChar } from './keymap';
import { withLayoutPress } from './oslayout';
import { boardFromProfile } from './profile';
import { standardKeyboard } from './standard';

const board = testBoard();
const route = (c: string) => resolveChar(board, c);
const grad = (c: string) => new Map<string, KeyStatus>([[c, 'graduated']]);

function setup(props: Partial<Parameters<typeof BoardView>[0]> = {}) {
  const base = { board, next: null, statuses: new Map(), hesitating: false, visible: true, heatmap: null };
  const r = render(<BoardView {...base} {...props} />);
  const key = (id: string) => r.container.querySelector(`[data-key-id="${id}"]`) as SVGGElement & { dataset: DOMStringMap };
  return { ...r, key, rerenderWith: (p: Partial<Parameters<typeof BoardView>[0]>) => r.rerender(<BoardView {...base} {...props} {...p} />) };
}

describe('BoardView', () => {
  test('draws 59 keys', () => {
    const { container } = setup();
    expect(container.querySelectorAll('[data-key-id]')).toHaveLength(59);
  });
  test('learning key: legend and highlight', () => {
    const { key } = setup({ next: route('a'), statuses: new Map([['a', 'learning']]) });
    expect(key('2,1').dataset.highlight).toBe('true');
    expect(key('2,1').dataset.legendHidden).toBeUndefined();
  });
  test('graduated key: no legend, highlight only after hesitation', () => {
    const { key, rerenderWith } = setup({ next: route('a'), statuses: grad('a'), hesitating: false });
    expect(key('2,1').dataset.legendHidden).toBe('true');
    expect(key('2,1').dataset.highlight).toBeUndefined();
    rerenderWith({ hesitating: true });
    expect(key('2,1').dataset.highlight).toBe('true');
  });
  test('a lit key always shows its letter, learned or not', () => {
    const { key } = setup({ next: route('a'), statuses: new Map([['a', 'graduated'], ['s', 'graduated']]), hesitating: true });
    expect(key('2,1').textContent).toBe('A');
    expect(key('2,2').textContent).toBe('');
  });
  test('a locked key is dimmer than one being learned', () => {
    const { key } = setup({ statuses: new Map([['q', 'locked'], ['a', 'learning']]) });
    const opacity = parseFloat(key('1,1').getAttribute('opacity') ?? '1');
    expect(opacity).toBeGreaterThan(0);
    expect(opacity).toBeLessThan(0.6);
    expect(key('1,1').textContent).toBe('Q');
    expect(key('2,1').getAttribute('opacity')).toBeNull();
  });
  test('Space once learned lights only after a pause, and keeps its name', () => {
    const { container, rerenderWith } = setup({ next: route(' '), statuses: new Map([[' ', 'learning']]) });
    const lit = () => [...container.querySelectorAll('[data-highlight]')].map((g) => g.textContent);
    expect(lit()).toEqual(['Space']);
    rerenderWith({ statuses: grad(' ') });
    expect(lit()).toEqual([]);
    expect(container.textContent).toContain('Space');
    rerenderWith({ statuses: grad(' '), hesitating: true });
    expect(lit()).toEqual(['Space']);
  });
  test('capital highlights the opposite-hand Shift', () => {
    const { key } = setup({ next: route('A') });
    expect(key('8,0').dataset.highlight).toBe('true');
    expect(key('3,0').dataset.highlight).toBeUndefined();
  });
  test('layer char highlights the layer key', () => {
    const { key } = setup({ next: route('=') });
    expect(key('9,2').dataset.highlight).toBe('true');
    expect(key('5,0').dataset.highlight).toBe('true');
  });
  test('hidden board renders nothing', () => {
    const { container } = setup({ visible: false });
    expect(container.querySelector('svg')).toBeNull();
  });
});

test('an untrusted layout shows no next key and no legends', () => {
  const { key, container } = setup({
    board: { ...board, layoutTrusted: false },
    next: route('a'),
    statuses: new Map([['a', 'learning']]),
  });
  expect(key('2,1').dataset.highlight).toBeUndefined();
  expect(container.querySelectorAll('text')).toHaveLength(0);
});

test('an untrusted layout says why the board has no letters', () => {
  setup({ board: { ...board, layoutTrusted: false } });
  expect(screen.getByText(LETTERS_HIDDEN)).toBeTruthy();
});

test('a trusted layout has no such note', () => {
  setup({});
  expect(screen.queryByText(LETTERS_HIDDEN)).toBeNull();
});

test('on a short window the board shrinks to fit, from the left edge', () => {
  const { container } = render(<BoardView board={testBoard()} next={null} statuses={new Map()} hesitating={false} visible heatmap={null} />);
  const svg = container.querySelector('svg')!;
  expect(svg.getAttribute('class')).toContain('100svh');
  expect(svg.getAttribute('preserveAspectRatio')).toBe('xMinYMin meet');
});

test('a key whose mark the computer has elsewhere shows no label and is never lit', () => {
  const p = withLayoutPress(standardKeyboard(true), { char: ';', us: false });
  const swedish = boardFromProfile(p);
  expect(resolveChar(swedish, ';')).toBeNull();
  expect(resolveChar(swedish, 'l')).not.toBeNull();
  const { container } = render(<BoardView board={swedish} next={null} statuses={new Map()} hesitating={false} visible heatmap={null} />);
  const labels = [...container.querySelectorAll('text')].map((t) => t.textContent);
  expect(labels).toContain('L');
  expect(labels).not.toContain(';');
});

describe('numbers and symbols', () => {
  const statuses = (o: Record<string, KeyStatus>) => new Map(Object.entries(o));
  const idOf = (c: string) => route(c)!.key.id;

  test('a symbol lights by its own progress, not by the number on its key', () => {
    const { key, rerenderWith } = setup({ next: route('('), statuses: statuses({ '9': 'graduated', '(': 'learning' }) });
    expect(key(idOf('(')).dataset.highlight).toBe('true');
    rerenderWith({ next: route('('), statuses: statuses({ '9': 'learning', '(': 'graduated' }) });
    expect(key(idOf('(')).dataset.highlight).toBeUndefined();
  });

  test('the lit key names what it types', () => {
    const { key, rerenderWith } = setup({ next: route('(') });
    expect(key(idOf('(')).textContent).toBe('(');
    rerenderWith({ next: route('9') });
    expect(key(idOf('9')).textContent).toBe('9');
    rerenderWith({ next: route('A') });
    expect(key(idOf('a')).textContent).toBe('A');
  });

  test('a character on a layer shows that layer while it is next', () => {
    const next = route('`')!;
    expect(next.layer).toBe(1);
    const { key, rerenderWith } = setup({ next, statuses: statuses({ '`': 'learning', '/': 'graduated', '1': 'graduated' }) });
    expect(key(next.key.id).dataset.highlight).toBe('true');
    expect(key(next.key.id).textContent).toBe('`');
    expect(key(next.layerKey!.id).dataset.highlight).toBe('true');
    // Lower has F1 to F11 on the number row, and nothing of its own on a
    expect([...document.querySelectorAll('text')].map((t) => t.textContent)).toContain('F1');
    expect(key(idOf('a')).textContent).toBe('A');
    rerenderWith({ next: route('a') });
    expect([...document.querySelectorAll('text')].map((t) => t.textContent)).not.toContain('F1');
  });

  test('once learned, a character on a layer shows it only after a pause', () => {
    const next = route('`')!;
    const { key, rerenderWith } = setup({ next, statuses: statuses({ '`': 'graduated' }) });
    expect(key(next.key.id).textContent).toBe('/');
    rerenderWith({ next, statuses: statuses({ '`': 'graduated' }), hesitating: true });
    expect(key(next.key.id).textContent).toBe('`');
  });
});
