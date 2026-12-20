import { readFileSync } from 'node:fs';
import type { HtmlTagDescriptor } from 'vite';
import { expect, test } from 'vitest';
import { BEACON_SRC, cloudflareBeacon } from './beacon';

const text = (path: string) => new TextDecoder().decode(readFileSync(path));
const DESCRIPTION =
  'A typing trainer for split keyboards. It learns your board and retrains your fingers: each finger in its own column, pinkies included.';

test('index.html has the title and description', () => {
  const html = text('index.html');
  expect(html).toContain('<title>splittype: typing trainer for split keyboards</title>');
  expect(html).toContain(`<meta name="description" content="${DESCRIPTION}" />`);
  expect(html).toContain('<meta property="og:title" content="splittype: typing trainer for split keyboards" />');
  expect(html).toContain(`<meta property="og:description" content="${DESCRIPTION}" />`);
});

// without it Cloudflare answers a direct visit to /about with a 404
test('Cloudflare serves the app for /about', () => {
  expect(text('wrangler.jsonc')).toContain('"not_found_handling": "single-page-application"');
});

const beaconTags = (token: string) => (cloudflareBeacon(token).transformIndexHtml as () => HtmlTagDescriptor[])();

test('production builds carry the analytics beacon', () => {
  expect(cloudflareBeacon('abc').apply).toBe('build');
  expect(beaconTags('abc')).toEqual([
    {
      tag: 'script',
      attrs: { type: 'module', src: BEACON_SRC, 'data-cf-beacon': '{"token":"abc"}' },
      injectTo: 'body',
    },
  ]);
});

test('no token, no beacon', () => {
  expect(beaconTags('')).toEqual([]);
});

test('vite.config.ts uses the beacon plugin', () => {
  expect(text('vite.config.ts')).toContain('cloudflareBeacon(CF_BEACON_TOKEN)');
});

test('the repo has a README and an MIT license', () => {
  const license = text('LICENSE');
  expect(license).toContain('MIT License');
  expect(license).toContain('Copyright (c) 2026 Tony Duco');
  // the plain MIT text, so GitHub detects the license; the word list note lives in the README
  expect(license.trimEnd().endsWith('SOFTWARE.')).toBe(true);
  const readme = text('README.md');
  expect(readme).toContain('src/content/data/words.txt');
  expect(readme).toContain('https://splittype.app');
  expect(readme).toContain('docs/screenshot.png');
  expect(readme).toContain('LICENSE');
  expect(JSON.parse(text('package.json')).license).toBe('MIT');
});
