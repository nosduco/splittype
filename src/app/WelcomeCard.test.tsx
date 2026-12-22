import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../settings/settings';
import { WelcomeCard } from './WelcomeCard';

const show = (settings = DEFAULT_SETTINGS, homeKeys: string[] = ['f', 'j']) => {
  const onClose = vi.fn();
  const onAbout = vi.fn();
  const onOpenAll = vi.fn();
  const r = render(<WelcomeCard settings={settings} homeKeys={homeKeys} onClose={onClose} onOpenAll={onOpenAll} onAbout={onAbout} />);
  return { onClose, onAbout, onOpenAll, ...r };
};

test('says how lessons work', () => {
  show();
  const card = screen.getByRole('dialog', { name: 'How lessons work' });
  expect(card.getAttribute('aria-modal')).toBe('true');
  const text = card.textContent;
  expect(text).toContain(
    'You start on the home row. New keys unlock two at a time once you know the ones you have (35 wpm, 95% accuracy).',
  );
  expect(text).toContain('A wrong key stops you: retype the word from its start.');
  expect(text).toContain('Keep your eyes on the text. The board is a hint, and it fades as you learn.');
  expect(text).toContain('Free practice and tests are in the Typing tab.');
  expect(text).toContain('More any time under ? (How it works).');
});

test('follows the settings', () => {
  show({ ...DEFAULT_SETTINGS, targetWpm: 40, targetAccuracy: 0.9, restartWordOnError: false });
  const text = screen.getByRole('dialog').textContent;
  expect(text).toContain('(40 wpm, 90% accuracy)');
  expect(text).toContain('A wrong key stops you until you type the right one.');
  expect(text).not.toContain('retype the word');
});

test('Got it has focus and closes', () => {
  const { onClose } = show();
  const button = screen.getByRole('button', { name: 'Got it' });
  expect(document.activeElement).toBe(button);
  fireEvent.click(button);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('Escape closes', () => {
  const { onClose } = show();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('How it works opens the page', () => {
  const { onAbout, onClose } = show();
  const link = screen.getByRole('link', { name: 'How it works' });
  expect(link.getAttribute('href')).toBe('/about');
  fireEvent.click(link);
  expect(onAbout).toHaveBeenCalledTimes(1);
  expect(onClose).not.toHaveBeenCalled();
});

test('no em dashes', () => {
  const { container } = show();
  expect(container.textContent).not.toContain('—');
});

test('says where the hands rest, on the keys of this board', () => {
  const { unmount } = show();
  expect(screen.getByRole('dialog').textContent).toContain('Rest your index fingers on F and J, and come back there after every reach.');
  unmount();
  show(DEFAULT_SETTINGS, ['t', 'n']);
  expect(screen.getByRole('dialog').textContent).toContain('Rest your index fingers on T and N,');
});

test('a board without two home keys gets no line about them', () => {
  show(DEFAULT_SETTINGS, []);
  expect(screen.getByRole('dialog').textContent).not.toContain('Rest your index fingers');
});

test('someone who touch types can have every other key open after the home row', () => {
  const { onOpenAll, onClose } = show();
  expect(screen.getByRole('dialog').textContent).toContain('Already touch type? The other keys can all open right after the home row.');
  fireEvent.click(screen.getByRole('button', { name: 'I already touch type' }));
  expect(onOpenAll).toHaveBeenCalledTimes(1);
  expect(onClose).not.toHaveBeenCalled();
});
