import { expect, test } from 'vitest';
import { isFirstOfDay, localDate } from './days';

const t = new Date(2026, 11, 12, 15, 0).getTime();

test('localDate formats local time', () => {
  expect(localDate(t)).toBe('2026-12-12');
});

test('first unit of the day', () => {
  expect(isFirstOfDay(null, t)).toBe(true);
  expect(isFirstOfDay(new Date(2026, 11, 12, 8, 0).getTime(), t)).toBe(false);
  expect(isFirstOfDay(new Date(2026, 11, 11, 23, 0).getTime(), t)).toBe(true);
});
