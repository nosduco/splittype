import { render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { fixtureCatalog } from '../test/catalog';
import { NO_WEBHID, ON_A_PHONE, StartStep } from './StartStep';

const show = () => render(<StartStep catalog={fixtureCatalog()} onPick={() => {}} pickError={null} onShapes={() => {}} />);
const pointer = (touch: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: touch && query === '(hover: none) and (pointer: coarse)' }));

afterEach(() => {
  vi.unstubAllGlobals();
});

test('a phone or tablet is told to open the site on the computer', () => {
  pointer(true);
  show();
  expect(screen.getByText(ON_A_PHONE)).toBeTruthy();
  expect(screen.queryByText(NO_WEBHID)).toBeNull();
});

test('a computer without WebHID is told about Chrome and Edge', () => {
  pointer(false);
  show();
  expect(screen.getByText(NO_WEBHID)).toBeTruthy();
  expect(screen.queryByText(ON_A_PHONE)).toBeNull();
});
