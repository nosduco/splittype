import { expect, test } from 'vitest';
import { devFlags } from './devFlags';

test('?fresh and ?via are read in dev builds', () => {
  expect(devFlags('?fresh', true)).toEqual({ fresh: true, via: false });
  expect(devFlags('?fresh&via', true)).toEqual({ fresh: true, via: true });
  expect(devFlags('?via=1', true).via).toBe(true);
});

test('production builds ignore both', () => {
  expect(devFlags('?fresh&via', false)).toEqual({ fresh: false, via: false });
});

test('other parameters are not flags', () => {
  expect(devFlags('', true)).toEqual({ fresh: false, via: false });
  expect(devFlags('?freshness', true)).toEqual({ fresh: false, via: false });
});
