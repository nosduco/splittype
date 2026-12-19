import { isCatalogPath, parseQmkInfo, QmkError, usbCandidates, type QmkBoard } from './qmk';

/**
 * QMK's public keyboard catalog, fetched only while setup is open. The browser asks
 * keyboards.qmk.fm for these files and nothing about the person is sent.
 */
export const QMK_BASE = 'https://keyboards.qmk.fm/v1/';
/** The biggest file used (usb.json) is about 341 KB. */
export const MAX_BODY = 1_000_000;
export const CATALOG_TIMEOUT_MS = 10_000;
export const CATALOG_DOWN = 'Could not reach the QMK catalog. Pick a shape instead.';

export class CatalogError extends Error {
  constructor() {
    super(CATALOG_DOWN);
    this.name = 'CatalogError';
  }
}

export interface Catalog {
  /** Every board's catalog path, for search. */
  list(): Promise<string[]>;
  /** Catalog paths of boards with this USB id. */
  usb(vendorId: number, productId: number): Promise<string[]>;
  board(path: string): Promise<QmkBoard>;
}

/** The body as text, refusing more than MAX_BODY bytes without reading the rest. */
async function readCapped(res: Response): Promise<string> {
  if (Number(res.headers.get('content-length') ?? 0) > MAX_BODY) throw new CatalogError();
  if (!res.body) {
    const text = await res.text();
    if (text.length > MAX_BODY) throw new CatalogError();
    return text;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BODY) {
      void reader.cancel();
      throw new CatalogError();
    }
    text += decoder.decode(value, { stream: true });
  }
}

export function qmkCatalog(fetchFn: typeof fetch = (u, i) => fetch(u, i)): Catalog {
  const cache = new Map<string, Promise<unknown>>();

  /** A cached result per key; a failure is forgotten so the next call tries again. */
  const once = <T,>(key: string, load: () => Promise<T>): Promise<T> => {
    const hit = cache.get(key);
    if (hit) return hit as Promise<T>;
    const p = load();
    cache.set(key, p);
    p.catch(() => cache.delete(key));
    return p;
  };

  const get = async (file: string): Promise<unknown> => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), CATALOG_TIMEOUT_MS);
    try {
      const res = await fetchFn(`${QMK_BASE}${file}`, { signal: ctl.signal });
      if (!res.ok) throw new CatalogError();
      return JSON.parse(await readCapped(res));
    } catch {
      throw new CatalogError();
    } finally {
      clearTimeout(timer);
    }
  };

  return {
    list: () =>
      once('list', async () => {
        const json = await get('keyboard_list.json');
        const boards = typeof json === 'object' && json !== null ? (json as { keyboards?: unknown }).keyboards : undefined;
        if (!Array.isArray(boards)) throw new CatalogError();
        return boards.filter(isCatalogPath);
      }),
    usb: async (vendorId, productId) => usbCandidates(await once('usb', () => get('usb.json')), vendorId, productId),
    board: (path) => {
      if (!isCatalogPath(path)) return Promise.reject(new QmkError());
      return once(`board:${path}`, async () => parseQmkInfo(path, await get(`keyboards/${path}/info.json`)));
    },
  };
}
