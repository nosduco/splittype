import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const sources = import.meta.glob<string>(['../**/*.tsx', '!../**/*.test.tsx'], { query: '?raw', import: 'default', eager: true });

/** WCAG contrast of two #rrggbb colors. */
function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const dim = new TextDecoder().decode(readFileSync('src/index.css')).match(/--color-dim: (#[0-9a-f]{6});/)?.[1];

test('the dim text color is readable on the page and on the lighter panels', () => {
  expect(dim).toBeTruthy();
  expect(contrast(dim!, '#09090b')).toBeGreaterThanOrEqual(4.5);
  expect(contrast(dim!, '#18181b')).toBeGreaterThanOrEqual(4.5);
});

test('small text uses the dim color, not a fainter grey', () => {
  const faint = Object.entries(sources).flatMap(([file, text]) =>
    text
      .split('\n')
      // list bullets are not text, and the words to type are large enough for a fainter grey
      .filter((line) => /(?<!marker:)text-zinc-(500|600)|fill="#71717a"/.test(line) && !file.endsWith('/TextView.tsx'))
      .map((line) => `${file}: ${line.trim().slice(0, 80)}`),
  );
  expect(faint).toEqual([]);
});
