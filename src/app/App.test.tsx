import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { codeForChar } from '../test/strokes';
import { afterEach, expect, onTestFinished, test, vi } from 'vitest';
import type { Catalog } from '../board/catalog';
import { fixtureCatalog } from '../test/catalog';
import { parseQmkInfo, profileFromQmk } from '../board/qmk';
import qmkLotusJson from '../test/fixtures/qmk-lotus58.json';
import type { HidAccess } from './KeymapContext';
import { lotusProfile } from '../board/profile';
import { saveProfile } from '../board/profileStore';
import { openRepo } from '../db/repo';
import { fixtureDef, fixtureKeymap } from '../test/board';
import { App } from './App';
import { STARS_KEY } from './stars';
import { LAYOUT_NOT_US } from './SettingsCog';
import { SCREEN_BROKE } from './ScreenBoundary';
import type { KeyStat } from '../stats/keystats';
import { IMPORT_DONE } from '../settings/SettingsScreen';

/** Setup has no cog, so the cog means practice is open. */
const practiceOpen = () => screen.findByRole('button', { name: 'Settings' });
/** The name Settings gives the board. */
const boardName = async () => {
  fireEvent.click(await practiceOpen());
  return (await screen.findByText(/^Board: /)).textContent;
};

test('a fresh install shows setup instead of practice', async () => {
  render(<App dbName="app-fresh" catalog={fixtureCatalog()} />);
  expect(await screen.findByRole('heading', { name: 'Set up your board' })).toBeTruthy();
  expect(screen.queryByText('Typing')).toBeNull();
});

test('a board set up by hand is named in Settings, and nowhere in the header', async () => {
  const repo = await openRepo('app-manual');
  await saveProfile(repo, { ...lotusProfile(fixtureKeymap, fixtureDef), id: 'm1', name: 'Columns, no number row', source: 'manual' });
  render(<App dbName="app-manual" />);
  await practiceOpen();
  expect(screen.queryByText(/^Board: /)).toBeNull();
  expect(await boardName()).toBe('Board: Columns, no number row');
  expect(document.querySelector('header')!.textContent).not.toContain('Board');
});

test('Skip on a fresh install opens practice on the standard keyboard', async () => {
  render(<App dbName="app-skip" catalog={fixtureCatalog()} />);
  fireEvent.click(await screen.findByText('Skip: use a standard keyboard'));
  expect(await boardName()).toBe('Board: Standard keyboard');
  expect(screen.getByText('Typing')).toBeTruthy();
});

test('a saved board loads without touching the catalog', async () => {
  const repo = await openRepo('app-no-catalog');
  await saveProfile(repo, { ...lotusProfile(fixtureKeymap, fixtureDef), id: 'm2', name: 'Mine', source: 'manual' });
  const spy: Catalog = { list: vi.fn(), usb: vi.fn(), board: vi.fn() };
  render(<App dbName="app-no-catalog" catalog={spy} />);
  expect(await boardName()).toBe('Board: Mine');
  expect(spy.list).not.toHaveBeenCalled();
  expect(spy.usb).not.toHaveBeenCalled();
  expect(spy.board).not.toHaveBeenCalled();
});

test('the header wordmark has the cursor under its first letter', async () => {
  const repo = await openRepo('app-wordmark');
  await saveProfile(repo, { ...lotusProfile(fixtureKeymap, fixtureDef), id: 'm2', name: 'Mine', source: 'manual' });
  render(<App dbName="app-wordmark" catalog={fixtureCatalog()} />);
  await practiceOpen();
  const mark = document.querySelector('header .font-mono');
  // still one word for screen readers and copy and paste
  expect(mark?.textContent).toBe('splittype');
  const cursor = mark?.querySelector('.border-amber-400');
  expect(cursor?.textContent).toBe('s');
  expect(cursor?.classList.contains('border-b-2')).toBe(true);
});

test('Set up again then Cancel keeps the standard keyboard', async () => {
  render(<App dbName="app-again" catalog={fixtureCatalog()} />);
  fireEvent.click(await screen.findByText('Skip: use a standard keyboard'));
  await practiceOpen();
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  fireEvent.click(await screen.findByText('Set up again'));
  expect(await screen.findByLabelText('Find your board')).toBeTruthy();
  fireEvent.click(screen.getByText('Cancel'));
  expect(await screen.findByText('Board: Standard keyboard')).toBeTruthy();
  expect(screen.queryByLabelText('Find your board')).toBeNull();
});

