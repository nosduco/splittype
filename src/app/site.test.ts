import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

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
  expect(JSON.parse(text('package.json')).license).toBe('MIT');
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
