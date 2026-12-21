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
  expect(await screen.findByText('Reached 20 min')).toBeTruthy();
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

test('the board sits in the practice frame, under the space the words take elsewhere', async () => {
  const repo = await openRepo('stats-frame');
  const { container } = render(
    <KeymapContext.Provider value={keymapValue()}>
      <StatsScreen repo={repo} />
    </KeymapContext.Provider>,
  );
  const slot = (area: string) => container.querySelector<HTMLElement>(`[data-frame] > [data-slot="${area}"]`)!;
  // drawn at once: a board that waits for the stats would blink on every visit
  const keyboard = screen.getByRole('img', { name: 'keyboard' });
  expect(slot('main').contains(keyboard)).toBe(true);
  const words = slot('main').querySelector('[data-words-space]')!;
  expect(words.compareDocumentPosition(keyboard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(words.contains(await screen.findByLabelText('practiced days'))).toBe(true);
  expect(slot('panel').textContent).toMatch(/Per finger.*Confusion pairs/);
});
