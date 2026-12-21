import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { ABOUT_DESCRIPTION, ABOUT_TITLE, HOME_TITLE, aboutHtml } from './pages';

const indexHtml = new TextDecoder().decode(readFileSync('index.html'));

test('aboutHtml rewrites the head for the How it works page', () => {
  const html = aboutHtml(indexHtml);
  expect(html).toContain(`<title>${ABOUT_TITLE}</title>`);
  expect(html).toContain(`<meta name="description" content="${ABOUT_DESCRIPTION}" />`);
  expect(html).toContain('<link rel="canonical" href="https://splittype.app/about" />');
  expect(html).toContain('<meta property="og:url" content="https://splittype.app/about" />');
  expect(html).toContain(`<meta property="og:title" content="${ABOUT_TITLE}" />`);
  expect(html).toContain(`<meta property="og:description" content="${ABOUT_DESCRIPTION}" />`);
  expect(html).not.toContain(`<title>${HOME_TITLE}</title>`);
  expect(html).not.toContain(`<meta property="og:title" content="${HOME_TITLE}" />`);
  expect(html).not.toContain('<link rel="canonical" href="https://splittype.app/" />');
  // the rest of the page is the home page's: the app, its card and its listing
  expect(html).toContain('<script type="module" src="/src/main.tsx"></script>');
  expect(html).toContain('<meta property="og:image" content="https://splittype.app/og.png" />');
});

test('aboutHtml fails loudly when a tag is missing', () => {
  const without = indexHtml.replace(/<link rel="canonical"[^>]*>/, '');
  expect(() => aboutHtml(without)).toThrow(/canonical/);
});
