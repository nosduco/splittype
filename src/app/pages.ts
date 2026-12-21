// The site's page strings, read by the pages, the build and the tests. The home page's own
// head lives in index.html; site.test.ts holds it to these. Keep this file free of imports:
// vite.config.ts loads it.
export const SITE_URL = 'https://splittype.app';
export const ABOUT_PATH = '/about';
export const HOME_TITLE = 'splittype: typing trainer for split keyboards';
export const ABOUT_TITLE = 'How splittype works';
export const ABOUT_DESCRIPTION =
  'Why splittype exists and how its lessons work: every finger keeps to its own column, the pinkies do real work, and the drills follow your own board.';

/** One head tag of index.html, found by its name, and the tag that replaces it. */
const tags: [name: string, find: RegExp, tag: string][] = [
  ['<title>', /<title>[^<]*<\/title>/, `<title>${ABOUT_TITLE}</title>`],
  ['description', /<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${ABOUT_DESCRIPTION}" />`],
  ['canonical', /<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${SITE_URL}${ABOUT_PATH}" />`],
  ['og:url', /<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${SITE_URL}${ABOUT_PATH}" />`],
  ['og:title', /<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${ABOUT_TITLE}" />`],
  [
    'og:description',
    /<meta property="og:description" content="[^"]*" \/>/,
    `<meta property="og:description" content="${ABOUT_DESCRIPTION}" />`,
  ],
];

/**
 * The How it works page's HTML: the built index.html with its own title, description and
 * address, so chat previews and crawlers that run no script see the right page. Throws when
 * index.html lacks one of the tags, so a changed head fails the build instead of shipping a
 * page with the home page's tags.
 */
export function aboutHtml(indexHtml: string): string {
  return tags.reduce((html, [name, find, tag]) => {
    if (!find.test(html)) throw new Error(`aboutHtml: no ${name} in index.html`);
    return html.replace(find, () => tag);
  }, indexHtml);
}
