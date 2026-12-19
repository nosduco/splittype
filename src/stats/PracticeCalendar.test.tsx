import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { PracticeCalendar } from './PracticeCalendar';

test('the calendar marks 8 weeks of days by practice, with a legend', () => {
  const { container } = render(
    <PracticeCalendar
      days={[
        { date: '2026-12-13', activeMs: 25 * 60000 },
        { date: '2026-12-12', activeMs: 5 * 60000 },
      ]}
      targetMin={20}
      today="2026-12-13"
    />,
  );
  const cells = [...container.querySelectorAll('[data-day]')];
  expect(cells).toHaveLength(56);
  expect(cells[55].getAttribute('data-day')).toBe('2026-12-13');
  expect(cells[55].getAttribute('data-level')).toBe('target');
  expect(cells[54].getAttribute('data-level')).toBe('some');
  expect(cells[53].getAttribute('data-level')).toBe('none');
  expect(screen.getByText('No practice')).toBeTruthy();
  expect(screen.getByText('Practiced')).toBeTruthy();
  expect(screen.getByText('Reached 20 min')).toBeTruthy();
});
