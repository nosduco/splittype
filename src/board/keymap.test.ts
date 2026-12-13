import { describe, expect, test } from 'vitest';
import { cloneKeymap, fixtureDef, testBoard } from '../test/board';
import { buildBoard, locateStroke, resolveChar } from './keymap';

const board = testBoard();

describe('resolveChar', () => {
  test.each([
    ['a', '2,1', 'none', null],
    ['A', '2,1', 'R', null],
    ['?', '6,0', 'L', null],
    ['"', '8,1', 'L', null],
    ['\\', '7,0', 'none', null],
    ['|', '7,0', 'L', null],
    ['~', '0,0', 'R', null],
    [' ', '4,4', 'none', null],
    ['`', '6,0', 'none', '4,2'],
    ['=', '5,0', 'none', '9,2'],
    ['+', '5,0', 'L', '9,2'],
  ])('resolveChar %s', (ch, keyId, shift, layerId) => {
    const route = resolveChar(board, ch);
    expect(route?.key.id).toBe(keyId);
    expect(route?.shift).toBe(shift);
    expect(route?.layerKey?.id ?? null).toBe(layerId);
  });

  test('unroutable chars', () => {
    expect(resolveChar(board, 'é')).toBeNull();
  });

  test('mod-tap still types its tap key', () => {
    const data = cloneKeymap();
    data.layers[0][2][1] = 0x2804; // LGUI_T(KC_A)
    expect(resolveChar(buildBoard(data, fixtureDef), 'a')?.key.id).toBe('2,1');
  });
});

test('locateStroke', () => {
  expect(locateStroke(board, 'KeyA', false)?.id).toBe('2,1');
  expect(locateStroke(board, 'Backquote', true)?.id).toBe('0,0');
  expect(locateStroke(board, 'Backquote', false)?.id).toBe('6,0');
  expect(locateStroke(board, 'Slash', false)?.id).toBe('6,0');
  expect(locateStroke(board, 'F13', false)).toBeNull();
  expect(locateStroke(board, 'MediaPlayPause', false)).toBeNull();
});
