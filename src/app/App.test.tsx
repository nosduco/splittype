import 'fake-indexeddb/auto';
import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { lotusProfile } from '../board/profile';
import { saveProfile } from '../board/profileStore';
import { openRepo } from '../db/repo';
import { fixtureDef, fixtureKeymap } from '../test/board';
import { App } from './App';

test('a fresh install shows setup instead of practice', async () => {
  render(<App dbName="app-fresh" />);
  expect(await screen.findByText('Set up your board')).toBeTruthy();
  expect(screen.queryByText('Endless')).toBeNull();
});

test('a board set up by hand is named in the header, not as a bundled keymap', async () => {
  const repo = await openRepo('app-manual');
  await saveProfile(repo, { ...lotusProfile(fixtureKeymap, fixtureDef), id: 'm1', name: 'Columns, no number row', source: 'manual' });
  render(<App dbName="app-manual" />);
  expect(await screen.findByText('Board: Columns, no number row')).toBeTruthy();
  expect(screen.queryByText('Keymap: bundled snapshot')).toBeNull();
});
