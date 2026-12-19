import { expect, test } from 'vitest';
import { resolveChar, shiftKeys } from './keymap';
import { boardFromProfile } from './profile';
import { allLettersOnBase } from './qmk';
import { SHAPES } from './shapes';
import { standardKeyboard } from './standard';

test('the standard keyboard types every letter', () => {
  const p = standardKeyboard(true);
  expect(allLettersOnBase(p)).toBe(true);
  expect(p.id).toBe('standard');
  expect(p.name).toBe('Standard keyboard');
  expect(p.source).toBe('manual');
  expect(p.shape).toEqual(SHAPES['row-split'].defaults);
  expect(p.layoutTrusted).toBe(true);
  expect(standardKeyboard(false).layoutTrusted).toBe(false);
});

test('letters sit under the usual fingers', () => {
  const board = boardFromProfile(standardKeyboard(true));
  const at = (c: string) => {
    const k = resolveChar(board, c)?.key;
    return k ? `${k.hand} ${k.finger}` : null;
  };
  expect(at('f')).toBe('L index');
  expect(at('j')).toBe('R index');
  expect(at('a')).toBe('L pinky');
  expect(at(';')).toBe('R pinky');
  expect(at('`')).toBe('L pinky');
  expect(at('[')).toBe('R pinky');
  expect(at('q')).toBe('L pinky');
  expect(at('p')).toBe('R pinky');
  expect(at('b')).toBe('L index');
  expect(at('n')).toBe('R index');
  expect(at('5')).toBe('L index');
  expect(at('0')).toBe('R pinky');
  expect(resolveChar(board, ' ')?.key.finger).toBe('thumb');
  expect(shiftKeys(board).map((k) => k.hand).sort()).toEqual(['L', 'R']);
});
