import { useEffect, useState } from 'react';

export const REPO_URL = 'https://github.com/nosduco/splittype';
export const STARS_API = 'https://api.github.com/repos/nosduco/splittype';
// in localStorage, not the app database, so a data export never carries it
export const STARS_KEY = 'splittype.stars';

const DAY_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 10_000;

// count is null after a 404 (the repo is private); at is when GitHub last answered or failed
type Cached = { count: number | null; at: number };

const isCount = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;

function readCache(): Cached | null {
  try {
    const raw = localStorage.getItem(STARS_KEY);
    if (raw === null) return null;
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null) return null;
    const { count, at } = v as Record<string, unknown>;
    return (count === null || isCount(count)) && typeof at === 'number' && Number.isFinite(at) ? { count, at } : null;
  } catch {
    return null;
  }
}

function writeCache(c: Cached): void {
  try {
    localStorage.setItem(STARS_KEY, JSON.stringify(c));
  } catch {
    // storage is off: the count lives for this visit only
  }
}

/** 1234 -> "1.2k". Rounds down, so the count is never overstated. */
export function formatStars(n: number): string {
  return n < 1000 ? String(n) : `${Math.floor(n / 100) / 10}k`;
}

/**
 * The repo's star count, or null while none is known. In production builds only, asks GitHub at
 * most once a day: every finished request is remembered, whatever the answer. A failed or slow
 * request keeps the last count, and a 404 (the repo is private) clears it.
 */
export function useStars(): number | null {
  const [count, setCount] = useState<number | null>(() => readCache()?.count ?? null);

  useEffect(() => {
    // the dev server and tests never ask GitHub; a cached count still shows
    if (!import.meta.env.PROD) return;
    const cached = readCache();
    const now = Date.now();
    // a time in the future counts as stale, or a wrong clock would freeze the count
    if (cached && cached.at <= now && now - cached.at < DAY_MS) return;
    const last = cached?.count ?? null;
    let live = true;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    const settle = (count: number | null) => {
      writeCache({ count, at: Date.now() });
      setCount(count);
    };
    fetch(STARS_API, { signal: ctrl.signal })
      .then(async (res) => {
        if (res.status === 404) return settle(null);
        const body: unknown = res.ok ? await res.json() : undefined;
        const n = typeof body === 'object' && body !== null ? (body as Record<string, unknown>).stargazers_count : undefined;
        settle(isCount(n) ? n : last);
      })
      .catch(() => {
        // offline, blocked or timed out: keep the last count. Leaving mid-request is not an
        // answer, so it is not remembered.
        if (live) settle(last);
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      ctrl.abort();
    };
  }, []);

  return count;
}
