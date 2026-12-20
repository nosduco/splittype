import { useEffect, useState } from 'react';

export const REPO_URL = 'https://github.com/nosduco/splittype';
export const STARS_API = 'https://api.github.com/repos/nosduco/splittype';
// in localStorage, not the app database, so a data export never carries it
export const STARS_KEY = 'splittype.stars';

const DAY_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 10_000;

type Cached = { count: number; at: number };

const isCount = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;

function readCache(): Cached | null {
  try {
    const raw = localStorage.getItem(STARS_KEY);
    if (raw === null) return null;
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null) return null;
    const { count, at } = v as Record<string, unknown>;
    return isCount(count) && typeof at === 'number' && Number.isFinite(at) ? { count, at } : null;
  } catch {
    return null;
  }
}

function writeCache(c: Cached | null): void {
  try {
    if (c) localStorage.setItem(STARS_KEY, JSON.stringify(c));
    else localStorage.removeItem(STARS_KEY);
  } catch {
    // storage is off: the count lives for this visit only
  }
}

/** 1234 -> "1.2k". Rounds down, so the count is never overstated. */
export function formatStars(n: number): string {
  return n < 1000 ? String(n) : `${Math.floor(n / 100) / 10}k`;
}

/**
 * The repo's star count, or null while none is known. Asks GitHub at most once a day; a failed
 * or slow request keeps the last count, and a 404 (the repo is private) clears it.
 */
export function useStars(): number | null {
  const [count, setCount] = useState<number | null>(() => readCache()?.count ?? null);

  useEffect(() => {
    const cached = readCache();
    const now = Date.now();
    // a time in the future counts as stale, or a wrong clock would freeze the count
    if (cached && cached.at <= now && now - cached.at < DAY_MS) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    fetch(STARS_API, { signal: ctrl.signal })
      .then(async (res) => {
        if (res.status === 404) {
          writeCache(null);
          setCount(null);
          return;
        }
        if (!res.ok) return;
        const body: unknown = await res.json();
        const n = typeof body === 'object' && body !== null ? (body as Record<string, unknown>).stargazers_count : undefined;
        if (!isCount(n)) return;
        writeCache({ count: n, at: Date.now() });
        setCount(n);
      })
      .catch(() => {
        // offline, blocked, rate limited or timed out: keep the last count
      })
      .finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, []);

  return count;
}