test('a screen that breaks shows a message, and the header still works', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  const repo = await openRepo('app-broken-screen');
  await saveProfile(repo, { ...lotusProfile(fixtureKeymap, fixtureDef), id: 'm3', name: 'Mine', source: 'manual' });
  await repo.setKv('welcomed', true);
  // stats from a damaged file, written past the import check
  await repo.saveKeyStats([{ char: 'a' } as unknown as KeyStat]);
  render(<App dbName="app-broken-screen" catalog={fixtureCatalog()} />);
  expect(await screen.findByText(SCREEN_BROKE)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  expect(await screen.findByText('Set up again')).toBeTruthy();
  expect(screen.queryByText(SCREEN_BROKE)).toBeNull();
  errors.mockRestore();
});

test('Set up again has no Skip when a board is already set up', async () => {
  await skipToPractice('app-again-noskip');
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  fireEvent.click(await screen.findByText('Set up again'));
  expect(await screen.findByLabelText('Find your board')).toBeTruthy();
  expect(screen.queryByText('Skip: use a standard keyboard')).toBeNull();
});

test('Settings names a VIA board', async () => {
  const repo = await openRepo('app-via');
  await saveProfile(repo, profileFromQmk(parseQmkInfo('tweetydabird/lotus58', qmkLotusJson), 'LAYOUT', fixtureKeymap, true, { vendorId: 0xfeed, productId: 0x23b0 }));
  const hid: HidAccess = {
    available: true,
    connect: () => Promise.reject(new Error('not used')),
    reconnect: async () => null,
    refreshVia: async () => fixtureKeymap,
    layoutTrusted: async () => true,
  };
  render(<App dbName="app-via" hid={hid} catalog={fixtureCatalog()} />);
  expect(await boardName()).toBe('Board: Lotus 58 Glow');
});

test('a board whose layout is not US says coaching is off', async () => {
  const repo = await openRepo('app-not-us');
  await saveProfile(repo, { ...lotusProfile(fixtureKeymap, fixtureDef), id: 'mine', source: 'manual', name: 'Mine', layoutTrusted: false });
  render(<App dbName="app-not-us" catalog={fixtureCatalog()} />);
  expect(await screen.findByText(LAYOUT_NOT_US)).toBeTruthy();
});

test('practice opens on Lessons, the first tab', async () => {
  render(<App dbName="app-tabs-first" catalog={fixtureCatalog()} />);
  fireEvent.click(await screen.findByText('Skip: use a standard keyboard'));
  await practiceOpen();
  const tabs = screen.getAllByRole('button').filter((b) => b.closest('nav'));
  expect(tabs.map((b) => b.textContent)).toEqual(['Lessons', 'Typing', 'Stats']);
  expect(screen.getByText('Lessons').getAttribute('aria-current')).toBe('page');
});

test('the last tab used opens next time', async () => {
  const first = render(<App dbName="app-tabs-remember" catalog={fixtureCatalog()} />);
  fireEvent.click(await screen.findByText('Skip: use a standard keyboard'));
  await practiceOpen();
  fireEvent.click(screen.getByText('Typing'));
  expect(screen.getByText('Typing').getAttribute('aria-current')).toBe('page');
  const repo = await openRepo('app-tabs-remember');
  await waitFor(async () => expect(await repo.getKv('tab')).toBe('endless'));
  first.unmount();
  render(<App dbName="app-tabs-remember" catalog={fixtureCatalog()} />);
  await practiceOpen();
  expect(screen.getByText('Typing').getAttribute('aria-current')).toBe('page');
});

test('the cog opens Settings and is marked current', async () => {
  render(<App dbName="app-cog" catalog={fixtureCatalog()} />);
  fireEvent.click(await screen.findByText('Skip: use a standard keyboard'));
  await practiceOpen();
  const cog = screen.getByRole('button', { name: 'Settings' });
  fireEvent.click(cog);
  expect(await screen.findByText('Set up again')).toBeTruthy();
  expect(cog.getAttribute('aria-current')).toBe('page');
  const tabs = screen.getAllByRole('button').filter((b) => b.closest('nav'));
  expect(tabs.filter((b) => b.getAttribute('aria-current'))).toEqual([]);
});

