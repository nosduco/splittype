import { readFileSync } from 'node:fs';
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
