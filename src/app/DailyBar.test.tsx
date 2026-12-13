import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { DailyBar } from './DailyBar';

test('daily bar shows minutes vs target and the done message', () => {
  const { rerender } = render(<DailyBar days={[{ date: '2026-12-13', activeMs: 12 * 60000 }]} targetMin={20} today="2026-12-13" />);
  expect(screen.getByText(/12 \/ 20 min/)).toBeTruthy();
  expect(screen.queryByText(/Daily target reached/)).toBeNull();
  rerender(<DailyBar days={[{ date: '2026-12-13', activeMs: 20 * 60000 }]} targetMin={20} today="2026-12-13" />);
  expect(screen.getByText(/Daily target reached/)).toBeTruthy();
});
