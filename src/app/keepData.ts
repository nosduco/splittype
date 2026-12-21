/**
 * Asks the browser not to clear the practice data when it wants space back. Chromium and Safari
 * decide on their own, without a word to the person. Firefox asks them, so it is left alone.
 */
export function keepData(nav: Navigator = navigator): void {
  if (nav.userAgent.includes('Firefox')) return;
  void nav.storage?.persist?.().catch(() => {});
}
