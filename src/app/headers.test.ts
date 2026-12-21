import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

// The response headers Cloudflare serves with every page, from public/_headers.
const text = new TextDecoder().decode(readFileSync('public/_headers'));
const header = (name: string) => text.match(new RegExp(`^\\s+${name}: (.+)$`, 'm'))?.[1] ?? null;
const directive = (name: string) =>
  header('Content-Security-Policy')
    ?.split(';')
    .map((d: string) => d.trim().split(/\s+/))
    .find(([n]: string[]) => n === name)
    ?.slice(1) ?? null;

test('pages may only reach the hosts the README names', () => {
  expect(directive('connect-src')).toEqual(["'self'", 'https://keyboards.qmk.fm', 'https://api.github.com', 'https://cloudflareinsights.com']);
  expect(directive('default-src')).toEqual(["'self'"]);
});

test('scripts come from the site itself, plus the analytics beacon Cloudflare adds', () => {
  // xz-decompress unpacks Vial definitions with WebAssembly
  expect(directive('script-src')).toEqual(["'self'", "'wasm-unsafe-eval'", 'https://static.cloudflareinsights.com']);
});

test('the site cannot be framed, and types are not sniffed', () => {
  expect(directive('frame-ancestors')).toEqual(["'none'"]);
  expect(header('X-Frame-Options')).toBe('DENY');
  expect(header('X-Content-Type-Options')).toBe('nosniff');
  expect(header('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
});
