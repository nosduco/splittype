import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { AboutPage } from './AboutPage';
import { ABOUT_TITLE, HOME_TITLE } from './pages';

test('the page has its sections in order', () => {
  render(<AboutPage onStart={() => {}} />);
  expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual([
    'How splittype works',
    'Why I made it',
    "What's different",
    'How lessons work',
    "Why it's built this way",
    'Typing',
    'Questions',
  ]);
});

test('the page opens with what splittype is', () => {
  const { container } = render(<AboutPage onStart={() => {}} />);
  expect(container.querySelector('header p')?.textContent).toBe(
    'splittype is a typing trainer for split keyboards. It shows your own board on screen and teaches the keys a few at a time.',
  );
});

test('lessons say plainly that the weakest key comes up most', () => {
  render(<AboutPage onStart={() => {}} />);
  expect(screen.getByText('Each line uses your weakest key more than the others.')).toBeTruthy();
});

test('the copy has no em dashes', () => {
  const { container } = render(<AboutPage onStart={() => {}} />);
  expect(container.textContent).not.toContain('—');
});

test('the title is set while open and the home title comes back after', () => {
  // a direct visit to /about loads about.html, which already carries the page's own title
  document.title = ABOUT_TITLE;
  const { unmount } = render(<AboutPage onStart={() => {}} />);
  expect(document.title).toBe(ABOUT_TITLE);
  unmount();
  expect(document.title).toBe(HOME_TITLE);
});

test('Start practicing calls onStart', () => {
  const onStart = vi.fn();
  render(<AboutPage onStart={onStart} />);
  fireEvent.click(screen.getByRole('button', { name: 'Start practicing' }));
  expect(onStart).toHaveBeenCalledTimes(1);
});

test('the data answer says what the site sends', () => {
  const { container } = render(<AboutPage onStart={() => {}} />);
  expect(container.textContent).toContain(
    'Where is my data? Your practice data stays in this browser. There is no account, and nothing you type is uploaded. The site counts visits with Cloudflare Web Analytics, which sets no cookies. Export your data, or move it to another browser, from Settings.',
  );
  expect(container.textContent).not.toContain('nothing is uploaded');
});
