import { expect, test } from 'vitest';
import { mergeSettings } from './settings';

test('the practice mode defaults to endless and keeps a saved test mode', () => {
  expect(mergeSettings(undefined).practiceMode).toBeNull();
  expect(mergeSettings({ practiceMode: { kind: 'time', n: 30 } }).practiceMode).toEqual({ kind: 'time', n: 30 });
});
