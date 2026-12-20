import 'fake-indexeddb/auto';
import { render, screen, waitFor } from '@testing-library/react';
import { expect, test } from 'vitest';
import { KeymapContext } from '../app/KeymapContext';
import { openRepo } from '../db/repo';
import { keymapValue } from '../test/board';
import { StatsScreen } from './StatsScreen';

test('stats screen renders its sections and the honesty line on an empty history', async () => {
  const repo = await openRepo('stats-0');
  render(
    <KeymapContext.Provider value={keymapValue()}>
      <StatsScreen repo={repo} />
    </KeymapContext.Provider>,
  );
  expect(screen.getByText('Inferred from which key landed. The app cannot see your fingers.')).toBeTruthy();
  await waitFor(() => expect(screen.getByText(/Per finger/)).toBeTruthy());
  expect(screen.getByText(/Confusion pairs/)).toBeTruthy();
});

test('stats screen shows the days practiced calendar', async () => {
  const repo = await openRepo('stats-days');
  render(
    <KeymapContext.Provider value={keymapValue()}>
      <StatsScreen repo={repo} targetMin={20} />
    </KeymapContext.Provider>,
  );
  expect(await screen.findByText('Days practiced')).toBeTruthy();
  expect(screen.getByText('Reached 20 min')).toBeTruthy();
});

test('no loading text flashes while the stats load', async () => {
  const repo = await openRepo('stats-loading');
  render(
    <KeymapContext.Provider value={keymapValue()}>
      <StatsScreen repo={repo} />
    </KeymapContext.Provider>,
  );
  expect(screen.queryByText(/Loading/)).toBeNull();
  await waitFor(() => expect(screen.getByText(/Per finger/)).toBeTruthy());
});
