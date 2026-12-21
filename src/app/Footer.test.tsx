import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { Footer } from './Footer';

test('one centered line: who made it, how, and where the privacy answer is', () => {
  render(<Footer onPrivacy={() => {}} />);
  const footer = screen.getByRole('contentinfo');
  expect(footer.textContent).toBe('© 2026 nosducoMade with  on a split keyboardPrivacy');
  expect(footer.className).toContain('justify-center');
  expect(screen.getByRole('img', { name: 'love' })).toBeTruthy();
  const author = screen.getByRole('link', { name: 'nosduco' });
  expect(author.getAttribute('href')).toBe('https://github.com/nosduco');
  expect(author.getAttribute('target')).toBe('_blank');
  expect(author.getAttribute('rel')).toContain('noopener');
  expect(screen.getByRole('link', { name: 'Privacy' }).getAttribute('href')).toBe('/about#privacy');
});

test('Privacy opens in the app, and a click for a new tab is left to the browser', () => {
  const onPrivacy = vi.fn();
  render(<Footer onPrivacy={onPrivacy} />);
  const link = screen.getByRole('link', { name: 'Privacy' });
  expect(link.getAttribute('target')).toBeNull();
  const click = createEvent.click(link);
  fireEvent(link, click);
  expect(click.defaultPrevented).toBe(true);
  expect(onPrivacy).toHaveBeenCalledTimes(1);
  // jsdom cannot open a tab, so stop it after the handler has had its say
  link.addEventListener('click', (e) => e.preventDefault(), { once: true });
  fireEvent.click(link, { ctrlKey: true });
  expect(onPrivacy).toHaveBeenCalledTimes(1);
});

test('without a way to open it in the app, Privacy opens a new tab', () => {
  render(<Footer />);
  const link = screen.getByRole('link', { name: 'Privacy' });
  expect(link.getAttribute('target')).toBe('_blank');
  expect(link.getAttribute('rel')).toContain('noopener');
});

test('links let go of focus when clicked, so a later key never opens them again', () => {
  render(<Footer onPrivacy={() => {}} />);
  for (const name of ['nosduco', 'Privacy']) {
    const link = screen.getByRole('link', { name });
    link.addEventListener('click', (e) => e.preventDefault(), { once: true });
    link.focus();
    fireEvent.click(link);
    expect(document.activeElement).not.toBe(link);
  }
});
