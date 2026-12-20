import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { GitHubLink } from './GitHubLink';
import { formatStars, REPO_URL, STARS_API, STARS_KEY } from './stars';

const HOUR = 60 * 60 * 1000;
const rejecting = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = rejecting;
  localStorage.clear();
  vi.restoreAllMocks();
});

const answer = (status: number, body: unknown = {}) =>
  vi.fn(async () => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response);
const cache = (count: unknown, at: number) => localStorage.setItem(STARS_KEY, JSON.stringify({ count, at }));
const cached = () => localStorage.getItem(STARS_KEY);
const link = (name: string) => screen.findByRole('link', { name });
// lets the mount effect's request settle before checking that nothing appeared
const settle = () => new Promise((r) => setTimeout(r, 20));

test('formatStars', () => {
  expect(formatStars(0)).toBe('0');
  expect(formatStars(999)).toBe('999');
  expect(formatStars(1000)).toBe('1k');
  expect(formatStars(1234)).toBe('1.2k');
  expect(formatStars(1999)).toBe('1.9k');
  expect(formatStars(12500)).toBe('12.5k');
});

test('shows the star count and links to the repo', async () => {
  const fetch = answer(200, { stargazers_count: 42 });
  globalThis.fetch = fetch;
  render(<GitHubLink />);
  const a = await link('splittype on GitHub, 42 stars');
  expect(a.getAttribute('href')).toBe(REPO_URL);
  expect(a.getAttribute('target')).toBe('_blank');
  expect(a.getAttribute('rel')).toContain('noopener');
  expect(a.textContent).toBe('42');
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(STARS_API, expect.anything());
  expect(JSON.parse(cached()!).count).toBe(42);
});

test('one star is singular', async () => {
  globalThis.fetch = answer(200, { stargazers_count: 1 });
  render(<GitHubLink />);
  await link('splittype on GitHub, 1 star');
});

test('hidden while the repo is private', async () => {
  cache(7, Date.now() - 25 * HOUR);
  const fetch = answer(404);
  globalThis.fetch = fetch;
  render(<GitHubLink />);
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  await waitFor(() => expect(screen.queryByRole('link')).toBeNull());
  expect(cached()).toBeNull();
});

test('a fresh cached count is shown without asking GitHub', async () => {
  cache(7, Date.now() - HOUR);
  const fetch = answer(200, { stargazers_count: 9 });
  globalThis.fetch = fetch;
  render(<GitHubLink />);
  await link('splittype on GitHub, 7 stars');
  await settle();
  expect(fetch).not.toHaveBeenCalled();
});

test('a day-old count is refreshed', async () => {
  cache(7, Date.now() - 25 * HOUR);
  globalThis.fetch = answer(200, { stargazers_count: 9 });
  render(<GitHubLink />);
  await link('splittype on GitHub, 9 stars');
});

test('a failed request keeps the last count', async () => {
  cache(7, Date.now() - 25 * HOUR);
  const rejected = vi.fn(async () => {
    throw new Error('offline');
  });
  globalThis.fetch = rejected;
  const { unmount } = render(<GitHubLink />);
  await waitFor(() => expect(rejected).toHaveBeenCalled());
  await settle();
  await link('splittype on GitHub, 7 stars');
  unmount();

  const limited = answer(403, { message: 'API rate limit exceeded' });
  globalThis.fetch = limited;
  render(<GitHubLink />);
  await waitFor(() => expect(limited).toHaveBeenCalledTimes(1));
  await settle();
  await link('splittype on GitHub, 7 stars');
});

test('nothing shows when GitHub fails and nothing is cached', async () => {
  render(<GitHubLink />);
  await settle();
  expect(screen.queryByRole('link')).toBeNull();
});

test('a bad answer or a corrupt cache is ignored', async () => {
  globalThis.fetch = answer(200, { stargazers_count: -1 });
  const first = render(<GitHubLink />);
  await settle();
  expect(screen.queryByRole('link')).toBeNull();
  first.unmount();

  for (const bad of ['x', JSON.stringify({ count: -3, at: Date.now() })]) {
    localStorage.setItem(STARS_KEY, bad);
    const fetch = vi.fn(async () => {
      throw new Error('offline');
    });
    globalThis.fetch = fetch;
    const r = render(<GitHubLink />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await settle();
    expect(screen.queryByRole('link')).toBeNull();
    r.unmount();
  }

  // a time in the future must not keep the cache fresh forever
  cache(5, Date.now() + HOUR);
  const fetch = answer(200, { stargazers_count: 6 });
  globalThis.fetch = fetch;
  render(<GitHubLink />);
  await link('splittype on GitHub, 6 stars');
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('works when storage throws', async () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('denied');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('denied');
  });
  globalThis.fetch = answer(200, { stargazers_count: 3 });
  render(<GitHubLink />);
  await link('splittype on GitHub, 3 stars');
});
