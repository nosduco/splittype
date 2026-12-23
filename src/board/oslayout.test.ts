import { expect, test } from 'vitest';
import { createLayoutReader, layoutPress, offMarks, withLayoutPress } from './oslayout';
import { standardKeyboard } from './standard';

const press = (code: string, key: string, mods: KeyboardEventInit = {}) => layoutPress(new KeyboardEvent('keydown', { code, key, ...mods }));

test('a press says whether its key typed what a US layout types', () => {
  expect(press('KeyZ', 'y')).toEqual({ char: 'z', us: false });
  expect(press('KeyZ', 'Z', { shiftKey: true })).toEqual({ char: 'z', us: true });
  expect(press('Semicolon', 'ö')).toEqual({ char: ';', us: false });
  expect(press('Semicolon', ':', { shiftKey: true })).toEqual({ char: ':', us: true });
  expect(press('Comma', ';', { shiftKey: true })).toEqual({ char: '<', us: false });
});

test('a dead key types nothing by itself, so its mark is not there', () => {
  expect(press('Quote', 'Dead')).toEqual({ char: "'", us: false });
});

test('presses that say nothing about the layout are ignored', () => {
  // Option or AltGr types symbols on a US layout too
  expect(press('KeyO', 'ø', { altKey: true })).toBeNull();
  expect(press('KeyA', 'á', { ctrlKey: true, altKey: true })).toBeNull();
  expect(press('KeyA', 'á', { modifierAltGraph: true })).toBeNull();
  expect(press('KeyJ', '∆', { metaKey: true })).toBeNull();
  expect(press('Numpad1', 'End')).toBeNull();
  expect(press('KeyA', 'Process')).toBeNull();
  expect(press('Tab', 'Tab')).toBeNull();
});

const after = (presses: [string, string, KeyboardEventInit?][], from = standardKeyboard(true)) =>
  presses.reduce((p, [code, key, mods]) => withLayoutPress(p, press(code, key, mods)!), from);

test('a letter that types another letter turns trust off, and the same key typing its own letter turns it back on', () => {
  const off = after([['KeyA', 'ф']]);
  expect(off.layoutTrusted).toBe(false);
  // another key says nothing about the one that was wrong
  expect(after([['KeyS', 's']], off).layoutTrusted).toBe(false);
  expect(after([['KeyA', 'a']], off).layoutTrusted).toBe(true);
});

test('on a German layout trust stays off through the letters that match', () => {
  const p = after([['KeyY', 'z'], ['KeyA', 'a'], ['KeyZ', 'y'], ['KeyS', 's'], ['KeyY', 'z']]);
  expect(p.layoutTrusted).toBe(false);
  expect(after([['KeyY', 'y']], p).layoutTrusted).toBe(false);
  expect(after([['KeyY', 'y'], ['KeyZ', 'z']], p).layoutTrusted).toBe(true);
});

test('a mark that is somewhere else keeps the letters trusted and is remembered with its Shift character', () => {
  const p = after([['Semicolon', 'ö']]);
  expect(p.layoutTrusted).toBe(true);
  expect(p.offChars).toEqual([';', ':']);
  expect(after([['Semicolon', ';']], p).offChars).toEqual([':']);
  expect(after([['Comma', ';', { shiftKey: true }]]).offChars).toEqual(['<']);
});

test('nothing changes when a press agrees with what is known', () => {
  const p = standardKeyboard(true);
  expect(after([['KeyA', 'a'], ['Semicolon', ';']], p)).toBe(p);
  const off = after([['Semicolon', 'ö']], p);
  expect(after([['Semicolon', 'ö']], off)).toBe(off);
});

test('the letter after a dead key says nothing: it carries the accent', () => {
  const read = createLayoutReader();
  const down = (code: string, key: string, mods: KeyboardEventInit = {}) => read(new KeyboardEvent('keydown', { code, key, ...mods }));
  expect(down('Quote', 'Dead')).toEqual({ char: "'", us: false });
  expect(down('KeyE', '\u00e9')).toBeNull();
  expect(down('KeyE', 'e')).toEqual({ char: 'e', us: true });
  // Option+E, then Shift, then E on a Mac
  expect(down('KeyE', 'Dead', { altKey: true })).toBeNull();
  expect(down('ShiftLeft', 'Shift', { shiftKey: true })).toBeNull();
  expect(down('KeyE', '\u00c9', { shiftKey: true })).toBeNull();
  // an input method in the middle of a character
  expect(down('KeyA', '\u3042', { isComposing: true })).toBeNull();
  expect(down('KeyA', 'q')).toEqual({ char: 'a', us: false });
});

test('a symbol the computer has elsewhere is remembered without its number', () => {
  // a UK layout: Shift+2 types ", and @ sits beside Enter
  const p = after([['Digit2', '"', { shiftKey: true }]]);
  expect(offMarks(p)).toEqual(['@']);
  expect(p.layoutTrusted).toBe(true);
  // US-International: the key left of 1 waits for the next one
  expect(offMarks(after([['Backquote', 'Dead']]))).toEqual(['`', '~']);
  expect(press('Digit3', '3')).toEqual({ char: '3', us: true });
  expect(press('BracketLeft', '{', { shiftKey: true })).toEqual({ char: '{', us: true });
});
