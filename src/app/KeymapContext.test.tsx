import 'fake-indexeddb/auto';
import { act, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { expect, test, vi } from 'vitest';
import crkbdJson from '../test/fixtures/vial-crkbd.json';
import type { VialDefinition } from '../board/kle';
import type { KeymapData } from '../board/keymap';
import { lotusProfile, type BoardProfile } from '../board/profile';
import { saveProfile } from '../board/profileStore';
import { standardKeyboard } from '../board/standard';
import { reconnectProfileBoard, connectAnyBoard, VialError, type VialRead } from '../board/vial';
import { openRepo, type Repo } from '../db/repo';
import { cloneKeymap, fixtureDef, fixtureKeymap } from '../test/board';
import { FakeDevice, LOTUS_UID, LOTUS_UID_HEX, LOTUS_XZ, lotusRead } from '../test/fakeHid';
import type { Catalog } from '../board/catalog';
import type { ViaDevice } from '../board/via';
import { parseQmkInfo, profileFromQmk } from '../board/qmk';
import qmkLotusJson from '../test/fixtures/qmk-lotus58.json';
import { deadCatalog, fixtureCatalog } from '../test/catalog';
import { KeymapProvider, useKeymap, type HidAccess } from './KeymapContext';

let dbn = 0;

function Probe() {
  const k = useKeymap();
  return (
    <div>
      <span data-testid="source">{k.source}</span>
      <span data-testid="version">{k.version}</span>
      <span data-testid="error">{k.error ?? ''}</span>
      <span data-testid="keys">{k.board.keys.map((key) => key.id).join(' ')}</span>
      <span data-testid="setup">{k.loaded ? String(k.needsSetup) : 'loading'}</span>
      <span data-testid="profile">{k.profile?.id ?? ''}</span>
      <span data-testid="trusted">{String(k.profile?.layoutTrusted ?? '')}</span>
      <span data-testid="off">{[...k.board.off].join('')}</span>
      <span data-testid="uid">{k.profile?.vial?.uid ?? ''}</span>
      <span data-testid="via">{k.pendingVia ? `${k.pendingVia.match.kind}:${k.pendingVia.match.kind === 'choose' ? k.pendingVia.match.candidates.length : ''}` : ''}</span>
      <span data-testid="pending">{k.pendingSetup ? `${k.pendingSetup.source}:${k.pendingSetup.name}:${k.pendingSetup.layoutTrusted}` : ''}</span>
      <span data-testid="hid21">{(k.board.byId.get('2,1')?.layers[0] as { hid?: number } | undefined)?.hid ?? ''}</span>
      <button type="button" onClick={() => void k.saveProfile({ ...lotusProfile(remapped(), fixtureDef), id: 'mine', source: 'manual' })}>
        save
      </button>
      <button type="button" onClick={() => void k.connect()}>
        connect
      </button>
      <button type="button" onClick={() => void k.connect({ inSetup: true })}>
        connect in setup
      </button>
      <button type="button" onClick={() => void k.skipSetup()}>
        skip
      </button>
    </div>
  );
}

const remapped = (): KeymapData => {
  const d = cloneKeymap();
  d.layers[0][2][1] = 0x14;
  return d;
};

const crkbdRead: VialRead = {
  vendorId: 0x4653,
  productId: 1,
  uid: 'c0ffee',
  definition: crkbdJson as unknown as VialDefinition,
  keymap: { rows: 8, cols: 6, layoutOptions: 0, layers: [Array.from({ length: 8 }, () => new Array<number>(6).fill(0x04))] },
};

function hid(overrides: Partial<HidAccess> = {}): HidAccess {
  return {
    available: true,
    reconnect: async () => null,
    refreshVia: async () => null,
    connect: async () => ({ kind: 'vial', read: crkbdRead }),
    layoutTrusted: async () => true,
    ...overrides,
  };
}

/** A database with a Lotus saved, its uid not read yet. */
async function lotusUser(): Promise<Repo> {
  const repo = await openRepo(`km-${dbn++}`);
  await saveProfile(repo, lotusProfile(fixtureKeymap, fixtureDef));
  return repo;
}

const renderWith = (repo: Repo, access: HidAccess, catalog: Catalog = fixtureCatalog()) =>
  render(
    <KeymapProvider repo={repo} hid={access} catalog={catalog}>
      <Probe />
    </KeymapProvider>,
  );

test('a board read on load replaces the keymap and is saved', async () => {
  const repo = await lotusUser();
  renderWith(repo, hid({ reconnect: async () => lotusRead(remapped()) }));
  await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('device'));
  // one for the saved board, one for the read
  expect(screen.getByTestId('version').textContent).toBe('2');
  expect(screen.getByTestId('hid21').textContent).toBe(String(0x14));
  await waitFor(async () => expect((await repo.getKv<BoardProfile>('boardProfile'))?.keys.find((k) => k.id === '2,1')?.layers[0]).toBe(0x14));
});

