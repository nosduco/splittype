import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { openRepo } from '../db/repo';
import { addAttempt } from '../stats/keystats';
import { cloneKeymap, fixtureDef, fixtureKeymap } from '../test/board';
import { lotusProfile } from './profile';
import { loadProfile, PROFILE_KEY, saveProfile } from './profileStore';

let n = 0;
const repo = () => openRepo(`profiles-${n++}`);

test('a fresh database needs setup', async () => {
  expect(await loadProfile(await repo(), fixtureKeymap, fixtureDef)).toBeNull();
});

test('a cached keymap gives the Lotus profile without setup', async () => {
  const r = await repo();
  const data = cloneKeymap();
  data.layers[0][2][1] = 0x14;
  await r.setKv('keymap', { data, source: 'device', readAt: 1 });
  const p = (await loadProfile(r, fixtureKeymap, fixtureDef))!;
  expect(p.source).toBe('lotus');
  expect(p.keys.find((k) => k.id === '2,1')!.layers[0]).toBe(0x14);
  expect(await r.getKv(PROFILE_KEY)).toEqual(p);
});

test('strokes without a cached keymap still give the Lotus profile', async () => {
  const r = await repo();
  r.strokeWriter.push({
    t: 1, mode: 'stop', sessionId: 's', target: 'a', pos: 0, expected: 'a', typed: 'a', kind: 'char',
    code: 'KeyA', shiftSide: 'none', latencyMs: null, correct: true, label: null, sameHandShift: false, drift: false,
  });
  await r.strokeWriter.flush();
  expect((await loadProfile(r, fixtureKeymap, fixtureDef))?.source).toBe('lotus');
});

test('key stats alone also count as history', async () => {
  const r = await repo();
  await r.saveKeyStats([addAttempt({ char: 'a', samples: [] }, { t: 1, correct: true, latencyMs: 200 })]);
  expect((await loadProfile(r, fixtureKeymap, fixtureDef))?.source).toBe('lotus');
});

test('a stored profile wins over migration', async () => {
  const r = await repo();
  const manual = { ...lotusProfile(fixtureKeymap, fixtureDef), id: 'mine', source: 'manual' as const };
  await saveProfile(r, manual);
  await r.setKv('keymap', { data: fixtureKeymap, source: 'device', readAt: 1 });
  expect((await loadProfile(r, fixtureKeymap, fixtureDef))?.id).toBe('mine');
});

test('setting up again keeps key stats', async () => {
  const r = await repo();
  const stat = addAttempt({ char: 'a', samples: [] }, { t: 1, correct: true, latencyMs: 200 });
  await r.saveKeyStats([stat]);
  await saveProfile(r, { ...lotusProfile(fixtureKeymap, fixtureDef), id: 'one' });
  await saveProfile(r, { ...lotusProfile(fixtureKeymap, fixtureDef), id: 'two', source: 'manual' });
  expect(await r.loadKeyStats()).toEqual(new Map([['a', stat]]));
});
