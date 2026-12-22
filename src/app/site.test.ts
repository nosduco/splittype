import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Plugin } from 'vite';
import config from '../../vite.config';
import { HOME_TITLE, aboutHtml } from './pages';

const text = (path: string) => new TextDecoder().decode(readFileSync(path));

/** A PNG's size from its header, after checking the signature. */
function png(path: string): { width: number; height: number } {
  const b = readFileSync(path);
  expect([...b.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return { width: v.getUint32(16), height: v.getUint32(20) };
}
const DESCRIPTION =
  'Typing trainer for split keyboards. It shows your own board and teaches the keys a few at a time. Works with Vial, VIA, QMK and any other split board.';

test('index.html has the title and description', () => {
  const html = text('index.html');
  expect(html).toContain(`<title>${HOME_TITLE}</title>`);
  expect(html).toContain(`<meta name="description" content="${DESCRIPTION}" />`);
  expect(html).toContain(`<meta property="og:title" content="${HOME_TITLE}" />`);
  expect(html).toContain(`<meta property="og:description" content="${DESCRIPTION}" />`);
});

// /about is the about.html the build writes; anything else unknown gets a real 404, not the app with 200
test('Cloudflare answers made-up addresses with a 404 page', () => {
  const config = text('wrangler.jsonc');
  expect(config).toContain('"not_found_handling": "404-page"');
  expect(config).not.toContain('single-page-application');
  const page = text('public/404.html');
  expect(page).toContain('<meta name="robots" content="noindex" />');
  expect(page).toContain('Page not found');
  expect(page).toContain('href="/"');
  expect(page).not.toContain('<script');
});

// live /about is this file; without the plugin the 404 page would answer there
test('the build writes about.html from the built index.html', () => {
  const plugins = (config.plugins as unknown[]).flat(Infinity) as Plugin[];
  const plugin = plugins.find((p) => p?.name === 'about-page');
  const emitted: unknown[] = [];
  const context = {
    emitFile: (file: unknown) => emitted.push(file),
    error: (message: string) => {
      throw new Error(message);
    },
  };
  const generateBundle = plugin?.generateBundle as ((this: typeof context, options: object, bundle: object) => void) | undefined;
  const index = text('index.html');
  generateBundle?.call(context, {}, { 'index.html': { type: 'asset', source: index } });
  expect(emitted).toEqual([{ type: 'asset', fileName: 'about.html', source: aboutHtml(index) }]);
  expect(() => generateBundle?.call(context, {}, {})).toThrow(/index\.html/);
});

test('robots.txt and the sitemap are in place', () => {
  const robots = text('public/robots.txt');
  expect(robots).toContain('User-agent: *');
  expect(robots).toContain('Allow: /');
  expect(robots).toContain('Sitemap: https://splittype.app/sitemap.xml');
  const locs = [...text('public/sitemap.xml').matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
  expect(locs).toEqual(['https://splittype.app/', 'https://splittype.app/about']);
  expect(text('AGENTS.md')).toContain('`public`');
});

// Cloudflare's automatic setup adds the Web Analytics beacon at the edge; a second one in the
// build would count every visit twice
test('the build adds no analytics beacon of its own', () => {
  expect(text('vite.config.ts')).not.toMatch(/beacon|cloudflareinsights/i);
  expect(text('index.html')).not.toMatch(/beacon|cloudflareinsights/i);
  expect(existsSync('src/app/beacon.ts')).toBe(false);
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
  // the Deploying section describes the routing in wrangler.jsonc
  expect(text('CONTRIBUTING.md')).toContain('`404.html`');
  expect(JSON.parse(text('package.json')).license).toBe('MIT');
});

test('no keyboard ships with the app: the copies under the GPL are test fixtures', () => {
  expect(existsSync('src/board/data')).toBe(false);
  const readme = text('README.md');
  expect(readme).not.toContain('src/board/data');
  expect(readme).toContain('src/test/fixtures/');
});

test('agent and contributor docs are in place, the spec is not', () => {
  const agents = text('AGENTS.md');
  expect(agents).toContain('src/board/webhid.ts');
  expect(agents).toContain('src/test/fixtures/');
  expect(agents).toContain('Conventional Commits');
  // Claude Code reads AGENTS.md on its own; a CLAUDE.md would only repeat it
  expect(existsSync('CLAUDE.md')).toBe(false);
  expect(text('.gitignore')).toContain('CLAUDE.local.md');
  expect(text('CONTRIBUTING.md')).toContain('AGENTS.md');
  const readme = text('README.md');
  expect(readme).toContain('## Contributing');
  expect(readme).toContain('CONTRIBUTING.md');
  expect(readme).not.toContain('SPEC.md');
  expect(existsSync('SPEC.md')).toBe(false);
});

test('the icons are in place', () => {
  const svg = text('public/favicon.svg');
  expect(svg).toContain('viewBox="0 0 32 32"');
  for (const color of ['#09090b', '#27272a', '#f4f4f5', '#fbbf24']) expect(svg).toContain(color);
  // shapes only: an SVG favicon cannot load a web font, so a <text> would draw in whatever font the machine has
  expect(svg).not.toContain('<text');
  const ico = readFileSync('public/favicon.ico');
  expect([...ico.subarray(0, 4)]).toEqual([0, 0, 1, 0]);
  expect(ico[4] + ico[5] * 256).toBe(2);
  expect(new Set([ico[6], ico[22]])).toEqual(new Set([16, 32]));
  expect(png('public/apple-touch-icon.png')).toEqual({ width: 180, height: 180 });
  const html = text('index.html');
  expect(html).toContain('<link rel="icon" href="/favicon.ico" sizes="32x32" />');
  expect(html).toContain('<link rel="icon" href="/favicon.svg" type="image/svg+xml" />');
  expect(html).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png" />');
  const readme = text('README.md');
  expect(readme).toContain('JetBrains Mono');
  expect(readme).toContain('SIL Open Font License');
});

test('the preview card and share tags are in place', () => {
  expect(png('public/og.png')).toEqual({ width: 1200, height: 630 });
  // small enough for chat apps to show it (300 KB is the limit commonly reported for WhatsApp)
  expect(readFileSync('public/og.png').length).toBeLessThan(300_000);
  const html = text('index.html');
  for (const tag of [
    '<link rel="canonical" href="https://splittype.app/" />',
    '<meta name="theme-color" content="#09090b" />',
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="splittype" />',
    '<meta property="og:url" content="https://splittype.app/" />',
    '<meta property="og:image" content="https://splittype.app/og.png" />',
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="The splittype wordmark above a split keyboard in finger colors." />',
    '<meta name="twitter:card" content="summary_large_image" />',
  ])
    expect(html).toContain(tag);
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  expect(blocks).toHaveLength(1);
  expect(JSON.parse(blocks[0][1])).toEqual({
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'splittype',
    url: 'https://splittype.app/',
    description: DESCRIPTION,
    applicationCategory: 'EducationalApplication',
    operatingSystem: 'Any',
    browserRequirements: 'Works in any modern browser. Reading the board from the keyboard needs Chrome or Edge.',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    image: 'https://splittype.app/og.png',
  });
});

test('the README opens with the logo and what splittype is', () => {
  const readme = text('README.md');
  expect(readme.startsWith('<h1>')).toBe(true);
  expect(readme).toContain(
    '</h1>\n\nA typing trainer for split keyboards. It shows your own board on screen and teaches the keys a few at a time.\n',
  );
  expect(readme).toContain('alt="splittype"');
  for (const [theme, ink] of [
    ['dark', '#f4f4f5'],
    ['light', '#18181b'],
  ]) {
    expect(readme).toContain(`docs/wordmark-${theme}.svg`);
    const svg = text(`docs/wordmark-${theme}.svg`);
    expect(svg).toContain(`fill="${ink}"`);
    expect(svg).toContain('fill="#fbbf24"');
    expect(svg).not.toContain('<text');
  }
});

// a page left open over a deploy asks for files that are gone, so nothing may load after the page itself
test('the app loads all its code with the page', () => {
  const sources = import.meta.glob<string>(['../**/*.{ts,tsx}', '!../**/*.test.*'], { query: '?raw', import: 'default', eager: true });
  expect(Object.keys(sources).length).toBeGreaterThan(50);
  expect(Object.keys(sources).filter((f) => /\bimport\(/.test(sources[f]))).toEqual([]);
});

test('the README says the same about layouts and Safari as the page', () => {
  const readme = text('README.md');
  expect(readme).toContain("Safari can delete a site's data after you use Safari for seven days without opening the site");
  expect(readme).toContain('A layout set in the keyboard (Colemak, Dvorak or your own) works.');
  expect(readme).toContain('If only punctuation is on other keys, lessons leave those marks out.');
  expect(readme).not.toContain('weakest key more');
});