test('the same keymap read again keeps the version, so screens are not rebuilt', async () => {
  const repo = await lotusUser();
  renderWith(repo, hid({ reconnect: async () => lotusRead(remapped()), connect: async () => ({ kind: 'vial', read: lotusRead(remapped()) }) }));
  await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('device'));
  await act(async () => screen.getByText('connect').click());
  expect(screen.getByTestId('version').textContent).toBe('2');
  expect(screen.getByTestId('pending').textContent).toBe('');
});

test('the Lotus profile takes the connected Lotus uid without a prompt', async () => {
  const repo = await lotusUser();
  renderWith(repo, hid({ reconnect: async () => lotusRead() }));
  await waitFor(() => expect(screen.getByTestId('uid').textContent).toBe(LOTUS_UID_HEX));
  expect(screen.getByTestId('profile').textContent).toBe('lotus58');
  expect(screen.getByTestId('pending').textContent).toBe('');
  await waitFor(async () => expect((await repo.getKv<BoardProfile>('boardProfile'))?.vial?.uid).toBe(LOTUS_UID_HEX));
});

test('connect turns any Vial board into a profile at the fingers step', async () => {
  const repo = await openRepo(`km-${dbn++}`);
  renderWith(repo, hid());
  await waitFor(() => expect(screen.getByTestId('setup').textContent).toBe('true'));
  await act(async () => screen.getByText('connect').click());
  expect(screen.getByTestId('pending').textContent).toBe('vial:Crkbd:true');
  // nothing is saved until the fingers are confirmed
  expect(await repo.getKv('boardProfile')).toBeUndefined();
  expect(screen.getByTestId('setup').textContent).toBe('true');
});

test('a non-US layout map saves layoutTrusted false', async () => {
  const repo = await openRepo(`km-${dbn++}`);
  renderWith(repo, hid({ layoutTrusted: async () => false }));
  await waitFor(() => expect(screen.getByTestId('setup').textContent).toBe('true'));
  await act(async () => screen.getByText('connect').click());
  expect(screen.getByTestId('pending').textContent).toBe('vial:Crkbd:false');
});

test('a failed read leaves the current profile untouched and shows the message', async () => {
  for (const err of [
    new VialError('via-only', 'This board uses VIA, not Vial. Set it up by shape instead.'),
    new VialError('timeout', 'The board stopped answering while it was being read.'),
  ]) {
    const repo = await lotusUser();
    const { unmount } = renderWith(
      repo,
      hid({
        connect: async () => {
          throw err;
        },
      }),
    );
    await waitFor(() => expect(screen.getByTestId('profile').textContent).toBe('lotus58'));
    await act(async () => screen.getByText('connect').click());
    await waitFor(() => expect(screen.getByTestId('error').textContent).toBe(err.message));
    expect(screen.getByTestId('profile').textContent).toBe('lotus58');
    expect(screen.getByTestId('pending').textContent).toBe('');
    expect(screen.getByTestId('version').textContent).toBe('1');
    unmount();
  }
});

test('a fresh database needs setup', async () => {
  const repo = await openRepo(`km-${dbn++}`);
  const reconnect = vi.fn(async () => null);
  renderWith(repo, hid({ reconnect }));
  await waitFor(() => expect(screen.getByTestId('setup').textContent).toBe('true'));
  expect(reconnect).not.toHaveBeenCalled();
});

test('until a board is saved the board is the standard keyboard', async () => {
  renderWith(await openRepo(`km-${dbn++}`), hid());
  await waitFor(() => expect(screen.getByTestId('setup').textContent).toBe('true'));
  expect(screen.getByTestId('keys').textContent).toBe(standardKeyboard(true).keys.map((k) => k.id).join(' '));
});

test('saving a profile switches the board and bumps the version', async () => {
  const repo = await openRepo(`km-${dbn++}`);
  renderWith(repo, hid({ available: false }));
  await waitFor(() => expect(screen.getByTestId('setup').textContent).toBe('true'));
  await act(async () => screen.getByText('save').click());
  await waitFor(() => expect(screen.getByTestId('setup').textContent).toBe('false'));
  expect(screen.getByTestId('profile').textContent).toBe('mine');
  expect(screen.getByTestId('hid21').textContent).toBe(String(0x14));
  expect(screen.getByTestId('version').textContent).toBe('1');
  await waitFor(async () => expect((await repo.getKv<{ id: string }>('boardProfile'))?.id).toBe('mine'));
});