test('a saved settings tab reopens Settings', async () => {
  const repo = await openRepo('app-cog-saved');
  await saveProfile(repo, { ...lotusProfile(fixtureKeymap, fixtureDef), id: 'm3', name: 'Mine', source: 'manual' });
  await repo.setKv('tab', 'settings');
  render(<App dbName="app-cog-saved" catalog={fixtureCatalog()} />);
  expect(await screen.findByText('Set up again')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Settings' }).getAttribute('aria-current')).toBe('page');
});

test('GitHub sits last in the header, after the app buttons', async () => {
  const repo = await openRepo('app-github-last');
  await saveProfile(repo, { ...lotusProfile(fixtureKeymap, fixtureDef), id: 'm3', name: 'Mine', source: 'manual' });
  await repo.setKv('welcomed', true);
  localStorage.setItem(STARS_KEY, JSON.stringify({ count: 1, at: Date.now() }));
  onTestFinished(() => localStorage.removeItem(STARS_KEY));
  render(<App dbName="app-github-last" catalog={fixtureCatalog()} />);
  await practiceOpen();
  const controls = [...document.querySelectorAll('header [aria-label]')].map((e) => e.getAttribute('aria-label'));
  expect(controls.slice(-3)).toEqual(['How it works', 'Settings', 'splittype on GitHub, 1 star']);
});

test('the header has no Connect board button', async () => {
  const repo = await openRepo('app-no-connect');
  await saveProfile(repo, profileFromQmk(parseQmkInfo('tweetydabird/lotus58', qmkLotusJson), 'LAYOUT', fixtureKeymap, true, { vendorId: 0xfeed, productId: 0x23b0 }));
  const hid: HidAccess = {
    available: true,
    connect: () => Promise.reject(new Error('not used')),
    reconnect: async () => null,
    refreshVia: async () => fixtureKeymap,
    layoutTrusted: async () => true,
  };
  render(<App dbName="app-no-connect" hid={hid} catalog={fixtureCatalog()} />);
  await practiceOpen();
  expect(screen.queryByText('Connect board')).toBeNull();
});

test('importing a file shows its settings', async () => {
  render(<App dbName="app-import" catalog={fixtureCatalog()} />);
  fireEvent.click(await screen.findByText('Skip: use a standard keyboard'));
  await practiceOpen();
  const same = await openRepo('app-import');
  const data = await same.exportAll();
  const text = JSON.stringify({
    ...data,
    kv: [...data.kv.filter((r) => (r as { key: string }).key !== 'settings'), { key: 'settings', value: { dailyTargetMin: 45 } }],
  });
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  fireEvent.change(await screen.findByLabelText('Import file'), { target: { files: [new File([text], 'export.json')] } });
  fireEvent.click(await screen.findByRole('button', { name: 'Replace' }));
  expect(await screen.findByText(/\/ 45 min/)).toBeTruthy();
  // it lands on Settings, saying the import happened
  expect(await screen.findByText(IMPORT_DONE)).toBeTruthy();
});

// the About page lives at /about: every test starts back at /
afterEach(() => history.replaceState(null, '', '/'));

const skipToPractice = async (dbName: string) => {
  render(<App dbName={dbName} catalog={fixtureCatalog()} />);
  fireEvent.click(await screen.findByText('Skip: use a standard keyboard'));
  await practiceOpen();
};
const navCurrent = () =>
  screen
    .getAllByRole('button')
    .filter((b) => b.closest('nav') && b.getAttribute('aria-current') === 'page')
    .map((b) => b.textContent);

test('the ? button opens How it works at /about', async () => {
  await skipToPractice('app-about-open');
  const help = screen.getByRole('button', { name: 'How it works' });
  fireEvent.click(help);
  expect(await screen.findByRole('heading', { name: 'How splittype works' })).toBeTruthy();
  expect(location.pathname).toBe('/about');
  expect(help.getAttribute('aria-current')).toBe('page');
  expect(navCurrent()).toEqual([]);
});

test('a tab leaves the page and the remembered tab is unchanged', async () => {
  await skipToPractice('app-about-tab');
  const repo = await openRepo('app-about-tab');
  const before = await repo.getKv('tab');
  fireEvent.click(screen.getByRole('button', { name: 'How it works' }));
  await screen.findByRole('heading', { name: 'How splittype works' });
  await new Promise((r) => setTimeout(r, 20));
  expect(await repo.getKv('tab')).toBe(before);
  fireEvent.click(screen.getByRole('button', { name: 'Typing' }));
  expect(screen.queryByRole('heading', { name: 'How splittype works' })).toBeNull();
  expect(location.pathname).toBe('/');
  expect(navCurrent()).toEqual(['Typing']);
});

test('Back leaves the page', async () => {
  await skipToPractice('app-about-back');
  fireEvent.click(screen.getByRole('button', { name: 'How it works' }));
  await screen.findByRole('heading', { name: 'How splittype works' });
  history.back();
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'How splittype works' })).toBeNull());
  expect(navCurrent()).toEqual(['Lessons']);
});

