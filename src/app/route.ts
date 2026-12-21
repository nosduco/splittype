import { useEffect, useState } from 'react';
import { ABOUT_PATH } from './pages';

/** The How it works page's answer about where the data goes. */
export const PRIVACY_HASH = '#privacy';

export const isAboutPath = (path: string): boolean => path === ABOUT_PATH || path === `${ABOUT_PATH}/`;

/**
 * The one address the app has besides `/`: the How it works page. The query is kept on every
 * push, so `?fresh` in dev survives opening and leaving the page.
 */
export function useAboutRoute(): { about: boolean; openAbout(): void; openPrivacy(): void; leaveAbout(): void } {
  const [about, setAbout] = useState(() => isAboutPath(location.pathname));
  useEffect(() => {
    const sync = () => setAbout(isAboutPath(location.pathname));
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  const go = (path: string) => {
    history.pushState(null, '', path + location.search);
    setAbout(isAboutPath(path));
    // a new page starts at the top; Back and Forward keep the browser's own scroll restoring
    window.scrollTo(0, 0);
  };
  return {
    about,
    openAbout: () => {
      if (!isAboutPath(location.pathname)) go(ABOUT_PATH);
    },
    openPrivacy: () => {
      if (!isAboutPath(location.pathname)) go(ABOUT_PATH);
      // on the page's own entry in the history, so Back still leaves the page in one press
      history.replaceState(history.state, '', ABOUT_PATH + location.search + PRIVACY_HASH);
      // when the page is only now opening, it scrolls itself there once it is drawn
      document.getElementById(PRIVACY_HASH.slice(1))?.scrollIntoView();
    },
    leaveAbout: () => {
      if (isAboutPath(location.pathname)) go('/');
    },
  };
}
