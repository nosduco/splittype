import { expect, test } from 'vitest';
import { createSessionClock, SESSION_GAP_MS } from './session';

test('a new session after 30 min without strokes', () => {
  let n = 0;
  const clock = createSessionClock(() => `s${n++}`);
  expect(clock.at(1000)).toBe('s0');
  expect(clock.at(1000 + SESSION_GAP_MS)).toBe('s0');
  expect(clock.at(2000 + 2 * SESSION_GAP_MS)).toBe('s1');
  expect(SESSION_GAP_MS).toBe(30 * 60000);
});

test('listeners hear about a new session', () => {
  let n = 0;
  const clock = createSessionClock(() => `s${n++}`);
  const seen: string[] = [];
  clock.onChange((id) => seen.push(id));
  clock.at(0);
  clock.at(SESSION_GAP_MS + 1);
  expect(seen).toEqual(['s1']);
});
