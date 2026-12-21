import { useEffect, type ReactNode } from 'react';
import { Page, Section } from './Page';
import { ABOUT_TITLE, HOME_TITLE } from './pages';
import { PRIVACY_HASH } from './route';

const Lead = ({ children }: { children: ReactNode }) => <strong className="font-medium text-zinc-100">{children}</strong>;
const Cite = ({ children }: { children: ReactNode }) => <span className="text-dim">({children})</span>;

const list = 'list-disc space-y-1.5 pl-5 marker:text-zinc-600';

/**
 * What splittype is for and how its lessons work, for someone deciding whether to try it.
 * `onSetUp` is given only before a board is set up: with one, the tabs are the way out.
 */
export function AboutPage({ onSetUp }: { onSetUp?(): void }) {
  useEffect(() => {
    document.title = ABOUT_TITLE;
    // the home title, not the one found on arrival: a direct visit to /about arrives with this page's own
    return () => {
      document.title = HOME_TITLE;
    };
  }, []);
  // the page is drawn after the browser looked for the address's anchor, so go there now
  useEffect(() => {
    if (location.hash === PRIVACY_HASH) document.getElementById(PRIVACY_HASH.slice(1))?.scrollIntoView();
  }, []);
  return (
    <Page title={ABOUT_TITLE}>
      <div className="space-y-8 leading-relaxed">
        <p>
          splittype is a typing trainer for split keyboards. It shows your own board on screen and teaches the keys a few at a time.
        </p>

        <Section title="Why I made it">
          <p>
            When I moved to a split board (a Lotus 58), my typing fell apart. I had never used my pinkies, my hands wandered off the
            home row, and I kept hitting the key next to the one I wanted. Other typing sites didn't know my keyboard or which finger
            goes where, so I made this.
          </p>
        </Section>

        <Section title="What's different">
          <ul className={list}>
            <li>Shows your own board, with each key colored by finger.</li>
            <li>Tells you what went wrong: wrong hand, wrong finger, missed reach, or hands out of position.</li>
            <li>Uses your pinkies from the first lesson.</li>
            <li>Accuracy first, then speed.</li>
          </ul>
        </Section>

        <Section title="How lessons work">
          <ul className={list}>
            <li>You start on the eight home row keys. New keys unlock a pair at a time, once every key so far is learned.</li>
            <li>A key is learned at 35 wpm and 95% accuracy. Both are adjustable in Settings.</li>
            <li>A wrong key stops you, and you retype the word from its start.</li>
            <li>Each line uses your weakest key more than the others.</li>
            <li>The board on screen fades as you learn: learned keys lose their labels, and the hint appears only if you pause.</li>
            <li>Words you miss come back a few lines later. Two keys you keep mixing up get drilled side by side.</li>
            <li>After the letters: capitals, then your slowest letter combinations.</li>
          </ul>
        </Section>

        <Section title="Why it's built this way">
          <ul className={list}>
            <li>Typing a mistake trains the mistake, so accuracy comes first.</li>
            <li>
              The board fades so you don't come to depend on it. <Cite>Salmoni, Schmidt and Walter, 1984</Cite>
            </li>
            <li>
              Mixing keys is harder than repeating one, but you remember more. <Cite>Shea and Morgan, 1979</Cite>
            </li>
            <li>
              Sleep helps you keep what you practiced, so short daily sessions beat one long one. The daily goal is 20 minutes.{' '}
              <Cite>Walker et al., 2002</Cite>
            </li>
            <li>Your first line each day is scored on its own, to show what you kept.</li>
            <li>Practicing tired makes you sloppy. Settings has a warning for that.</li>
          </ul>
        </Section>

        <Section title="Typing">
          <p>
            The Typing tab is free practice on every key: endless text with stats every 100 words, a 15, 30 or 60 second test, or a 25,
            50 or 100 word test. Turn on caps, punctuation, numbers or code at the top. Keystrokes here count toward your lessons too.
          </p>
        </Section>

        <Section title="Questions">
          <div className="space-y-3">
            <p>
              <Lead>Which keyboards work?</Lead> Any split board. In Chrome or Edge, Vial and VIA boards are read automatically. Any other
              board: find it by name, or pick its shape and press its keys.
            </p>
            <p>
              <Lead>Does it work in Firefox or Safari?</Lead> Yes. Only reading the board automatically needs Chrome or Edge.
            </p>
            <p>
              <Lead>Will it change my keyboard?</Lead> No. It only ever reads from it.
            </p>
            <p id={PRIVACY_HASH.slice(1)} className="scroll-mt-6">
              <Lead>Where is my data?</Lead> Your practice data stays in this browser. There is no account, and nothing you type is
              uploaded. The site counts visits with Cloudflare Web Analytics, which sets no cookies. Export your data, or move it to
              another browser, from Settings.
            </p>
            <p>
              <Lead>Can it see my fingers?</Lead> No. It sees which key you pressed, which Shift you held, and when. A wrong finger that
              still hits the right key only shows up as slowness.
            </p>
            <p>
              <Lead>My layout isn't US QWERTY.</Lead> Speed and accuracy still count. Technique labels and key hints turn off, because they
              assume US QWERTY.
            </p>
          </div>
        </Section>

        {onSetUp && (
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onSetUp();
            }}
            className="rounded border border-amber-400/60 px-4 py-2 text-zinc-100 hover:border-amber-300"
          >
            Set up your board
          </button>
        )}
      </div>
    </Page>
  );
}
