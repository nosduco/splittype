import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { DailyBar } from './DailyBar';

test('daily bar shows minutes vs target and the done message', () => {
  const { rerender } = render(<DailyBar days={[{ date: '2026-12-13', activeMs: 12 * 60000 }]} targetMin={20} today="2026-12-13" />);
  expect(screen.getByText(/12 \/ 20 min/)).toBeTruthy();
  expect(screen.queryByText(/Daily target reached/)).toBeNull();
  rerender(<DailyBar days={[{ date: '2026-12-13', activeMs: 20 * 60000 }]} targetMin={20} today="2026-12-13" />);
  expect(screen.getByText('Daily target reached.')).toBeTruthy();
});

test('the header shows today only: minutes, a progress bar, no calendar', () => {
  const { container } = render(<DailyBar days={[{ date: '2026-12-12', activeMs: 30 * 60000 }, { date: '2026-12-13', activeMs: 12 * 60000 }]} targetMin={20} today="2026-12-13" />);
  expect(screen.getByText('Today 12 / 20 min')).toBeTruthy();
  const bar = screen.getByRole('progressbar');
  expect(bar.getAttribute('aria-valuenow')).toBe('12');
  expect(bar.getAttribute('aria-valuemax')).toBe('20');
  expect(container.querySelector('[data-day]')).toBeNull();
});
