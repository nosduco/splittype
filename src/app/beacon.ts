import type { Plugin } from 'vite';

export const BEACON_SRC = 'https://static.cloudflareinsights.com/beacon.min.js';

/**
 * Adds Cloudflare Web Analytics to production builds only, so the dev server and tests never
 * load it. The beacon sets no cookies and stores nothing in the browser. An empty token adds
 * nothing.
 */
export function cloudflareBeacon(token: string): Plugin {
  return {
    name: 'cloudflare-beacon',
    apply: 'build',
    transformIndexHtml: () =>
      token
        ? [
            {
              tag: 'script',
              attrs: { type: 'module', src: BEACON_SRC, 'data-cf-beacon': JSON.stringify({ token }) },
              injectTo: 'body',
            },
          ]
        : [],
  };
}
