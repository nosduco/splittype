import { Component, type ReactNode } from 'react';

export const SCREEN_BROKE = 'This screen hit an error. Your practice data is still in this browser. Try another tab, or reload the page.';

interface Props {
  /** Changes when another screen opens, which tries again. */
  resetKey: string;
  children: ReactNode;
}

/**
 * Catches an error while a screen draws, so one broken screen (say, from damaged data) leaves the
 * header and the other tabs working instead of a blank page.
 */
export class ScreenBoundary extends Component<Props, { failed: boolean; key: string }> {
  state = { failed: false, key: this.props.resetKey };

  static getDerivedStateFromError(): Partial<{ failed: boolean }> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: { failed: boolean; key: string }) {
    return props.resetKey === state.key ? null : { failed: false, key: props.resetKey };
  }

  render(): ReactNode {
    if (this.state.failed) return <p className="mx-auto max-w-2xl py-10 text-sm text-amber-300">{SCREEN_BROKE}</p>;
    return this.props.children;
  }
}
