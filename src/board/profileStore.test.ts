import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { openRepo } from '../db/repo';
import { addAttempt } from '../stats/keystats';
import { fixtureDef, fixtureKeymap } from '../test/board';
import { lotusProfile } from './profile';
import { loadProfile, PROFILE_KEY, saveProfile } from './profileStore';

let n = 0;
const repo = () => openRepo(`profiles-${n++}`);

test('a fresh database needs setup', async () => {
  expect(await loadProfile(await repo())).toBeNull();
});

test('practice with no saved board opens setup, and the practice stays', async () => {
  const r = await repo();
  // what the app stored before it saved boards
  await r.setKv('keymap', { data: fixtureKeymap, source: 'device', readAt: 1 });
  r.strokeWriter.push({
    t: 1, mode: 'stop', sessionId: 's', target: 'a', pos: 0, expected: 'a', typed: 'a', kind: 'char',
    code: 'KeyA', shiftSide: 'none', latencyMs: null, correct: true, label: null, sameHandShift: false, drift: false,
  });
  await r.strokeWriter.flush();
  const stat = addAttempt({ char: 'a', samples: [] }, { t: 1, correct: true, latencyMs: 200 });
  await r.saveKeyStats([stat]);
  expect(await loadProfile(r)).toBeNull();
  expect(await r.getKv(PROFILE_KEY)).toBeUndefined();
  expect(await r.listStrokes()).toHaveLength(1);
  expect(await r.loadKeyStats()).toEqual(new Map([['a', stat]]));
});

test('a saved board loads as it was saved', async () => {
  const r = await repo();
  const lotus = lotusProfile(fixtureKeymap, fixtureDef);
  await saveProfile(r, lotus);
  expect(await loadProfile(r)).toEqual(lotus);
});

test('setting up again keeps key stats', async () => {
  const r = await repo();
  const stat = addAttempt({ char: 'a', samples: [] }, { t: 1, correct: true, latencyMs: 200 });
  await r.saveKeyStats([stat]);
  await saveProfile(r, { ...lotusProfile(fixtureKeymap, fixtureDef), id: 'one' });
  await saveProfile(r, { ...lotusProfile(fixtureKeymap, fixtureDef), id: 'two', source: 'manual' });
  expect(await r.loadKeyStats()).toEqual(new Map([['a', stat]]));
});
