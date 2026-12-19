import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { openRepo } from '../db/repo';
import { KeymapContext, type KeymapContextValue } from '../app/KeymapContext';
import { keymapValue } from '../test/board';
import { SettingsScreen } from './SettingsScreen';
import { LAYOUT_NOT_US } from '../app/SettingsCog';

test('settings save and export', async () => {
  const repo = await openRepo('settings-0');
  const onChange = vi.fn();
  const download = vi.fn();
  render(
    <KeymapContext.Provider value={keymapValue()}>
      <SettingsScreen repo={repo} settings={await repo.loadSettings()} onChange={onChange} download={download} onSetUpAgain={() => {}} />
    </KeymapContext.Provider>,
  );

  await act(async () => {
    fireEvent.change(screen.getByLabelText(/Chunk size/), { target: { value: '50' } });
  });
  expect((await repo.loadSettings()).chunkWords).toBe(50);
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ chunkWords: 50 }));

  await act(async () => {
    fireEvent.change(screen.getByLabelText(/Chunk size/), { target: { value: '0' } });
  });
  expect((await repo.loadSettings()).chunkWords).toBe(50);

  await act(async () => {
    fireEvent.click(screen.getByLabelText(/Show the board/));
  });
  expect((await repo.loadSettings()).boardVisible).toBe(false);

  expect((await repo.loadSettings()).restartWordOnError).toBe(true);
  await act(async () => {
    fireEvent.click(screen.getByLabelText(/Retype the word after a mistake/));
  });
  expect((await repo.loadSettings()).restartWordOnError).toBe(false);

  expect((await repo.loadSettings()).fatigueWarning).toBe(false);
  await act(async () => {
    fireEvent.click(screen.getByLabelText(/Fatigue warning/));
  });
  expect((await repo.loadSettings()).fatigueWarning).toBe(true);

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Export data' }));
  });
  await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
  const [name, text] = download.mock.calls[0];
  expect(name).toMatch(/^splittype-export-\d{4}-\d{2}-\d{2}\.json$/);
  expect(Object.keys(JSON.parse(text)).sort()).toEqual(['chunks', 'days', 'keyStats', 'kv', 'lines', 'strokes', 'tests']);
});

test('the Board section shows the board and Set up again', async () => {
  const repo = await openRepo('settings-board');
  const onSetUpAgain = vi.fn();
  const base = keymapValue();
  const value: KeymapContextValue = { ...base, hidAvailable: true, profile: { ...base.profile!, name: 'My Corne', source: 'manual' } };
  render(
    <KeymapContext.Provider value={value}>
      <SettingsScreen repo={repo} settings={await repo.loadSettings()} onChange={() => {}} onSetUpAgain={onSetUpAgain} />
    </KeymapContext.Provider>,
  );
  expect(screen.getByText('Board: My Corne')).toBeTruthy();
  expect(screen.getByText('Set up by hand')).toBeTruthy();
  expect(screen.getByText('Changed your keymap? Set up again so the coaching matches.')).toBeTruthy();
  expect(screen.getByText('Connect board')).toBeTruthy();
  fireEvent.click(screen.getByText('Set up again'));
  expect(onSetUpAgain).toHaveBeenCalled();
});

test('a Vial board does not show the manual keymap note', async () => {
  const repo = await openRepo('settings-board-2');
  render(
    <KeymapContext.Provider value={keymapValue()}>
      <SettingsScreen repo={repo} settings={await repo.loadSettings()} onChange={() => {}} onSetUpAgain={() => {}} />
    </KeymapContext.Provider>,
  );
  expect(screen.getByText('Board: Lotus 58')).toBeTruthy();
  expect(screen.queryByText('Changed your keymap? Set up again so the coaching matches.')).toBeNull();
  expect(screen.queryByText('Connect board')).toBeNull();
});

test('a VIA board is labelled VIA', async () => {
  const repo = await openRepo('settings-board-via');
  const base = keymapValue();
  const value: KeymapContextValue = { ...base, profile: { ...base.profile!, name: 'Lotus 58 Glow', source: 'via' } };
  render(
    <KeymapContext.Provider value={value}>
      <SettingsScreen repo={repo} settings={await repo.loadSettings()} onChange={() => {}} onSetUpAgain={() => {}} />
    </KeymapContext.Provider>,
  );
  expect(screen.getByText('VIA')).toBeTruthy();
});

test('Board is the first section', async () => {
  const repo = await openRepo('settings-board-first');
  const { container } = render(
    <KeymapContext.Provider value={keymapValue()}>
      <SettingsScreen repo={repo} settings={await repo.loadSettings()} onChange={() => {}} onSetUpAgain={() => {}} />
    </KeymapContext.Provider>,
  );
  expect(container.querySelector('section h2')?.textContent).toBe('Board');
});

test('the Board section shows a board error and the layout warning', async () => {
  const repo = await openRepo('settings-board-warn');
  const base = keymapValue();
  const value: KeymapContextValue = { ...base, error: 'Board not found', profile: { ...base.profile!, layoutTrusted: false } };
  render(
    <KeymapContext.Provider value={value}>
      <SettingsScreen repo={repo} settings={await repo.loadSettings()} onChange={() => {}} onSetUpAgain={() => {}} />
    </KeymapContext.Provider>,
  );
  expect(screen.getByText('Board not found')).toBeTruthy();
  expect(screen.getByText(LAYOUT_NOT_US)).toBeTruthy();
});

test('Settings no longer lists the endless content options', async () => {
  const repo = await openRepo('settings-no-endless');
  render(
    <KeymapContext.Provider value={keymapValue()}>
      <SettingsScreen repo={repo} settings={await repo.loadSettings()} onChange={() => {}} onSetUpAgain={() => {}} />
    </KeymapContext.Provider>,
  );
  expect(screen.queryByText('Endless content')).toBeNull();
  expect(screen.queryByLabelText('Code snippets')).toBeNull();
});
