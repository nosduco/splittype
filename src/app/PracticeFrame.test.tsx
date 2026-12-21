import { act, render, renderHook } from '@testing-library/react';
import { expect, test } from 'vitest';
import { useFatigueNotice } from './FatigueBanner';
import { FrameMessage, FrameSlot, PracticeFrame } from './PracticeFrame';

test('each slot names its area', () => {
  const { container } = render(
    <PracticeFrame>
      <FrameSlot area="top">top</FrameSlot>
      <FrameSlot area="message" />
      <FrameSlot area="main">main</FrameSlot>
      <FrameSlot area="panel">panel</FrameSlot>
    </PracticeFrame>,
  );
  for (const area of ['top', 'message', 'main', 'panel']) {
    const slot = container.querySelector<HTMLElement>(`[data-slot="${area}"]`);
    expect(slot).toBeTruthy();
    expect(slot!.style.gridArea).toBe(area);
  }
});

test('the message line keeps its height when empty', () => {
  const { container } = render(
    <PracticeFrame>
      <FrameSlot area="message" />
    </PracticeFrame>,
  );
  expect(container.querySelector('[data-slot="message"]')!.className).toContain('h-10');
});

test('a long message is cut, with the whole text on hover', () => {
  const text = 'x'.repeat(300);
  const { container } = render(<FrameMessage text={text} />);
  const el = container.firstElementChild as HTMLElement;
  expect(el.className).toContain('truncate');
  expect(el.title).toBe(text);
  expect(el.textContent).toBe(text);
});

test('useFatigueNotice shows when fatigued and hides until the trigger moves on', () => {
  const { result, rerender } = renderHook(({ trigger }) => useFatigueNotice(true, trigger), { initialProps: { trigger: 1 } });
  expect(result.current.show).toBe(true);
  act(() => result.current.dismiss());
  expect(result.current.show).toBe(false);
  rerender({ trigger: 2 });
  expect(result.current.show).toBe(true);
});

test('useFatigueNotice stays hidden when not fatigued', () => {
  const { result } = renderHook(() => useFatigueNotice(false, 1));
  expect(result.current.show).toBe(false);
});

test('the main slot is a size container for the text', () => {
  const { container } = render(
    <PracticeFrame>
      <FrameSlot area="main" />
    </PracticeFrame>,
  );
  expect(container.querySelector('[data-slot="main"]')!.className).toContain('@container');
});

test('below lg the side panel goes under the board', () => {
  const { container } = render(
    <PracticeFrame>
      <FrameSlot area="panel" />
    </PracticeFrame>,
  );
  expect(container.querySelector('[data-frame]')!.className).toContain("max-lg:[grid-template-areas:'top'_'message'_'main'_'panel']");
  expect(container.querySelector('[data-slot="panel"]')!.className).toContain('max-lg:mt-10');
});