test('the address keeps its query', async () => {
  history.replaceState(null, '', '/?fresh');
  await skipToPractice('app-about-query');
  fireEvent.click(screen.getByRole('button', { name: 'How it works' }));
  await screen.findByRole('heading', { name: 'How splittype works' });
  expect(location.search).toBe('?fresh');
  fireEvent.click(screen.getByRole('button', { name: 'Lessons' }));
  expect(location.pathname).toBe('/');
  expect(location.search).toBe('?fresh');
});

test('with a board, the tabs are the way out of How it works: no button at the end', async () => {
  await skipToPractice('app-about-no-button');
  fireEvent.click(screen.getByRole('button', { name: 'How it works' }));
  await screen.findByRole('heading', { name: 'How splittype works' });
  expect(within(document.querySelector('main')!).queryByRole('button')).toBeNull();
});

test('How it works and Settings share one page style', async () => {
  await skipToPractice('app-page-style');
  const look = () => {
    const page = document.querySelector('main > *')!;
    return [page, page.querySelector('h1')!, page.querySelector('h2')!].map((e) => e.className);
  };
  fireEvent.click(screen.getByRole('button', { name: 'How it works' }));
  await screen.findByRole('heading', { name: 'How splittype works', level: 1 });
  const about = look();
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  await screen.findByRole('heading', { name: 'Settings', level: 1 });
  expect(look()).toEqual(about);
});

test('/about/ opened directly shows the page', async () => {
  const repo = await openRepo('app-about-direct');
  await saveProfile(repo, { ...lotusProfile(fixtureKeymap, fixtureDef), id: 'm3', name: 'Mine', source: 'manual' });
  history.replaceState(null, '', '/about/');
  render(<App dbName="app-about-direct" catalog={fixtureCatalog()} />);
  expect(await screen.findByRole('heading', { name: 'How splittype works' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Lessons' }));
  await practiceOpen();
  expect(navCurrent()).toEqual(['Lessons']);
});

test('setup links to How it works', async () => {
  render(<App dbName="app-about-setup" catalog={fixtureCatalog()} />);
  await screen.findByRole('heading', { name: 'Set up your board' });
  const link = screen.getByRole('link', { name: 'How splittype works' });
  expect(link.getAttribute('href')).toMatch(/\/about$/);
  fireEvent.click(link);
  expect(await screen.findByRole('heading', { name: 'How splittype works' })).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'Set up your board' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Typing' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Set up your board' }));
  expect(await screen.findByRole('heading', { name: 'Set up your board' })).toBeTruthy();
  expect(location.pathname).toBe('/');
});

test('setup has the top bar: the logo and How it works, no tabs', async () => {
  render(<App dbName="app-setup-bar" catalog={fixtureCatalog()} />);
  await screen.findByRole('heading', { name: 'Set up your board' });
  // the first header on the page: the About article has a header of its own
  const bar = () => within(document.querySelector('header')!);
  expect(screen.getByRole('banner').textContent).toBe('splittype');
  expect(document.querySelector('header .border-amber-400')?.textContent).toBe('s');
  expect(bar().queryByRole('button', { name: 'Lessons' })).toBeNull();
  expect(bar().queryByRole('button', { name: 'Settings' })).toBeNull();
  fireEvent.click(bar().getByRole('button', { name: 'How it works' }));
  expect(await screen.findByRole('heading', { name: 'How splittype works' })).toBeTruthy();
  // the page keeps the bar while there is no board yet
  expect(bar().getByRole('button', { name: 'How it works' }).getAttribute('aria-current')).toBe('page');
});

