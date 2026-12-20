/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { cloudflareBeacon } from './src/app/beacon';

// Cloudflare Web Analytics site token, from the dashboard (Web Analytics, splittype.app, JS snippet).
// It is public: it ships in every page. Empty: no analytics.
const CF_BEACON_TOKEN = '';

export default defineConfig({
  plugins: [react(), tailwindcss(), cloudflareBeacon(CF_BEACON_TOKEN)],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
});
