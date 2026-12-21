import { expect, test, vi } from 'vitest';
import { keepData } from './keepData';

const nav = (userAgent: string, persist = vi.fn(async () => true)) => ({ userAgent, storage: { persist } }) as unknown as Navigator & { storage: { persist: typeof persist } };

test('asks the browser to keep the practice data', () => {
  const chrome = nav('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36');
  keepData(chrome);
  expect(chrome.storage.persist).toHaveBeenCalledTimes(1);
});

test('does not ask in Firefox, which would show a permission question', () => {
  const firefox = nav('Mozilla/5.0 (X11; Linux x86_64; rv:162.0) Gecko/20100101 Firefox/162.0');
  keepData(firefox);
  expect(firefox.storage.persist).not.toHaveBeenCalled();
});

test('a browser without storage, or one that refuses, is fine', async () => {
  expect(() => keepData({ userAgent: 'x' } as Navigator)).not.toThrow();
  const refuses = vi.fn(async () => Promise.reject(new Error('no')));
  keepData(nav('x', refuses as never));
  await Promise.resolve();
  expect(refuses).toHaveBeenCalled();
});
