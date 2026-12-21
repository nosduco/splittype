import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { DEFAULT_SETTINGS } from '../settings/settings';
import { parseExport } from './importData';
import { openRepo, type TestRow } from './repo';
import { lotusProfile } from '../board/profile';
import { saveProfile } from '../board/profileStore';
import { fixtureDef, fixtureKeymap } from '../test/board';

const testRow: TestRow = {
  mode: 'time', n: 30, netWpm: 50, rawWpm: 52, accuracy: 0.97, labels: {}, sameHandShift: 0, drift: 0, worstKeys: [], worstFinger: null,
  durationMs: 30000, activeMs: 30000, endedAt: 1, sessionId: 's',
};

let dbn = 0;
async function exportText() {
  const repo = await openRepo(`import-parse-${dbn++}`);
  await repo.saveSettings({ ...DEFAULT_SETTINGS, dailyTargetMin: 45 });
  await repo.addDayTime('2026-12-01', 60000);
  await repo.addTest({ ...testRow });
  await saveProfile(repo, { ...lotusProfile(fixtureKeymap, fixtureDef), id: 'mine', name: 'Mine', source: 'manual' });
  return JSON.stringify(await repo.exportAll());
}

test('a current export parses', async () => {
  const text = await exportText();
  expect(parseExport(text)).toEqual(JSON.parse(text));
});

test('an export from before timed tests parses with no tests', async () => {
  const data = JSON.parse(await exportText());
  delete data.tests;
  expect(parseExport(JSON.stringify(data))?.tests).toEqual([]);
});

test('text that is not JSON is refused', () => {
  expect(parseExport('hello')).toBeNull();
});

test('JSON of the wrong shape is refused', async () => {
  const good = JSON.parse(await exportText());
  expect(parseExport('{}')).toBeNull();
  expect(parseExport('[]')).toBeNull();
  expect(parseExport('null')).toBeNull();
  expect(parseExport(JSON.stringify({ ...good, kv: 'x' }))).toBeNull();
  expect(parseExport(JSON.stringify({ ...good, kv: [{ value: 1 }] }))).toBeNull();
  expect(parseExport(JSON.stringify({ ...good, days: [{ activeMs: 1 }] }))).toBeNull();
  expect(parseExport(JSON.stringify({ ...good, keyStats: [1] }))).toBeNull();
  expect(parseExport(JSON.stringify({ ...good, tests: {} }))).toBeNull();
});

test('an entry the app cannot load is refused', async () => {
  const good = JSON.parse(await exportText());
  const withKv = (key: string, value: unknown) =>
    JSON.stringify({ ...good, kv: [...good.kv.filter((r: { key: string }) => r.key !== key), { key, value }] });
  expect(parseExport(withKv('boardProfile', {}))).toBeNull();
  expect(parseExport(withKv('boardProfile', { name: 'x', keys: 'x' }))).toBeNull();
  expect(parseExport(withKv('boardProfile', { name: 'x', keys: [{ id: 'k' }] }))).toBeNull();
  expect(parseExport(withKv('settings', 'fast'))).toBeNull();
  expect(parseExport(withKv('keymap', 'x'))).toBeNull();
  expect(parseExport(withKv('lessonProgress', 3))).toBeNull();
  expect(parseExport(withKv('everGraduated', 5))).toBeNull();
  expect(parseExport(withKv('tab', 7))).toBeNull();
  expect(parseExport(JSON.stringify(good))).not.toBeNull();
});

/** The export with one change made to its parsed data. */
async function changed(edit: (data: Record<string, unknown> & { kv: { key: string; value: unknown }[] }) => void) {
  const data = JSON.parse(await exportText());
  edit(data);
  return JSON.stringify(data);
}
const profileOf = (data: { kv: { key: string; value: unknown }[] }) => data.kv.find((r) => r.key === 'boardProfile')!.value as { keys: Record<string, unknown>[]; encoders?: unknown };

test('per-key stats without their samples are refused', async () => {
  expect(parseExport(await changed((d) => (d.keyStats = [{ char: 'a' }])))).toBeNull();
  expect(parseExport(await changed((d) => (d.keyStats = [{ char: 'a', samples: [{ t: 'x' }] }])))).toBeNull();
  expect(parseExport(await changed((d) => (d.keyStats = [{ char: 'a', samples: [{ t: 1, correct: true, latencyMs: null }] }])))).not.toBeNull();
});

test('a board with no keys, or keys missing their place, is refused', async () => {
  expect(parseExport(await changed((d) => (profileOf(d).keys = [])))).toBeNull();
  expect(parseExport(await changed((d) => (profileOf(d).keys = profileOf(d).keys.map((k) => ({ id: k.id, layers: k.layers })))))).toBeNull();
  expect(parseExport(await changed((d) => (profileOf(d).keys[0].hand = 'X')))).toBeNull();
  expect(parseExport(await changed((d) => (profileOf(d).keys[0].cx = 'left')))).toBeNull();
  expect(parseExport(await changed((d) => (profileOf(d).keys[0].layers = ['a'])))).toBeNull();
  expect(parseExport(await changed((d) => delete profileOf(d).encoders))).toBeNull();
});
