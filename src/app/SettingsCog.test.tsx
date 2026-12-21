import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { keymapValue } from '../test/board';
import { KeymapContext, type KeymapContextValue } from './KeymapContext';
import { LAYOUT_NOT_US, SettingsCog } from './SettingsCog';

function renderCog(value: KeymapContextValue, onOpen = () => {}) {
  render(
    <KeymapContext.Provider value={value}>
      <SettingsCog current={false} onOpen={onOpen} />
    </KeymapContext.Provider>,
  );
  return screen.getByRole('button', { name: 'Settings' });
}

const manual = (patch: Partial<NonNullable<KeymapContextValue['profile']>> = {}): KeymapContextValue => {
  const base = keymapValue();
  return { ...base, profile: { ...base.profile!, name: 'Mine', source: 'manual', ...patch } };
};

test('with nothing wrong the cog has no card and no dot', () => {
  const cog = renderCog(manual());
  expect(screen.queryByRole('tooltip')).toBeNull();
  expect(cog.getAttribute('aria-describedby')).toBeNull();
  expect(cog.getAttribute('data-dot')).toBeNull();
});

test('a board error puts a rose dot on the cog and the error in the card', () => {
  const cog = renderCog({ ...manual(), error: 'Board not found' });
  expect(cog.getAttribute('data-dot')).toBe('error');
  expect(screen.getByRole('tooltip').textContent).toBe('Board not found');
});

test('a non-US layout puts an amber dot on the cog', () => {
  const cog = renderCog(manual({ layoutTrusted: false }));
  expect(cog.getAttribute('data-dot')).toBe('layout');
  expect(screen.getByRole('tooltip').textContent).toBe(LAYOUT_NOT_US);
});

test('a board error wins the dot over a non-US layout', () => {
  const cog = renderCog({ ...manual({ layoutTrusted: false }), error: 'Board not found' });
  expect(cog.getAttribute('data-dot')).toBe('error');
});

test('clicking the cog opens settings', () => {
  const onOpen = vi.fn();
  fireEvent.click(renderCog(manual(), onOpen));
  expect(onOpen).toHaveBeenCalledTimes(1);
});

test('the card is narrower on a phone, where the cog is not in the corner', () => {
  renderCog(manual({ layoutTrusted: false }));
  // GitHub sits right of the cog: the full width would run off the left edge
  expect(screen.getByRole('tooltip').className).toContain('max-sm:w-52');
});
