import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { openRepo } from '../db/repo';
import { SettingsScreen } from './SettingsScreen';

test('settings save and export', async () => {
  const repo = await openRepo('settings-0');
  const onChange = vi.fn();
  const download = vi.fn();
  render(<SettingsScreen repo={repo} settings={await repo.loadSettings()} onChange={onChange} download={download} />);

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
  expect(Object.keys(JSON.parse(text)).sort()).toEqual(['chunks', 'days', 'keyStats', 'kv', 'lines', 'strokes']);
});
