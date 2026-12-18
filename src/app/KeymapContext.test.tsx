import 'fake-indexeddb/auto';
import { act, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { expect, test, vi } from 'vitest';
import { connectBoard, reconnectBoard } from '../board/webhid';
import { FakeDevice } from '../test/fakeHid';
import type { KeymapData } from '../board/keymap';
import { openRepo } from '../db/repo';
import { lotusProfile } from '../board/profile';
import { cloneKeymap, fixtureDef } from '../test/board';
import { KeymapProvider, useKeymap, type CachedKeymap } from './KeymapContext';

let dbn = 0;

function Probe() {
  const k = useKeymap();
  return (
    <div>
      <span data-testid="source">{k.source}</span>
      <span data-testid="version">{k.version}</span>
      <span data-testid="error">{k.error ?? ''}</span>
      <span data-testid="key">{k.board.byId.get('2,1')?.layers[0].kind === 'basic' ? 'basic' : 'other'}</span>
      <span data-testid="setup">{k.loaded ? String(k.needsSetup) : 'loading'}</span>
      <span data-testid="profile">{k.profile?.id ?? ''}</span>
      <span data-testid="hid21">{(k.board.byId.get('2,1')?.layers[0] as { hid?: number } | undefined)?.hid ?? ''}</span>
      <button type="button" onClick={() => void k.saveProfile({ ...lotusProfile(remapped(), fixtureDef), id: 'mine', source: 'manual' })}>
        save
      </button>
      <button type="button" onClick={() => void k.connect()}>
        connect
      </button>
    </div>
  );
}

const remapped = (): KeymapData => {
  const d = cloneKeymap();
  d.layers[0][2][1] = 0x14;
  return d;
};

test('a board read on load replaces the keymap and is cached', async () => {
  const repo = await openRepo(`km-${dbn++}`);
  render(
    <KeymapProvider repo={repo} hid={{ available: true, reconnect: async () => remapped(), connect: async () => remapped() }}>
      <Probe />
    </KeymapProvider>,
  );
  await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('device'));
  expect(screen.getByTestId('version').textContent).toBe('1');
  expect((await repo.getKv<CachedKeymap>('keymap'))?.source).toBe('device');
});

test('the same keymap read again keeps the version, so screens are not rebuilt', async () => {
  const repo = await openRepo(`km-${dbn++}`);
  render(
    <KeymapProvider repo={repo} hid={{ available: true, reconnect: async () => remapped(), connect: async () => remapped() }}>
      <Probe />
    </KeymapProvider>,
  );
  await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('device'));
  await act(async () => screen.getByText('connect').click());
  expect(screen.getByTestId('version').textContent).toBe('1');
});

test('a failed connect keeps the current keymap and shows the error', async () => {
  const repo = await openRepo(`km-${dbn++}`);
  render(
    <KeymapProvider
      repo={repo}
      hid={{
        available: true,
        reconnect: async () => null,
        connect: async () => {
          throw new Error('Board did not answer (timeout)');
        },
      }}
    >
      <Probe />
    </KeymapProvider>,
  );
  await act(async () => screen.getByText('connect').click());
  await waitFor(() => expect(screen.getByTestId('error').textContent).toMatch(/timeout/));
  expect(screen.getByTestId('source').textContent).toBe('snapshot');
  expect(screen.getByTestId('version').textContent).toBe('0');
});

test('under StrictMode the background reconnect still reads the board', async () => {
  const dev = new FakeDevice();
  vi.stubGlobal('navigator', { hid: { getDevices: async () => [dev] } });
  try {
    const repo = await openRepo(`km-${dbn++}`);
    render(
      <StrictMode>
        <KeymapProvider repo={repo} hid={{ available: true, reconnect: reconnectBoard, connect: connectBoard }}>
          <Probe />
        </KeymapProvider>
      </StrictMode>,
    );
    await waitFor(() => expect(screen.getByTestId('source').textContent).toBe('device'));
  } finally {
    vi.unstubAllGlobals();
  }
});

test('a fresh database needs setup', async () => {
  const repo = await openRepo(`km-${dbn++}`);
  render(
    <KeymapProvider repo={repo} hid={{ available: false, reconnect: async () => null, connect: async () => remapped() }}>
      <Probe />
    </KeymapProvider>,
  );
  await waitFor(() => expect(screen.getByTestId('setup').textContent).toBe('true'));
});

test('saving a profile switches the board and bumps the version', async () => {
  const repo = await openRepo(`km-${dbn++}`);
  render(
    <KeymapProvider repo={repo} hid={{ available: false, reconnect: async () => null, connect: async () => remapped() }}>
      <Probe />
    </KeymapProvider>,
  );
  await waitFor(() => expect(screen.getByTestId('setup').textContent).toBe('true'));
  await act(async () => screen.getByText('save').click());
  await waitFor(() => expect(screen.getByTestId('setup').textContent).toBe('false'));
  expect(screen.getByTestId('profile').textContent).toBe('mine');
  expect(screen.getByTestId('hid21').textContent).toBe(String(0x14));
  expect(screen.getByTestId('version').textContent).toBe('1');
  await waitFor(async () => expect((await repo.getKv<{ id: string }>('boardProfile'))?.id).toBe('mine'));
});
