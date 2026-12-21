/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { aboutHtml } from './src/app/pages.ts';

/**
 * Writes dist/about.html, the built index.html with the How it works page's own head, so a
 * direct visit to /about gets the app with the right title and preview. Runs after Vite has
 * written its hashed script and style tags into index.html.
 */
function aboutPage(): Plugin {
  return {
    name: 'about-page',
    enforce: 'post',
    generateBundle(_, bundle) {
      const index = bundle['index.html'];
      if (index?.type !== 'asset') return this.error('about-page: no index.html in the bundle');
      this.emitFile({ type: 'asset', fileName: 'about.html', source: aboutHtml(String(index.source)) });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), aboutPage()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
});
