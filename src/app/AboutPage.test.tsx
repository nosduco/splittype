import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { AboutPage } from './AboutPage';
import { ABOUT_TITLE, HOME_TITLE } from './pages';

test('the page has its sections in order', () => {
  render(<AboutPage />);
  expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual([
    'How splittype works',
    'Why I made it',
    "What's different",
    'How lessons work',
    "Why it's built this way",
    'Typing',
    'Questions',
  ]);
});

test('the page opens with what splittype is', () => {
  const { container } = render(<AboutPage />);
  expect(container.querySelector('article p')?.textContent).toBe(
    'splittype is a typing trainer for split keyboards. It shows your own board on screen and teaches the keys a few at a time.',
  );
});

test('lessons say plainly which key comes up most', () => {
  render(<AboutPage />);
  expect(screen.getByText('Each line uses one key more than the others: the one that needs work most.')).toBeTruthy();
});

test('each study is cited for what it found', () => {
  const text = render(<AboutPage />).container.textContent!;
  expect(text).toContain('When you rush, old habits come out, so accuracy comes first. (Hardwick et al., 2019)');
  expect(text).toContain(
    'Postmen learning to type needed 35 hours of practice at one hour a day, and 50 hours at four hours a day, so short daily sessions beat long ones. (Baddeley and Longman, 1978)',
  );
  expect(text).toContain('The board fades so you practice remembering where a key is, not reading it.');
  expect(text).toContain('In the Typing tab, your first 100 words each day are scored on their own, to show what you kept.');
  // a serial reaction time study of sleep and a study of feedback timing: neither is about this
  expect(text).not.toMatch(/Walker et al|Salmoni|trains the mistake/);
});

test('the layout answer tells a layout set in the keyboard from one set in the computer', () => {
  const text = render(<AboutPage />).container.textContent!;
  expect(text).toContain('Set in the keyboard (Colemak, Dvorak or your own): it works');
  expect(text).toContain('choose "Press the keys instead"');
  expect(text).toContain('Set in the computer: if letters are on other keys, finger coaching and key hints turn off, and speed and accuracy still count. If only punctuation is, lessons leave those marks out.');
});

test('Safari users are told their data can go, and phone users that they need a computer', () => {
  const text = render(<AboutPage />).container.textContent!;
  expect(text).toContain('Safari can delete a site\'s data after you use Safari for seven days without opening the site, so export yours before a break.');
  expect(text).toContain('Does it work on a phone? No. It teaches the keyboard plugged into your computer.');
});

test('the copy has no em dashes', () => {
  const { container } = render(<AboutPage />);
  expect(container.textContent).not.toContain('—');
});

test('the title is set while open and the home title comes back after', () => {
  // a direct visit to /about loads about.html, which already carries the page's own title
  document.title = ABOUT_TITLE;
  const { unmount } = render(<AboutPage />);
  expect(document.title).toBe(ABOUT_TITLE);
  unmount();
  expect(document.title).toBe(HOME_TITLE);
});

test('before a board is set up, the page ends with a button to setup', () => {
  const onSetUp = vi.fn();
  render(<AboutPage onSetUp={onSetUp} />);
  fireEvent.click(screen.getByRole('button', { name: 'Set up your board' }));
  expect(onSetUp).toHaveBeenCalledTimes(1);
});

test('the data answer says what the site sends', () => {
  const { container } = render(<AboutPage />);
  expect(container.textContent).toContain(
    'Where is my data? Your practice data stays in this browser. There is no account, and nothing you type is uploaded. The site counts visits with Cloudflare Web Analytics, which sets no cookies. Export your data, or move it to another browser, from Settings.',
  );
  expect(container.textContent).not.toContain('nothing is uploaded');
});

test('says to stop when hands hurt, and what home-row mods do to the speed', () => {
  const text = render(<AboutPage />).container.textContent!;
  expect(text).toContain('If your hands hurt, stop for the day.');
  expect(text).toContain(
    'I use home-row mods. They usually send the letter when you let go of the key, so your home keys read slower than you type. If new keys take too long to unlock, lower the target speed in Settings.',
  );
});

test('says what comes after the letters', () => {
  const text = render(<AboutPage />).container.textContent!;
  expect(text).toContain('After the letters: capitals, then numbers and symbols two at a time, then your slowest letter combinations.');
  expect(text).toContain('Numbers and symbols need the accuracy only.');
});
