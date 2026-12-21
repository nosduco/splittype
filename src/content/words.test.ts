import { expect, test } from 'vitest';
import { WORDS } from './words';

// one or two from each group cleaned out of the upstream list: see data/README.md
test('practice words leave out sexual, drug spam and political words', () => {
  const found = ['naked', 'erotica', 'escorts', 'suicide', 'cialis', 'xanax']
    .concat(['politics', 'president', 'election', 'republican', 'democrat', 'congress', 'clinton', 'bush'])
    .concat(['terrorist', 'abortion', 'immigrants', 'guns'])
    .filter((w) => WORDS.includes(w));
  expect(found).toEqual([]);
});
