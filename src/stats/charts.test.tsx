import { render } from '@testing-library/react';
import { expect, test } from 'vitest';
import { Bars, LineChart } from './charts';

// a date is 10 characters of 10px text: about 30 either side of its middle
const HALF_DATE = 30;
const dates = Array.from({ length: 30 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
const series = [{ label: 'net WPM', values: dates.map(() => 40), color: '#fff' }];

test.each([
  ['line chart', <LineChart labels={dates} series={series} />],
  ['bars', <Bars labels={dates} stacks={series} />],
])('%s: the last date fits inside the chart', (_, chart) => {
  const { container } = render(chart);
  const width = Number(container.querySelector('svg')!.getAttribute('viewBox')!.split(' ')[2]);
  const last = [...container.querySelectorAll('text')].find((t) => t.textContent === '2026-12-30')!;
  expect(Number(last.getAttribute('x')) + HALF_DATE).toBeLessThanOrEqual(width);
});

test('bars print rates with one decimal, not a tail of them', () => {
  const { container } = render(<Bars labels={['2026-12-01']} stacks={[{ label: 'reach miss', values: [100 / 30], color: '#fff' }]} />);
  expect(container.querySelector('text')?.textContent).toBe('3.3');
  expect(container.querySelector('title')?.textContent).toBe('2026-12-01: reach miss 3.3');
});
