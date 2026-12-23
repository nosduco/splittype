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
            <li>
              A key is learned at 35 wpm and 95% accuracy. Both are adjustable in Settings. Numbers and symbols need the accuracy only.
            </li>
            <li>A wrong key stops you, and you retype the word from its start.</li>
            <li>Each line uses one key more than the others: the one that needs work most.</li>
            <li>The board on screen fades as you learn: learned keys lose their labels, and the hint appears only if you pause.</li>
            <li>Words you miss come back a few lines later. Two keys you keep mixing up get drilled side by side.</li>
            <li>After the letters: capitals, then numbers and symbols two at a time, then your slowest letter combinations.</li>
            <li>If your hands hurt, stop for the day.</li>
          </ul>
        </Section>

        <Section title="Why it's built this way">
          <ul className={list}>
            <li>
              When you rush, old habits come out, so accuracy comes first. <Cite>Hardwick et al., 2019</Cite>
            </li>
            <li>The board fades so you practice remembering where a key is, not reading it.</li>
            <li>
              Mixing keys is harder than repeating one, but you remember more. <Cite>Shea and Morgan, 1979</Cite>
            </li>
            <li>
              Postmen learning to type needed 35 hours of practice at one hour a day, and 50 hours at four hours a day, so short daily
              sessions beat long ones. <Cite>Baddeley and Longman, 1978</Cite>
            </li>
            <li>The daily goal is 20 minutes. You can change it in Settings.</li>
            <li>In the Typing tab, your first 100 words each day are scored on their own, to show what you kept.</li>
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
              Safari can delete a site's data after you use Safari for seven days without opening the site, so export yours before a break.
            </p>
            <p>
              <Lead>Does it work on a phone?</Lead> No. It teaches the keyboard plugged into your computer.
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
              <Lead>I use home-row mods.</Lead> They usually send the letter when you let go of the key, so your home keys read slower
              than you type. If new keys take too long to unlock, lower the target speed in Settings.
            </p>
            <p>
              <Lead>My layout isn't US QWERTY.</Lead> Set in the keyboard (Colemak, Dvorak or your own): it works, and lessons follow your
              layout. A board read automatically shows your own letters. One found by name starts as QWERTY, so choose "Press the keys
              instead". Set in the computer: if letters are on other keys, finger
              coaching and key hints turn off, and speed and accuracy still count. If only punctuation is, lessons leave those marks out.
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