test('under StrictMode the background reconnect still reads the board', async () => {
  const dev = new FakeDevice();
  dev.vial = { protocol: 6, uid: LOTUS_UID, xz: LOTUS_XZ };
  vi.stubGlobal('navigator', { hid: { getDevices: async () => [dev] } });
  try {
    const repo = await lotusUser();
    render(
      <StrictMode>
        <KeymapProvider repo={repo} hid={hid({ reconnect: reconnectProfileBoard, connect: connectAnyBoard })}>
          <Probe />
        </KeymapProvider>
      </StrictMode>,
    );
    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('device'));
    expect(screen.getByTestId('uid').textContent).toBe(LOTUS_UID_HEX);
  } finally {
    vi.unstubAllGlobals();
  }
});

test('Skip saves the standard keyboard', async () => {
  const repo = await openRepo(`km-${dbn++}`);
  renderWith(repo, hid({ layoutTrusted: async () => false }));
  await waitFor(() => expect(screen.getByTestId('setup').textContent).toBe('true'));
  await act(async () => screen.getByText('skip').click());
  await waitFor(() => expect(screen.getByTestId('setup').textContent).toBe('false'));
  expect(screen.getByTestId('profile').textContent).toBe('standard');
  const saved = await repo.getKv<BoardProfile>('boardProfile');
  expect(saved?.id).toBe('standard');
  expect(saved?.layoutTrusted).toBe(false);
});

const lotusVia: ViaDevice = { vendorId: 0xfeed, productId: 0x23b0, productName: 'Lotus 58 Glow VIAL', readKeymap: async () => fixtureKeymap };

test('a VIA board waits in pendingVia', async () => {
  const repo = await lotusUser();
  renderWith(repo, hid({ connect: async () => ({ kind: 'via', device: lotusVia }) }));
  await waitFor(() => expect(screen.getByTestId('profile').textContent).toBe('lotus58'));
  await act(async () => screen.getByText('connect').click());
  await waitFor(() => expect(screen.getByTestId('via').textContent).toBe('choose:4'));
  expect(screen.getByTestId('error').textContent).toBe('');
});

test('a VIA board with the catalog down shows the error', async () => {
  const repo = await lotusUser();
  renderWith(repo, hid({ connect: async () => ({ kind: 'via', device: lotusVia }) }), deadCatalog());
  await waitFor(() => expect(screen.getByTestId('profile').textContent).toBe('lotus58'));
  await act(async () => screen.getByText('connect').click());
  await waitFor(() => expect(screen.getByTestId('error').textContent).toBe('Could not reach the QMK catalog to draw this board. Pick a shape instead.'));
  expect(screen.getByTestId('via').textContent).toBe('');
});

/** A database with a VIA Lotus saved, keymap as first read. */
async function viaUser(): Promise<Repo> {
  const repo = await openRepo(`km-${dbn++}`);
  const board = parseQmkInfo('tweetydabird/lotus58', qmkLotusJson);
  await repo.setKv('boardProfile', profileFromQmk(board, 'LAYOUT', fixtureKeymap, true, { vendorId: 0xfeed, productId: 0x23b0 }));
  return repo;
}

/** Key 2,1 and the Q key trade places, so every letter is still on the board. */
const swapped = (): KeymapData => {
  const d = cloneKeymap();
  const base = d.layers[0];
  const q = base.flatMap((row, r) => row.map((code, c) => [r, c, code])).find(([, , code]) => code === 0x14)!;
  base[q[0]][q[1]] = base[2][1];
  base[2][1] = 0x14;
  return d;
};

test('a VIA board refreshes its keymap on load', async () => {
  const repo = await viaUser();
  renderWith(repo, hid({ refreshVia: async () => swapped() }));
  await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('device'));
  expect(screen.getByTestId('hid21').textContent).toBe(String(0x14));
  await waitFor(async () => expect((await repo.getKv<BoardProfile>('boardProfile'))?.keys.find((k) => k.id === '2,1')?.layers[0]).toBe(0x14));
});

test('a refresh without the letters keeps the saved board', async () => {
  const repo = await viaUser();
  const empty = cloneKeymap();
  empty.layers = empty.layers.map((l) => l.map((row) => row.map(() => 0)));
  const refreshVia = vi.fn(async () => empty);
  renderWith(repo, hid({ refreshVia }));
  await waitFor(() => expect(refreshVia).toHaveBeenCalled());
  await act(async () => {});
  expect(screen.getByTestId('source').textContent).not.toBe('device');
  expect(screen.getByTestId('hid21').textContent).toBe(String(fixtureKeymap.layers[0][2][1]));
  expect(screen.getByTestId('error').textContent).toBe('');
});

