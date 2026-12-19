import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import type { Catalog } from '../board/catalog';
import { fixtureCatalog } from '../test/catalog';
import { parseQmkInfo, profileFromQmk } from '../board/qmk';
import qmkLotusJson from '../test/fixtures/qmk-lotus58.json';
import type { HidAccess } from './KeymapContext';
import { lotusProfile } from '../board/profile';
import { saveProfile } from '../board/profileStore';
import { openRepo } from '../db/repo';
import { fixtureDef, fixtureKeymap } from '../test/board';
import { App } from './App';
import { LAYOUT_NOT_US } from './SettingsCog';
import { IMPORT_DONE } from '../settings/SettingsScreen';

test('a fresh install shows setup instead of practice', async () => {
  render(<App dbName="app-fresh" catalog={fixtureCatalog()} />);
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

test('Skip on a fresh install opens practice on the standard keyboard', async () => {
  render(<App dbName="app-skip" catalog={fixtureCatalog()} />);
  fireEvent.click(await screen.findByText('Skip: use a standard keyboard'));
  expect(await screen.findByText('Board: Standard keyboard')).toBeTruthy();
  expect(screen.getByText('Endless')).toBeTruthy();
});

test('a saved board loads without touching the catalog', async () => {
  const repo = await openRepo('app-no-catalog');
  await saveProfile(repo, { ...lotusProfile(fixtureKeymap, fixtureDef), id: 'm2', name: 'Mine', source: 'manual' });
  const spy: Catalog = { list: vi.fn(), usb: vi.fn(), board: vi.fn() };
  render(<App dbName="app-no-catalog" catalog={spy} />);
  expect(await screen.findByText('Board: Mine')).toBeTruthy();
  expect(spy.list).not.toHaveBeenCalled();
  expect(spy.usb).not.toHaveBeenCalled();
  expect(spy.board).not.toHaveBeenCalled();
});

test('Set up again then Cancel keeps the standard keyboard', async () => {
  render(<App dbName="app-again" catalog={fixtureCatalog()} />);
  fireEvent.click(await screen.findByText('Skip: use a standard keyboard'));
  await screen.findByText('Board: Standard keyboard');
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  fireEvent.click(await screen.findByText('Set up again'));
  expect(await screen.findByLabelText('Find your board')).toBeTruthy();
  fireEvent.click(screen.getByText('Cancel'));
  // the header and the Settings page both name it
  expect((await screen.findAllByText('Board: Standard keyboard')).length).toBeGreaterThan(0);
  expect(screen.queryByLabelText('Find your board')).toBeNull();
});

test('the header names a VIA board and its read time', async () => {
  const repo = await openRepo('app-via');
  await saveProfile(repo, profileFromQmk(parseQmkInfo('tweetydabird/lotus58', qmkLotusJson), 'LAYOUT', fixtureKeymap, true, { vendorId: 0xfeed, productId: 0x23b0 }));
  const hid: HidAccess = {
    available: true,
    connect: () => Promise.reject(new Error('not used')),
    reconnect: async () => null,
    refreshVia: async () => fixtureKeymap,
    layoutTrusted: async () => true,
  };
  render(<App dbName="app-via" hid={hid} catalog={fixtureCatalog()} />);
  expect(await screen.findByText(/^Board: Lotus 58 Glow \(read .+\)$/)).toBeTruthy();
});

test('a board whose layout is not US says coaching is off', async () => {
  const repo = await openRepo('app-not-us');
  await saveProfile(repo, { ...lotusProfile(fixtureKeymap, fixtureDef), id: 'mine', source: 'manual', name: 'Mine', layoutTrusted: false });
  render(<App dbName="app-not-us" catalog={fixtureCatalog()} />);
  expect(await screen.findByText(LAYOUT_NOT_US)).toBeTruthy();
});

test('practice opens on Lessons, the first tab', async () => {
  render(<App dbName="app-tabs-first" catalog={fixtureCatalog()} />);
  fireEvent.click(await screen.findByText('Skip: use a standard keyboard'));
  await screen.findByText('Board: Standard keyboard');
  const tabs = screen.getAllByRole('button').filter((b) => b.closest('nav'));
  expect(tabs.map((b) => b.textContent)).toEqual(['Lessons', 'Endless', 'Stats']);
  expect(screen.getByText('Lessons').getAttribute('aria-current')).toBe('page');
});

test('the last tab used opens next time', async () => {
  const first = render(<App dbName="app-tabs-remember" catalog={fixtureCatalog()} />);
  fireEvent.click(await screen.findByText('Skip: use a standard keyboard'));
  await screen.findByText('Board: Standard keyboard');
  fireEvent.click(screen.getByText('Endless'));
  expect(screen.getByText('Endless').getAttribute('aria-current')).toBe('page');
  const repo = await openRepo('app-tabs-remember');
  await waitFor(async () => expect(await repo.getKv('tab')).toBe('endless'));
  first.unmount();
  render(<App dbName="app-tabs-remember" catalog={fixtureCatalog()} />);
  await screen.findByText('Board: Standard keyboard');
  expect(screen.getByText('Endless').getAttribute('aria-current')).toBe('page');
});

test('the cog opens Settings and is marked current', async () => {
  render(<App dbName="app-cog" catalog={fixtureCatalog()} />);
  fireEvent.click(await screen.findByText('Skip: use a standard keyboard'));
  await screen.findByText('Board: Standard keyboard');
  const cog = screen.getByRole('button', { name: 'Settings' });
  fireEvent.click(cog);
  expect(await screen.findByText('Set up again')).toBeTruthy();
  expect(cog.getAttribute('aria-current')).toBe('page');
  const tabs = screen.getAllByRole('button').filter((b) => b.closest('nav'));
  expect(tabs.filter((b) => b.getAttribute('aria-current'))).toEqual([]);
});

test('a saved settings tab reopens Settings', async () => {
  const repo = await openRepo('app-cog-saved');
  await saveProfile(repo, { ...lotusProfile(fixtureKeymap, fixtureDef), id: 'm3', name: 'Mine', source: 'manual' });
  await repo.setKv('tab', 'settings');
  render(<App dbName="app-cog-saved" catalog={fixtureCatalog()} />);
  expect(await screen.findByText('Set up again')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Settings' }).getAttribute('aria-current')).toBe('page');
});

test('the header has no Connect board button', async () => {
  const repo = await openRepo('app-no-connect');
  await saveProfile(repo, profileFromQmk(parseQmkInfo('tweetydabird/lotus58', qmkLotusJson), 'LAYOUT', fixtureKeymap, true, { vendorId: 0xfeed, productId: 0x23b0 }));
  const hid: HidAccess = {
    available: true,
    connect: () => Promise.reject(new Error('not used')),
    reconnect: async () => null,
    refreshVia: async () => fixtureKeymap,
    layoutTrusted: async () => true,
  };
  render(<App dbName="app-no-connect" hid={hid} catalog={fixtureCatalog()} />);
  await screen.findByText(/^Board: Lotus 58 Glow/);
  expect(screen.queryByText('Connect board')).toBeNull();
});

test('importing a file shows its settings', async () => {
  render(<App dbName="app-import" catalog={fixtureCatalog()} />);
  fireEvent.click(await screen.findByText('Skip: use a standard keyboard'));
  await screen.findByText('Board: Standard keyboard');
  const same = await openRepo('app-import');
  const data = await same.exportAll();
  const text = JSON.stringify({
    ...data,
    kv: [...data.kv.filter((r) => (r as { key: string }).key !== 'settings'), { key: 'settings', value: { dailyTargetMin: 45 } }],
  });
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  fireEvent.change(await screen.findByLabelText('Import file'), { target: { files: [new File([text], 'export.json')] } });
  fireEvent.click(await screen.findByRole('button', { name: 'Replace' }));
  expect(await screen.findByText(/\/ 45 min/)).toBeTruthy();
  // it lands on Settings, saying the import happened
  expect(await screen.findByText(IMPORT_DONE)).toBeTruthy();
});
