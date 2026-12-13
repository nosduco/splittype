import { describe, expect, test } from 'vitest';
import defJson from '../test/fixtures/lotus58-definition.json';
import { decodeLayoutOptions, parseKle, type VialDefinition } from './kle';

const def = defJson as unknown as VialDefinition;
const closeTo = (x: number) => expect.closeTo(x, 2);

describe('kle', () => {
  test('decodes layout options, last option in lowest bits', () => {
    expect(decodeLayoutOptions(def.layouts.labels, 8)).toEqual([2, 0]);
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
});