test('How it works is only on the first setup step, so opening it never loses keys already set', async () => {
  render(<App dbName="app-setup-help" catalog={fixtureCatalog()} />);
  await screen.findByRole('heading', { name: 'Set up your board' });
  expect(screen.getByRole('button', { name: 'How it works' })).toBeTruthy();
  fireEvent.click(screen.getByText('Not listed? Pick a shape instead.'));
  expect(screen.queryByRole('button', { name: 'How it works' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByRole('button', { name: 'How it works' })).toBeTruthy();
});

test('the first setup screen says what splittype is', async () => {
  render(<App dbName="app-setup-intro" catalog={fixtureCatalog()} />);
  await screen.findByRole('heading', { name: 'Set up your board' });
  expect(screen.getByText(/^A typing trainer for split keyboards\. It shows your own board and teaches the keys a few at a time\./)).toBeTruthy();
});

test('a fresh install opened at /about shows the page', async () => {
  history.replaceState(null, '', '/about');
  render(<App dbName="app-about-fresh" catalog={fixtureCatalog()} />);
  expect(await screen.findByRole('heading', { name: 'How splittype works' })).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'Set up your board' })).toBeNull();
});

test('Set up again from Settings has the bar but no introduction', async () => {
  await skipToPractice('app-about-again');
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  fireEvent.click(await screen.findByText('Set up again'));
  await screen.findByRole('heading', { name: 'Set up your board' });
  expect(screen.getByRole('banner').textContent).toBe('splittype');
  expect(screen.queryByText(/A typing trainer/)).toBeNull();
  expect(screen.queryByRole('link', { name: 'How splittype works' })).toBeNull();
});

test('opening and leaving the page starts at the top', async () => {
  const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  await skipToPractice('app-about-scroll');
  fireEvent.click(screen.getByRole('button', { name: 'How it works' }));
  await screen.findByRole('heading', { name: 'How splittype works' });
  expect(scroll).toHaveBeenLastCalledWith(0, 0);
  scroll.mockClear();
  fireEvent.click(screen.getByRole('button', { name: 'Lessons' }));
  expect(scroll).toHaveBeenLastCalledWith(0, 0);
  scroll.mockRestore();
});

const welcomed = async (dbName: string) => (await openRepo(dbName)).getKv('welcomed');
const savedBoard = async (dbName: string) => {
  const repo = await openRepo(dbName);
  await saveProfile(repo, { ...lotusProfile(fixtureKeymap, fixtureDef), id: 'w1', name: 'Mine', source: 'manual' });
  return repo;
};
const cursorChar = () => document.querySelector('[data-state="cursor"]')?.textContent ?? null;
const correctCount = () => document.querySelectorAll('[data-state="correct"]').length;
const press = (c: string) =>
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: c, code: codeForChar(c), cancelable: true }));
  });
// lets the app's async loads settle before checking that something did not appear
const settle = () => new Promise((r) => setTimeout(r, 30));

