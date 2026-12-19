import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { DEFAULT_SETTINGS } from '../settings/settings';
import { parseExport } from './importData';
import { openRepo, type TestRow } from './repo';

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