test("connecting the saved VIA board again refreshes it in place", async () => {
  const repo = await viaUser();
  // a dead catalog proves the refresh never asks QMK
  renderWith(repo, hid({ connect: async () => ({ kind: 'via', device: { ...lotusVia, readKeymap: async () => swapped() } }) }), deadCatalog());
  await waitFor(() => expect(screen.getByTestId('profile').textContent).toMatch(/^via-/));
  await act(async () => screen.getByText('connect').click());
  await waitFor(() => expect(screen.getByTestId('hid21').textContent).toBe(String(0x14)));
  expect(screen.getByTestId('source').textContent).toBe('device');
  expect(screen.getByTestId('via').textContent).toBe('');
  expect(screen.getByTestId('error').textContent).toBe('');
});


test('a letter typing another letter in practice marks the layout as not US, once', async () => {
  const repo = await lotusUser();
  renderWith(repo, hid({}));
  await waitFor(() => expect(screen.getByTestId('trusted').textContent).toBe('true'));
  await act(async () => {}); // the key listener attaches just after the page shows it
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', key: 'a' }));
  });
  expect(screen.getByTestId('trusted').textContent).toBe('true');
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', key: 'a' }));
  });
  expect(screen.getByTestId('trusted').textContent).toBe('false');
  await waitFor(async () => expect((await repo.getKv<BoardProfile>('boardProfile'))?.layoutTrusted).toBe(false));
});

test('trust comes back when the key that was wrong types its own letter', async () => {
  const repo = await lotusUser();
  renderWith(repo, hid({}));
  await waitFor(() => expect(screen.getByTestId('trusted').textContent).toBe('true'));
  await act(async () => {});
  const down = (code: string, key: string, mods: KeyboardEventInit = {}) =>
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code, key, ...mods }));
    });
  // Option+O on a Mac says nothing about the layout
  down('KeyO', 'ø', { altKey: true });
  expect(screen.getByTestId('trusted').textContent).toBe('true');
  // one key before switching back from Russian
  down('KeyA', 'ф');
  expect(screen.getByTestId('trusted').textContent).toBe('false');
  down('KeyA', 'a');
  expect(screen.getByTestId('trusted').textContent).toBe('true');
  await waitFor(async () => expect((await repo.getKv<BoardProfile>('boardProfile'))?.layoutTrusted).toBe(true));
});

test('a mark the computer has elsewhere is remembered over a reload that reads the board again', async () => {
  const repo = await lotusUser();
  const access = hid({ reconnect: async () => lotusRead() });
  const view = renderWith(repo, access);
  await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('device'));
  await act(async () => {});
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Semicolon', key: 'ö' }));
  });
  expect(screen.getByTestId('off').textContent).toBe(';:');
  expect(screen.getByTestId('trusted').textContent).toBe('true');
  await waitFor(async () => expect((await repo.getKv<BoardProfile>('boardProfile'))?.offChars).toEqual([';', ':']));
  view.unmount();
  renderWith(repo, access);
  await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('device'));
  expect(screen.getByTestId('off').textContent).toBe(';:');
});

test('an accent typed with a dead key does not rebuild the board', async () => {
  const repo = await lotusUser();
  renderWith(repo, hid({}));
  await waitFor(() => expect(screen.getByTestId('trusted').textContent).toBe('true'));
  await act(async () => {});
  const down = (code: string, key: string) =>
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code, key }));
    });
  down('Quote', 'Dead');
  const version = screen.getByTestId('version').textContent;
  down('KeyE', '\u00e9');
  down('KeyE', 'e');
  expect(screen.getByTestId('trusted').textContent).toBe('true');
  expect(screen.getByTestId('version').textContent).toBe(version);
});

test('during setup the own board goes through setup again instead of changing unseen', async () => {
  const vialRepo = await lotusUser();
  const first = renderWith(vialRepo, hid({ reconnect: async () => lotusRead(), connect: async () => ({ kind: 'vial', read: lotusRead() }) }));
  await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('device'));
  await act(async () => screen.getByText('connect in setup').click());
  expect(screen.getByTestId('pending').textContent).toMatch(/:Lotus.*:true$/);
  first.unmount();

  // a VIA board saved as not US is asked about its layout again
  const repo = await viaUser();
  const layoutTrusted = vi.fn(async () => true);
  renderWith(repo, hid({ layoutTrusted, connect: async () => ({ kind: 'via', device: lotusVia }) }));
  await waitFor(() => expect(screen.getByTestId('profile').textContent).toMatch(/^via-/));
  await act(async () => screen.getByText('connect in setup').click());
  await waitFor(() => expect(screen.getByTestId('via').textContent).toBe('choose:4'));
  expect(layoutTrusted).toHaveBeenCalled();
});