test('the welcome card shows once on Lessons', async () => {
  const first = render(<App dbName="app-welcome" catalog={fixtureCatalog()} />);
  fireEvent.click(await screen.findByText('Skip: use a standard keyboard'));
  const card = await screen.findByRole('dialog', { name: 'How lessons work' });
  // nothing behind the card takes a key or a click
  expect(document.querySelector('header')!.hasAttribute('inert')).toBe(true);
  expect(document.querySelector('main')!.hasAttribute('inert')).toBe(true);
  await waitFor(() => expect(cursorChar()).not.toBeNull());
  press(cursorChar()!);
  expect(correctCount()).toBe(0);
  fireEvent.click(within(card).getByRole('button', { name: 'Got it' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(document.querySelector('header')!.hasAttribute('inert')).toBe(false);
  press(cursorChar()!);
  expect(correctCount()).toBe(1);
  await waitFor(async () => expect(await welcomed('app-welcome')).toBe(true));
  first.unmount();

  render(<App dbName="app-welcome" catalog={fixtureCatalog()} />);
  await practiceOpen();
  await settle();
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('How it works from the card counts as seen', async () => {
  await skipToPractice('app-welcome-about');
  const card = await screen.findByRole('dialog', { name: 'How lessons work' });
  fireEvent.click(within(card).getByRole('link', { name: 'How it works' }));
  expect(await screen.findByRole('heading', { name: 'How splittype works' })).toBeTruthy();
  expect(location.pathname).toBe('/about');
  await waitFor(async () => expect(await welcomed('app-welcome-about')).toBe(true));
  fireEvent.click(screen.getByRole('button', { name: 'Lessons' }));
  await waitFor(() => expect(location.pathname).toBe('/'));
  await settle();
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('the card waits for Lessons', async () => {
  const repo = await savedBoard('app-welcome-wait');
  await repo.setKv('tab', 'stats');
  render(<App dbName="app-welcome-wait" />);
  await practiceOpen();
  await settle();
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Lessons' }));
  expect(await screen.findByRole('dialog', { name: 'How lessons work' })).toBeTruthy();
});

test('no card over How it works', async () => {
  await savedBoard('app-welcome-page');
  history.replaceState(null, '', '/about');
  render(<App dbName="app-welcome-page" />);
  expect(await screen.findByRole('heading', { name: 'How splittype works' })).toBeTruthy();
  await settle();
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Lessons' }));
  expect(await screen.findByRole('dialog', { name: 'How lessons work' })).toBeTruthy();
});

test('on a small window the tabs go on their own line and the minutes shrink before they go', async () => {
  await skipToPractice('app-small-window');
  const header = document.querySelector('header')!;
  expect(header.className).toContain('max-[50rem]:flex-wrap');
  expect(header.querySelector('nav')!.className).toContain('max-[50rem]:order-last');
  const bar = within(header).getByRole('progressbar');
  expect(bar.className).toContain('max-sm:hidden');
  expect(bar.parentElement!.className).toContain('max-[27rem]:hidden');
});

/** Where the page was scrolled to: the text of the last element scrolled into view. */
const watchScroll = () => {
  const seen: string[] = [];
  // jsdom has no scrollIntoView
  Element.prototype.scrollIntoView = function (this: Element) {
    seen.push(this.textContent ?? '');
  };
  onTestFinished(() => {
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });
  return seen;
};

test('Privacy in the footer opens How it works at the data answer, from any page', async () => {
  const seen = watchScroll();
  await skipToPractice('app-privacy');
  fireEvent.click(screen.getByRole('link', { name: 'Privacy' }));
  await screen.findByRole('heading', { name: 'How splittype works', level: 1 });
  expect(location.pathname + location.hash).toBe('/about#privacy');
  expect(seen).toHaveLength(1);
  expect(seen[0]).toMatch(/^Where is my data\?/);
  // already on the page: only the scroll
  fireEvent.click(screen.getByRole('link', { name: 'Privacy' }));
  expect(seen).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Lessons' }));
  await practiceOpen();
  expect(location.pathname + location.hash).toBe('/');
});

test('/about#privacy opened directly goes to the data answer, and /about does not scroll', async () => {
  const seen = watchScroll();
  history.replaceState(null, '', '/about#privacy');
  const { unmount } = render(<App dbName="app-privacy-direct" catalog={fixtureCatalog()} />);
  await screen.findByRole('heading', { name: 'How splittype works' });
  expect(seen).toHaveLength(1);
  unmount();
  history.replaceState(null, '', '/about');
  render(<App dbName="app-privacy-direct" catalog={fixtureCatalog()} />);
  await screen.findByRole('heading', { name: 'How splittype works' });
  expect(seen).toHaveLength(1);
});

test('later setup steps open Privacy in a new tab, so keys already set are kept', async () => {
  render(<App dbName="app-privacy-setup" catalog={fixtureCatalog()} />);
  await screen.findByRole('heading', { name: 'Set up your board' });
  expect(screen.getByRole('link', { name: 'Privacy' }).getAttribute('target')).toBeNull();
  fireEvent.click(screen.getByText('Not listed? Pick a shape instead.'));
  expect(screen.getByRole('link', { name: 'Privacy' }).getAttribute('target')).toBe('_blank');
});

test('the footer waits behind the welcome card', async () => {
  await savedBoard('app-footer-welcome');
  render(<App dbName="app-footer-welcome" catalog={fixtureCatalog()} />);
  const gotIt = await screen.findByRole('button', { name: 'Got it' });
  expect(document.querySelector('footer')!.hasAttribute('inert')).toBe(true);
  fireEvent.click(gotIt);
  expect(document.querySelector('footer')!.hasAttribute('inert')).toBe(false);
});

test('I already touch type is saved, and Settings can change it', async () => {
  await savedBoard('app-touch-typist');
  render(<App dbName="app-touch-typist" />);
  fireEvent.click(await screen.findByRole('button', { name: 'I already touch type' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  const repo = await openRepo('app-touch-typist');
  await waitFor(async () => expect((await repo.loadSettings()).openAllKeys).toBe(true));
  expect(await repo.getKv('welcomed')).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  const toggle = await screen.findByRole('checkbox', { name: 'Open every key after the home row' });
  expect((toggle as HTMLInputElement).checked).toBe(true);
});
