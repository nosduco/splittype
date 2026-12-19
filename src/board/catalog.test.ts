import { afterEach, describe, expect, test, vi } from 'vitest';
import crkbdJson from '../test/fixtures/qmk-crkbd-rev1.json';
import usbJson from '../test/fixtures/qmk-usb.json';
import { CATALOG_DOWN, CATALOG_TIMEOUT_MS, CatalogError, MAX_BODY, QMK_BASE, qmkCatalog } from './catalog';
import { QmkError } from './qmk';

afterEach(() => vi.useRealTimers());

const json = (body: unknown, init?: ResponseInit) => new Response(JSON.stringify(body), init);

/** A fetch that answers each URL from `routes`, and records what it was asked. */
function fakeFetch(routes: Record<string, () => Response | Promise<Response>>) {
  const calls: string[] = [];
  const fn = vi.fn(async (url: string | URL | Request) => {
    const u = String(url);
    calls.push(u);
    const route = routes[u];
    if (!route) throw new TypeError('Failed to fetch');
    return route();
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

describe('qmkCatalog', () => {
  test('the list is fetched once', async () => {
    const f = fakeFetch({ [`${QMK_BASE}keyboard_list.json`]: () => json({ keyboards: ['crkbd/rev1'] }) });
    const c = qmkCatalog(f.fn);
    expect(await c.list()).toEqual(['crkbd/rev1']);
    expect(await c.list()).toEqual(['crkbd/rev1']);
    expect(f.calls).toEqual([`${QMK_BASE}keyboard_list.json`]);
  });

  test('a failed request is not cached', async () => {
    let up = false;
    const f = fakeFetch({
      [`${QMK_BASE}keyboard_list.json`]: () => {
        if (!up) throw new TypeError('Failed to fetch');
        return json({ keyboards: ['crkbd/rev1'] });
      },
    });
    const c = qmkCatalog(f.fn);
    await expect(c.list()).rejects.toBeInstanceOf(CatalogError);
    up = true;
    expect(await c.list()).toEqual(['crkbd/rev1']);
    expect(f.calls).toHaveLength(2);
  });

  test('HTTP errors, bad JSON and bodies over 1 MB fail', async () => {
    const big = 'x'.repeat(MAX_BODY + 1);
    for (const respond of [
      () => json({ keyboards: [] }, { status: 500 }),
      () => new Response('not json'),
      () => new Response('{}', { headers: { 'content-length': String(MAX_BODY + 1) } }),
      () => new Response(JSON.stringify({ keyboards: [big] })),
    ]) {
      const c = qmkCatalog(fakeFetch({ [`${QMK_BASE}keyboard_list.json`]: respond }).fn);
      const err = await c.list().catch((e: unknown) => e);
      expect(err).toBeInstanceOf(CatalogError);
      expect((err as Error).message).toBe(CATALOG_DOWN);
    }
  });

  test('a catalog that never answers fails after 10 s', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const fn = ((_url: string, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Promise<Response>((_, reject) => signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
    }) as unknown as typeof fetch;
    const result = qmkCatalog(fn)
      .list()
      .catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(CATALOG_TIMEOUT_MS - 1);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signal?.aborted).toBe(true);
    expect(await result).toBeInstanceOf(CatalogError);
  });

  test('list entries that are not catalog paths are dropped', async () => {
    const f = fakeFetch({ [`${QMK_BASE}keyboard_list.json`]: () => json({ keyboards: ['../x', 'a b', 42, 'crkbd/rev1', 'Upper/case'] }) });
    expect(await qmkCatalog(f.fn).list()).toEqual(['crkbd/rev1']);
  });

  test('a list that is not a list fails', async () => {
    const f = fakeFetch({ [`${QMK_BASE}keyboard_list.json`]: () => json({ keyboards: 'crkbd' }) });
    await expect(qmkCatalog(f.fn).list()).rejects.toBeInstanceOf(CatalogError);
  });

  test('board() refuses a path that is not a catalog path, without fetching', async () => {
    const f = fakeFetch({});
    for (const path of ['../../etc', 'crkbd/rev1?x=1', '', 'a//b']) {
      await expect(qmkCatalog(f.fn).board(path), path).rejects.toBeInstanceOf(QmkError);
    }
    expect(f.calls).toEqual([]);
  });

  test('board() fetches and parses info.json', async () => {
    const url = `${QMK_BASE}keyboards/crkbd/rev1/info.json`;
    const c = qmkCatalog(fakeFetch({ [url]: () => json(crkbdJson) }).fn);
    expect((await c.board('crkbd/rev1')).name).toBe('Corne');
    const bad = qmkCatalog(fakeFetch({ [url]: () => json({ keyboards: { 'crkbd/rev1': { matrix_size: { rows: 0, cols: 0 } } } }) }).fn);
    await expect(bad.board('crkbd/rev1')).rejects.toBeInstanceOf(QmkError);
    const down = qmkCatalog(fakeFetch({}).fn);
    await expect(down.board('crkbd/rev1')).rejects.toBeInstanceOf(CatalogError);
  });

  test('usb() looks up usb.json', async () => {
    const c = qmkCatalog(fakeFetch({ [`${QMK_BASE}usb.json`]: () => json(usbJson) }).fn);
    expect(await c.usb(0x4653, 0x0001)).toEqual(['crkbd/r2g', 'crkbd/rev1']);
  });
});
