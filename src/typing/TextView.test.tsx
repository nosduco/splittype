import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { testBoard } from '../test/board';
import { s, space } from '../test/strokes';
import { createEngine } from './engine';
import { TextView } from './TextView';

const board = testBoard();
const L = 'asdfjkl';
// every word distinct, so two lines never read the same
const WORDS = Array.from({ length: 60 }, (_, i) => L[i % 7] + L[Math.floor(i / 7) % 7] + 'gh'.repeat(i % 3));

function lineTexts() {
  return screen.getAllByTestId('text-line').map((l) => l.textContent?.replace(/\s+/g, ' ').trim());
}

/** Where each word sits on screen: word text (unique here) to [line, character column]. */
function positions(): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>();
  screen.getAllByTestId('text-line').forEach((line, l) => {
    let col = 0;
    for (const w of Array.from(line.children)) {
      const text = (w.textContent ?? '').trim();
      out.set(text, [l, col]);
      col += text.length + 1;
    }
  });
  return out;
}

test('over 30 words, every word stays put unless the view scrolls up exactly one line', () => {
  const e = createEngine(board, 'free', [...WORDS], { strictShift: false, idleMs: 5000 });
  const { rerender } = render(<TextView view={e.view()} mode="free" />);
  let prev = positions();
  for (let w = 0; w < 30; w++) {
    const v = e.view();
    for (const st of [...s(v.words[v.wordIndex]), space()]) e.apply(st);
    rerender(<TextView view={e.view()} mode="free" />);
    const now = positions();
    const shared = [...now.keys()].filter((k) => prev.has(k));
    expect(shared.length).toBeGreaterThan(0);
    const shift = prev.get(shared[0])![0] - now.get(shared[0])![0];
    expect([0, 1]).toContain(shift);
    for (const k of shared) expect(now.get(k)).toEqual([prev.get(k)![0] - shift, prev.get(k)![1]]);
    prev = now;
  }
});

test('reaching the third line scrolls one whole line away and keeps the rest in place', () => {
  const e = createEngine(board, 'free', [...WORDS], { strictShift: false, idleMs: 5000 });
  const { rerender } = render(<TextView view={e.view()} mode="free" />);
  const before = lineTexts();
  expect(before).toHaveLength(3);
  // type whole words until the top line changes (bounded, so a bug cannot hang the test)
  for (let i = 0; i < 40 && lineTexts()[0] === before[0]; i++) {
    const v = e.view();
    for (const st of [...s(v.words[v.wordIndex]), space()]) e.apply(st);
    rerender(<TextView view={e.view()} mode="free" />);
  }
  const after = lineTexts();
  expect(after.slice(0, 2)).toEqual(before.slice(1, 3));
  // the cursor sits at the start of the middle line
  const lines = screen.getAllByTestId('text-line');
  expect(lines[1].querySelector('[data-state]')?.getAttribute('data-state')).toBe('cursor');
});

test('the text box keeps the height of three lines when fewer show', () => {
  const e = createEngine(board, 'stop', ['short', 'line'], { strictShift: false, idleMs: 5000 });
  render(<TextView view={e.view()} mode="stop" />);
  expect(screen.getAllByTestId('text-line')).toHaveLength(1);
  const box = screen.getAllByTestId('text-line')[0].parentElement!;
  expect(box.style.minHeight).toBe('4.875em');
});

test('the text shrinks to fit its column, so a full line never runs into the side panel', () => {
  const e = createEngine(board, 'stop', ['short', 'line'], { strictShift: false, idleMs: 5000 });
  const { container } = render(<TextView view={e.view()} mode="stop" />);
  // 60ch of a mono font is about 36em: the size follows the container's width, at most text-2xl
  expect((container.firstElementChild as HTMLElement).className).toContain('text-[length:clamp(1rem,calc(100cqw/36),1.5rem)]');
});
