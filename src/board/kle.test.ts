import { describe, expect, test } from 'vitest';
import altJson from '../test/fixtures/alt-option.json';
import defJson from '../test/fixtures/lotus58-definition.json';
import { decodeLayoutOptions, parseKle, type VialDefinition } from './kle';

const def = defJson as unknown as VialDefinition;
const closeTo = (x: number) => expect.closeTo(x, 2);

describe('kle', () => {
  test('decodes layout options, last option in lowest bits', () => {
    expect(decodeLayoutOptions(def.layouts.labels!, 8)).toEqual([2, 0]);
  });

  test('parses the Lotus layout for options 8', () => {
    const { keys, encoders } = parseKle(def, 8);
    const byId = (id: string) => keys.find((k) => k.id === id);
    expect(keys).toHaveLength(59);
    expect(byId('4,0')).toBeUndefined();
    expect(byId('2,1')).toMatchObject({ cx: closeTo(1.5), cy: closeTo(3.13), rotation: 0 });
    expect(byId('4,4')).toMatchObject({ cx: closeTo(6.553), cy: closeTo(4.65), rotation: 30, h: 1.5 });
    expect(byId('9,4')).toMatchObject({ cx: closeTo(10.7), cy: closeTo(4.653), rotation: -30 });
    expect(byId('9,0')).toMatchObject({ cx: closeTo(10.75), cy: closeTo(1.5) });
    expect(encoders).toEqual([{ index: 1, cx: closeTo(9.5), cy: closeTo(2.0) }]);
  });

  test('a definition without labels parses', () => {
    const bare = { matrix: def.matrix, layouts: { keymap: def.layouts.keymap } } as VialDefinition;
    const { keys } = parseKle(bare, 0);
    expect(keys.length).toBeGreaterThan(50);
    expect(keys.find((k) => k.id === '2,1')).toMatchObject({ cx: closeTo(1.5), cy: closeTo(3.13) });
  });

  test('a chosen alternate option sits where option 0 sits', () => {
    const alt = altJson as unknown as VialDefinition;
    const split = parseKle(alt, 1).keys;
    expect(split.map((k) => k.id)).toEqual(['0,0', '0,1', '0,2', '0,4', '0,5']);
    expect(split.find((k) => k.id === '0,4')!.cx).toBeCloseTo(3.5);
    expect(split.find((k) => k.id === '0,5')!.cx).toBeCloseTo(4.5);
    expect(parseKle(alt, 0).keys.find((k) => k.id === '0,3')!.cx).toBeCloseTo(4);
  });
});
